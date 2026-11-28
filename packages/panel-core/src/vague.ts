/**
 * Ambiguous goals (2h): "wash my clothes" on a washer with eight cycles names no cycle, so the
 * answer is one short question with the panel's own cycles as tap choices, never a guessed cycle.
 * Decided in code, before any model call, so it is the same on the device and in the cloud.
 */
import { contentWords, goalMentions } from "./goal";
import { shownOption } from "./printed";
import type { AskQuestion, Control, PanelMap } from "./types";

/** "Which cycle?": the appliance's own word for its main choices, from the Scan. */
export const vagueText = (map: PanelMap) =>
  map.programWord ? `Which ${map.programWord}?` : VAGUE_OTHER;
export const VAGUE_OTHER = "Which one?";
const MAX_CHOICES = 6;

/** Positions that mean off (the Scan marks them, in any language). */
const isOff = (c: Control, o: string) =>
  (c.offOptions ?? []).some((x) => x.toLowerCase() === o.toLowerCase());

/** A whole-program button or dial position (not an option, not Start). */
const cycleButton = (c: Control) =>
  c.group === "cycle" &&
  (c.kind === "button" || c.kind === "dial_position") &&
  c.options.length === 0 &&
  !c.statusLight;

/** The panel's programs, as shown to the person (printed text first when it differs). */
export function cycleChoices(map: PanelMap): string[] {
  const dials = map.controls.filter(
    (c) => c.kind === "dial" && c.options.filter((o) => !isOff(c, o)).length >= 2,
  );
  // The Scan's program selector first, else the first dial with two or more positions.
  const dial = dials.find((c) => c.roles?.includes("programSelector")) ?? dials[0];
  if (dial)
    return dial.options
      .filter((o) => !isOff(dial, o))
      .map((o) => shownOption(dial, o))
      .slice(0, MAX_CHOICES);
  return map.controls
    .filter(cycleButton)
    .map((c) => c.label)
    .slice(0, MAX_CHOICES);
}

/**
 * One question for a goal that only says what kind of job ("wash my clothes", "dry a load"), on a
 * panel with two or more programs. "Only the kind of job" is this appliance's own: every word of
 * the goal is in the Scan's generic requests, the appliance's name or its word for its programs.
 * Null when the goal names anything else (a program, an option, a number), the panel has one
 * program, or the map has no generic requests yet.
 */
export function vagueQuestion(map: PanelMap, goal: string): AskQuestion | null {
  if (/\d/.test(goal) || !map.genericGoals?.length) return null;
  const generic = new Set(
    [...map.genericGoals, map.appliance, map.programWord ?? ""].flatMap((t) => [
      ...contentWords(t),
    ]),
  );
  const words = [...contentWords(goal)];
  if (!words.length || !words.every((w) => generic.has(w))) return null;
  const choices = cycleChoices(map);
  if (choices.length < 2) return null;
  // A goal that names one of the choices is not vague.
  if (choices.some((c) => goalMentions(goal, c))) return null;
  return { text: vagueText(map), choices, refine: true };
}

/** The goal asked again after a tap on a choice: "wash my clothes, Towels/Sheets". */
export const refinedGoal = (goal: string, choice: string) => `${goal.trim()}, ${choice}`;
