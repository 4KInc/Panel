/** Ask: a saved appliance, a goal, and the answer in plain words (on the device when it can be). */
import { downloadBlob, exportFileName, exportPanel } from "../store/exportPanel";
import {
  chooseAnswer,
  refinedGoal,
  safetyLine,
  stepWords,
  type Control,
  type PanelMap,
  type Step,
  namedArrows,
} from "@panel/core";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  askPanel,
  AskProblem,
  ASK_PROBLEM_COPY,
  type AskEnv,
  type AskProblemKind,
  type AskResult,
} from "../ask/pipeline";
import { installVoiceInput, listenOnce, voiceStatus, type VoiceStatus } from "../ask/speech";
import type { SavedPanel } from "../store/panels";
import { answeredDetail, answeredWhere, cantLine, missingLine } from "./copy";
import { t } from "./strings";
import { Icon } from "./icons";
import { Crop, useImageSize, WithKeys } from "./crop";
import { Guided } from "./Guided";
import { loadDeviceOnly, loadOneKeyPerStep, saveDeviceOnly, saveOneKeyPerStep } from "./settings";
import { PhotoBoxes } from "./PhotoBoxes";
import { markOnce } from "./marks";
import { ReadAloud } from "./ReadAloud";
import { useObjectUrl } from "./useObjectUrl";

/** Checking a spot the person tapped: idle, looking, nothing there, or couldn't look. */
type SpotState = "idle" | "looking" | "none" | "offline";

export interface AskDeps {
  readonly env: AskEnv;
  /** For tests: whether on-device listening is available (default: ask the browser). */
  readonly canListen?: () => Promise<boolean>;
  /** For tests: on-device voice status and install (default: ask the browser). */
  readonly voice?: { status(): Promise<VoiceStatus>; install(): Promise<boolean> };
  /** For tests: shorter Ask time limits. */
  readonly limits?: Parameters<typeof askPanel>[3];
  /**
   * "Tap it on the photo": one cloud look at a small square around the spot; the map with the
   * button found there added (confirmed), or null when none was seen. Throws when it can't look.
   */
  readonly spot?: (
    map: PanelMap,
    photo: Blob,
    at: { x: number; y: number },
    fn: string,
    signal: AbortSignal,
  ) => Promise<PanelMap | null>;
}

