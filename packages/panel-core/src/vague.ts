/**
 * Ambiguous goals (2h): "wash my clothes" on a washer with eight cycles names no cycle, so the
 * answer is one short question with the panel's own cycles as tap choices, never a guessed cycle.
 * Decided in code, before any model call, so it is the same on the device and in the cloud.
 */
import { contentWords } from "./goal";
import { shownOption } from "./printed";
import type { AskQuestion, Control, PanelMap } from "./types";

/** Words that say what kind of job, not which one ("wash", "my clothes", "a load"). */
const GENERIC = new Set(
  (
    "wash washing dry drying cook cooking heat heating run clean cleaning clothe clothes laundry " +
    "dish dishes load stuff thing something food cycle program programme meal usual regular " +
    "want need some again go"
  )
    .split(" ")
    .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
);

export const VAGUE_LAUNDRY = "Which cycle?";
export const VAGUE_OTHER = "Which one?";
const MAX_CHOICES = 6;

/** A whole-program button or dial position (not an option, not Start). */
const cycleButton = (c: Control) =>
  c.group === "cycle" &&
  (c.kind === "button" || c.kind === "dial_position") &&
  c.options.length === 0 &&
  !c.statusLight;

/** The panel's programs, as shown to the person (printed text first when it differs). */
export function cycleChoices(map: PanelMap): string[] {
  const dial = map.controls.find(
    (c) => c.kind === "dial" && c.options.filter((o) => !/^(off|uit|aus)$/i.test(o)).length >= 2,
  );
  if (dial)
    return dial.options
      .filter((o) => !/^(off|uit|aus)$/i.test(o))
      .map((o) => shownOption(dial, o))
      .slice(0, MAX_CHOICES);
  return map.controls
    .filter(cycleButton)
    .map((c) => c.label)
    .slice(0, MAX_CHOICES);
}

/**
 * One question for a goal that only says what kind of job ("wash my clothes", "dry a load"), on a
 * panel with two or more programs. Null when the goal names anything (a cycle, an option, a number,
 * on/off) or the panel has one program.
 */
export function vagueQuestion(map: PanelMap, goal: string): AskQuestion | null {
  if (/\d/.test(goal)) return null;
  const words = [...contentWords(goal)];
  if (!words.length || !words.every((w) => GENERIC.has(w))) return null;
  const choices = cycleChoices(map);
  if (choices.length < 2) return null;
  const laundry = /wash|dry|dish|laundry/i.test(map.appliance);
  return { text: laundry ? VAGUE_LAUNDRY : VAGUE_OTHER, choices, refine: true };
}

/** The goal asked again after a tap on a choice: "wash my clothes, Towels/Sheets". */
export const refinedGoal = (goal: string, choice: string) => `${goal.trim()}, ${choice}`;