/** Up to 6 suggestions: the person's own tasks first, then recipe goals without blanks. */
export function suggestions(panel: SavedPanel): string[] {
  const recipeGoals = panel.map.recipes.map((r) => r.goal).filter((g) => !/[{}]/.test(g));
  const seen = new Set<string>();
  return [...panel.tasks, ...recipeGoals]
    .filter((g) => {
      const k = g.trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 6);
}

/** Steps whose control is in the saved map, in order. Anything else is never shown. */
export function knownSteps(panel: SavedPanel, steps: readonly Step[]): Step[] {
  const ids = new Set(panel.map.controls.map((c) => c.id));
  return steps.filter((s) => ids.has(s.controlId));
}

/** Step-by-step is the default on phones. */
export function isPhone(): boolean {
  try {
    return globalThis.matchMedia?.("(max-width: 640px)").matches ?? false;
  } catch {
    return false;
  }
}

/** The photo target for "Enter … on the number pad": one outline around every number key. */
export const PAD_ID = "_number_pad";

export function padControl(map: PanelMap): Control | null {
  const keys = map.controls.filter((c) => c.kind === "keypad_digit");
  if (!keys.length) return null;
  const x0 = Math.min(...keys.map((k) => k.box.x));
  const y0 = Math.min(...keys.map((k) => k.box.y));
  const x1 = Math.max(...keys.map((k) => k.box.x + k.box.w));
  const y1 = Math.max(...keys.map((k) => k.box.y + k.box.h));
  return {
    id: PAD_ID,
    label: "Number pad",
    kind: "button",
    group: "keypad",
    function: "type a number",
    pressMode: "press",
    holdSeconds: null,
    holdFunction: null,
    options: [],
    isIconOnly: false,
    confidence: 1,
    mergedOrUncertain: false,
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
  };
}

/**
 * What the photo outlines for each step. An "Enter …" step never outlines one digit key (that
 * reads as "press 1"): it outlines the whole number pad.
 */
export function photoTargets(
  map: PanelMap,
  steps: readonly Step[],
): { controls: Control[]; steps: Step[] } {
  const pad = steps.some((s) => s.action === "enter") ? padControl(map) : null;
  return {
    controls: pad ? [...map.controls, pad] : [...map.controls],
    steps: steps.map((s) => (s.action === "enter" && pad ? { ...s, controlId: PAD_ID } : s)),
  };
}

/** Badge text per control: the step numbers that use it ("1" or "1, 3"). */
export function stepNumbers(steps: readonly Step[]): Record<string, string> {
  const out: Record<string, string> = {};
  steps.forEach((s, i) => {
    // A two-button hold numbers both buttons.
    for (const id of s.withId ? [s.controlId, s.withId] : [s.controlId])
      out[id] = out[id] ? `${out[id]}, ${i + 1}` : String(i + 1);
  });
  return out;
}

export function Ask({
  panel,
  deps,
  onBack,
  onTeachAgain,
  onRename,
  onDelete,
  initialGoal,
  onAsked,
  onMapChange,
}: {
  panel: SavedPanel;
  /** Ask this as soon as the screen opens ("Ask again" on Home). */
  initialGoal?: string;
  /** After an answer: the goal, so Home can offer "Ask again". */
  onAsked?: (goal: string) => void | Promise<void>;
  deps: AskDeps;
  onBack: () => void;
  /** Read this panel's photo again (corrections are kept). */
  onTeachAgain?: () => void;
  onRename?: (name: string) => void | Promise<void>;
  /** Called only after the person confirms. */
  onDelete?: () => void | Promise<void>;
  /** Save a changed map (a button the person pointed at on the photo). */
  onMapChange?: (map: PanelMap) => void | Promise<void>;
}) {
  const url = useObjectUrl(panel.photo);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [problem, setProblem] = useState<AskProblemKind | null>(null);
  const [voice, setVoice] = useState<VoiceStatus | "installing" | "failed">("unavailable");
  const mic = voice === "available";
  const [listening, setListening] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // Guided steps are the default answer screen everywhere; "Show all steps" opens the list.
  const [stepMode, setStepMode] = useState(true);
  const [oneKey, setOneKey] = useState(loadOneKeyPerStep);
  const [, setNet] = useState(0);
  useEffect(() => {
    const bump = () => setNet((n) => n + 1);
    globalThis.addEventListener?.("online", bump);
    globalThis.addEventListener?.("offline", bump);
    return () => {
      globalThis.removeEventListener?.("online", bump);
      globalThis.removeEventListener?.("offline", bump);
    };
  }, []);
  const offline = deps.env.deviceReady() && !deps.env.online();
  const [deviceOnly, setDeviceOnly] = useState(loadDeviceOnly);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    const status = deps.voice
      ? deps.voice.status()
      : deps.canListen
        ? deps.canListen().then((ok): VoiceStatus => (ok ? "available" : "unavailable"))
        : voiceStatus();
    void status.then(setVoice);
  }, [deps]);

  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [spotState, setSpotState] = useState<SpotState>("idle");
  // The map in use: the saved one, plus any button the person pointed at since.
  const [map, setMap] = useState(panel.map);
  useEffect(() => setMap(panel.map), [panel.map]);

  async function ask(text: string, using: PanelMap = map) {
    const g = text.trim();
    if (!g || busy) return;
    setSpot(null);
    setSpotState("idle");
    setGoal(g);
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      // Only the saved map (text) and the goal go to askPanel; the photo never does.
      const env = { ...deps.env, deviceOnly: () => deviceOnly };
      setResult(
        await askPanel(using, g, env, {
          ...deps.limits,
          onWaiting: setWaiting,
        }),
      );
      markOnce("panel:first-answer");
      void onAsked?.(g);
    } catch (e) {
      setProblem(e instanceof AskProblem ? e.kind : "failed");
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  }
  useEffect(() => {
    if (result || problem) heading.current?.focus();
  }, [result, problem]);
  useEffect(() => {
    if (initialGoal) void ask(initialGoal);
  }, []);

  async function getVoice() {
    setVoice("installing");
    const ok = await (deps.voice?.install ?? installVoiceInput)();
    setVoice(ok ? "available" : "failed");
  }

  async function listen() {
    setListening(true);
    const heard = await listenOnce().result;
    setListening(false);
    if (heard) {
      setGoal(heard);
      void ask(heard);
    }
  }

  async function checkSpot(fn: string) {
    if (!spot || !deps.spot || spotState === "looking") return;
    setSpotState("looking");
    try {
      const next = await deps.spot(map, panel.photo, spot, fn, new AbortController().signal);
      if (!next) {
        setSpotState("none");
        return;
      }
      setMap(next);
      await onMapChange?.(next);
      setSpotState("idle");
      await ask(goal, next);
    } catch {
      setSpotState("offline");
    }
  }

  const shown = { ...panel, map };
  const steps = result ? knownSteps(shown, result.answer.steps) : [];
  // Parts of a several-part goal that couldn't be worked out ('I couldn't work out "…".').
  const failed = result
    ? result.answer.words.filter((w) => w.startsWith("I couldn't work out"))
    : [];

  return (
    <section
      class={`ask${result ? " ask--answered" : ""}${result && stepMode && result.answer.steps.length ? " ask--guided" : ""}`}
    >
      <button type="button" class="button button--link ask__back" onClick={onBack}>
        <Icon name="back" />
        {t("ask.back")}
      </button>
      <h2 class="ask__name">{panel.name}</h2>
      {panel.note ? <p class="panel-note">{panel.note}</p> : null}
      <PanelActions
        name={panel.name}
        onTeachAgain={onTeachAgain}
        onRename={onRename}
        onDelete={onDelete}
        onExport={async () => downloadBlob(await exportPanel(panel), exportFileName(panel.name))}
      />
      {offline ? <p class="chip chip--ready">{t("status.ready")}</p> : null}
      <button
        type="button"
        class="button button--secondary button--small"
        aria-expanded={sheet}
        aria-controls="answer-settings"
        onClick={() => setSheet(!sheet)}
      >
        {t("ask.settings")}
      </button>
      {sheet ? (
        <section id="answer-settings" class="sheet" aria-labelledby="answer-settings-h">
          <h3 id="answer-settings-h">{t("ask.settings")}</h3>
          <label class="switch">
            <input
              type="checkbox"
              checked={deviceOnly}
              onChange={(e) => {
                const on = e.currentTarget.checked;
                setDeviceOnly(on);
                saveDeviceOnly(on);
              }}
            />
            {t("settings.local")}
          </label>
          <p class="muted">{t("settings.local.note")}</p>
          <label class="switch">
            <input
              type="checkbox"
              checked={oneKey}
              onChange={(e) => {
                const on = e.currentTarget.checked;
                setOneKey(on);
                saveOneKeyPerStep(on);
              }}
            />
            {t("settings.oneKey")}
          </label>
          <p class="muted">{oneKey ? t("settings.oneKey.on") : t("settings.oneKey.off")}</p>
        </section>
      ) : null}
      {url && !result ? (
        <PhotoBoxes url={url} alt={t("ask.photoAlt", { name: panel.name })} controls={[]} />
      ) : null}
      <form
        class="goal"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(goal);
        }}
      >
        <label class="field field--big">
          {t("ask.question")}
          <input
            value={goal}
            onInput={(e) => setGoal(e.currentTarget.value)}
            placeholder={t("ask.placeholder")}
          />
        </label>
        <div class="actions">
          <button
            type="submit"
            class="button button--primary button--big"
            disabled={!goal.trim() || busy}
          >
            {t("ask.ask")}
          </button>
          {mic ? (
            <button
              type="button"
              class="button button--secondary button--big"
              onClick={() => void listen()}
              disabled={listening || busy}
            >
              <Icon name="mic" />
              {listening ? t("ask.listening") : t("ask.speak")}
            </button>
          ) : null}
          {voice === "downloadable" || voice === "installing" || voice === "failed" ? (
            <button
              type="button"
              class="button button--secondary button--big"
              onClick={() => void getVoice()}
              disabled={voice === "installing"}
            >
              {voice === "installing" ? t("ask.voiceGetting") : t("ask.voiceGet")}
            </button>
          ) : null}
        </div>
      </form>
      {suggestions(panel).length ? (
        <ul class="chips" aria-label="Suggestions">
          {suggestions(panel).map((s) => (
            <li key={s}>
              <button type="button" class="button suggestion" onClick={() => void ask(s)}>
                {s}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p role="status" aria-live="polite" class="progress">
        {busy
          ? waiting
            ? t("ask.waiting")
            : t("ask.working")
          : voice === "installing"
            ? t("ask.voiceGetting")
            : voice === "failed"
              ? t("ask.voiceFailed")
              : ""}
      </p>
      {problem ? (
        <div role="alert" class="calm">
          <span class="calm__glyph">
            <Icon name={problem === "warming" ? "clock" : "minus"} />
          </span>
          <h3 ref={heading} tabIndex={-1}>
            {problem === "needs-ai"
              ? t("problem.needsAi.title")
              : problem === "warming"
                ? t("problem.warming.title")
                : t("problem.other.title")}
          </h3>
          <p>{ASK_PROBLEM_COPY[problem]}</p>
        </div>
      ) : null}
      {result ? (
        <Result
          panel={shown}
          goal={goal}
          spot={spot}
          spotState={spotState}
          {...(deps.spot ? { onPick: setSpot } : {})}
          onCheck={(fn) => void checkSpot(fn)}
          result={result}
          steps={steps}
          failed={failed}
          url={url}
          heading={heading}
          stepMode={stepMode}
          setStepMode={setStepMode}
          groupDigits={!oneKey}
          onAsk={(g) => {
            setGoal(g);
            void ask(g);
          }}
          onChoose={(index, choice) => {
            // A vague goal's choice asks again with it; a dial's choice adds its step.
            if (result.answer.questions?.[index]?.refine) {
              const g = refinedGoal(goal, choice);
              setGoal(g);
              void ask(g);
            } else
              setResult({ ...result, answer: chooseAnswer(map, result.answer, index, choice) });
          }}
        />
      ) : null}
    </section>
  );
}

function Result(props: {
  panel: SavedPanel;
  goal: string;
  result: AskResult;
  steps: Step[];
  failed: string[];
  url: string;
  heading: { current: HTMLHeadingElement | null };
  stepMode: boolean;
  setStepMode: (on: boolean) => void;
  groupDigits?: boolean;
  onChoose: (index: number, choice: string) => void;
  /** A can't-do chip: ask that instead. */
  onAsk: (goal: string) => void;
  /** Couldn't find the named button: the spot the person marked on the photo, and checking it. */
  spot: { x: number; y: number } | null;
  spotState: SpotState;
  onPick?: (at: { x: number; y: number }) => void;
  onCheck: (fn: string) => void;
}) {
  const { panel, result, steps, failed, url } = props;
  // A new answer (or a chosen dial position) starts the guided steps again from step 1.
  // (Counted during render, not in an effect, so a late effect never resets a step already taken.)
  const seen = useRef<{ result: AskResult | null; gen: number }>({ result: null, gen: 0 });
  if (seen.current.result !== result) seen.current = { result, gen: seen.current.gen + 1 };
  const gen = seen.current.gen;
  // Arrow pairs named after what they set ("Freezer ▲"), as in the answer.
  const shownMap = namedArrows(panel.map);
  const words = steps.map((s) => stepWords(shownMap, s));
  // Read aloud: the English name and, for printed text in another script, where to look.
  const said = steps.map((s) => stepWords(shownMap, s, "speech"));
  const notes = failed;
  // A step the rules dropped instead of guessing comes back as one short question.
  const questions = result.answer.questions ?? [];
  // Never a blank list shown as an answer: no steps → say why, plainly, as the heading.
  const cant = steps.length === 0 && result.answer.noAnswer === "cant";
  // No button for the function the goal names: never a stand-in; ask for a tap on the photo.
  const absent =
    steps.length === 0 && result.answer.noAnswer === "missing"
      ? (result.answer.missingFunction ?? null)
      : null;
  const noAnswer =
    steps.length === 0
      ? absent
        ? missingLine(panel.name, absent)
        : cant
          ? cantLine(panel.name, props.goal)
          : t("unclear")
      : null;
  // Can't do that: up to 3 things it can do, one tap each.
  const tries = cant ? suggestions(panel).slice(0, 3) : [];
  const where = answeredWhere(result.ranOn);
  const stepMode = props.stepMode && steps.length > 0;
  const photo = photoTargets(panel.map, steps);
  const img = useImageSize(url);
  const ratio = img.w / img.h;
  const boxOf = (id: string) => panel.map.controls.find((c) => c.id === id)?.box;
  // Asked above the steps: the answer (a dial position) goes near the start.
  const asks = questions.map((q, n) => (
    <div key={q.text} class="question" role="group" aria-labelledby={`q${n}`}>
      <p id={`q${n}`} data-testid="question">
        {q.text}
      </p>
      {q.choices?.length ? (
        <ul class="chips">
          {q.choices.map((choice) => (
            <li key={choice}>
              <button
                type="button"
                class="button button--secondary"
                onClick={() => props.onChoose(n, choice)}
              >
                {choice}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  ));
  const spoken = questions.map((q) =>
    q.choices?.length ? t("result.choices", { q: q.text, list: q.choices.join(", ") }) : q.text,
  );
  const notesAndWhere = (
    <>
      {notes.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {result.answer.mode === "fallback" ? (
        <p class="label label--warn">{t("result.fallback")}</p>
      ) : null}
      {/* The hybrid chip: where this answer was worked out; open it for where it came from. */}
      <WhereSheet result={result} where={where} />
    </>
  );
  // Before pressing Start when a step presses Start, else that the display shows the change.
  const safety = safetyLine(panel.map, steps);
  const footer = (
    <>
      <p class="safety note">
        <Icon name="info" />
        {safety}
      </p>
      {notesAndWhere}
    </>
  );
  const toggle =
    steps.length > 0 ? (
      <button
        type="button"
        class="button button--link"
        onClick={() => props.setStepMode(!props.stepMode)}
      >
        {stepMode ? t("result.showAll") : t("result.oneAtATime")}
      </button>
    ) : null;

  if (stepMode) {
    return (
      <div class="result result--guided">
        <Guided
          key={`${gen}-${props.groupDigits ? "g" : "k"}`}
          map={panel.map}
          url={url}
          steps={steps}
          groupDigits={Boolean(props.groupDigits)}
          goal={props.goal}
          heading={props.heading}
          asks={asks}
          safety={safety}
          footer={notesAndWhere}
          onShowAll={() => props.setStepMode(false)}
        />
      </div>
    );
  }

  return (
    <div class="result">
      <h3 ref={props.heading} tabIndex={-1}>
        {noAnswer ??
          (steps.length === 1
            ? t("result.steps.one", { goal: props.goal })
            : t("result.steps", { n: steps.length, goal: props.goal }))}
      </h3>
      {tries.length ? (
        <div class="tries" role="group" aria-labelledby="tries-h">
          <p id="tries-h">{t("cant.try")}</p>
          <ul class="chips">
            {tries.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  class="button button--secondary suggestion"
                  onClick={() => props.onAsk(s)}
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : absent && url && props.onPick ? (
        <div class="spot-pick">
          <PhotoBoxes
            url={url}
            alt={t("ask.photoAlt", { name: panel.name })}
            controls={[]}
            spot={props.spot}
            onPick={props.onPick}
            pickLabel={t("spot.photo")}
          />
          <button
            type="button"
            class="button button--primary"
            disabled={!props.spot || props.spotState === "looking"}
            onClick={() => props.onCheck(absent)}
          >
            {t("spot.check")}
          </button>
          <p class="muted">{t("spot.privacy")}</p>
          <p role="status">
            {props.spotState === "looking"
              ? t("spot.looking")
              : props.spotState === "none"
                ? t("spot.none")
                : props.spotState === "offline"
                  ? t("spot.offline")
                  : ""}
          </p>
        </div>
      ) : noAnswer ? (
        <p class="muted">{t("result.asked", { goal: props.goal })}</p>
      ) : null}
      {asks}
      {steps.length ? (
        <>
          <ReadAloud
            text={[
              ...said.map((w, n) => t("result.stepSpoken", { n: n + 1, words: w })),
              ...spoken,
              safety,
            ].join(" ")}
            label={t("result.readAll")}
          />
          <PhotoBoxes
            url={url}
            alt={t("result.photoAlt", { n: steps.length })}
            controls={photo.controls}
            highlight={[
              ...new Set(
                photo.steps.flatMap((s) => (s.withId ? [s.controlId, s.withId] : [s.controlId])),
              ),
            ]}
            numbers={stepNumbers(photo.steps)}
          />
          <ol class="steps">
            {words.map((w, n) => {
              const b = boxOf(steps[n]?.controlId ?? "");
              return (
                <li key={n}>
                  {b && url ? <Crop url={url} box={b} ratio={ratio} class="crop--row" /> : null}
                  <span>
                    <WithKeys text={w} url={url} box={b} ratio={ratio} />
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
      {toggle}
      {footer}
    </div>
  );
}

/**
 * The hybrid chip, and what it opens: where this answer came from, as three steps (read online
 * once → saved on this device → answered here), and one honest sentence.
 */
function WhereSheet({ result, where }: { result: AskResult; where: string }) {
  const online = result.ranOn === "cloud";
  return (
    <details class={`hybrid${online ? " hybrid--cloud" : " hybrid--device"}`}>
      <summary>
        {online ? <Icon name="cloud" /> : <span class="led" aria-hidden="true" />}
        <span data-testid="where">{where}</span>
        <Icon name="info" />
      </summary>
      <div class="where">
        <p>{answeredDetail(result.ranOn, result.latencyMs)}</p>
      </div>
    </details>
  );
}

/** Rename, read the photo again, or delete (with a plain confirm, never a browser dialog). */
function PanelActions(props: {
  name: string;
  onTeachAgain?: (() => void) | undefined;
  onRename?: ((name: string) => void | Promise<void>) | undefined;
  onDelete?: (() => void | Promise<void>) | undefined;
  onExport?: (() => void | Promise<void>) | undefined;
}) {
  const [mode, setMode] = useState<"idle" | "rename" | "delete">("idle");
  const [name, setName] = useState(props.name);
  const focus = useRef<HTMLElement | null>(null);
  useEffect(() => focus.current?.focus(), [mode]);
  if (!props.onTeachAgain && !props.onRename && !props.onDelete && !props.onExport) return null;
  if (mode === "rename")
    return (
      <form
        class="panel-actions"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void props.onRename?.(name.trim());
          setMode("idle");
        }}
      >
        <label class="field">
          {t("actions.newName")}
          <input
            ref={(el) => {
              focus.current = el;
            }}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <div class="actions">
          <button type="submit" class="button button--primary" disabled={!name.trim()}>
            {t("actions.saveName")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              setName(props.name);
              setMode("idle");
            }}
          >
            {t("actions.cancel")}
          </button>
        </div>
      </form>
    );
  if (mode === "delete")
    return (
      <div class="panel-actions confirm" role="group" aria-labelledby="delete-q">
        <h3
          id="delete-q"
          ref={(el) => {
            focus.current = el;
          }}
          tabIndex={-1}
        >
          {t("actions.deleteQ", { name: props.name })}
        </h3>
        <p>{t("actions.deleteNote")}</p>
        <div class="actions">
          <button
            type="button"
            class="button button--danger"
            onClick={() => void props.onDelete?.()}
          >
            {t("actions.deleteYes", { name: props.name })}
          </button>
          <button type="button" class="button button--secondary" onClick={() => setMode("idle")}>
            {t("actions.keep")}
          </button>
        </div>
      </div>
    );
  return (
    <div class="actions panel-actions">
      {props.onRename ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={() => setMode("rename")}
        >
          {t("actions.rename")}
        </button>
      ) : null}
      {props.onTeachAgain ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={props.onTeachAgain}
        >
          {t("actions.again")}
        </button>
      ) : null}
      {props.onExport ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={() => void props.onExport?.()}
        >
          {t("actions.export")}
        </button>
      ) : null}
      {props.onDelete ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={() => setMode("delete")}
        >
          {t("actions.delete")}
        </button>
      ) : null}
    </div>
  );
}
