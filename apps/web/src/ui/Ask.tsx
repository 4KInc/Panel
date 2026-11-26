/** Ask: a saved panel, a goal, and the answer in plain words (on the device when it can be). */
import { downloadBlob, exportFileName, exportPanel } from "../store/exportPanel";
import {
  chooseAnswer,
  CANT_LINE,
  FALLBACK_LABEL,
  SAFETY_LINE,
  stepWords,
  UNCLEAR_LINE,
  type Control,
  type PanelMap,
  type Step,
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
import { answeredWhere } from "./copy";
import { Icon } from "./icons";
import { loadDeviceOnly, saveDeviceOnly } from "./settings";
import { PhotoBoxes } from "./PhotoBoxes";
import { markOnce } from "./marks";
import { ReadAloud } from "./ReadAloud";
import { useObjectUrl } from "./useObjectUrl";

export interface AskDeps {
  readonly env: AskEnv;
  /** For tests: whether on-device listening is available (default: ask the browser). */
  readonly canListen?: () => Promise<boolean>;
  /** For tests: on-device voice status and install (default: ask the browser). */
  readonly voice?: { status(): Promise<VoiceStatus>; install(): Promise<boolean> };
  /** For tests: shorter Ask time limits. */
  readonly limits?: Parameters<typeof askPanel>[3];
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
    out[s.controlId] = out[s.controlId] ? `${out[s.controlId]}, ${i + 1}` : String(i + 1);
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
  const [stepMode, setStepMode] = useState(isPhone);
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

  async function ask(text: string) {
    const g = text.trim();
    if (!g || busy) return;
    setGoal(g);
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      // Only the saved map (text) and the goal go to askPanel; the photo never does.
      const env = { ...deps.env, deviceOnly: () => deviceOnly };
      setResult(
        await askPanel(panel.map, g, env, {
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

  const steps = result ? knownSteps(panel, result.answer.steps) : [];
  // Parts of a several-part goal that couldn't be worked out ('I couldn't work out "…".').
  const failed = result
    ? result.answer.words.filter((w) => w.startsWith("I couldn't work out"))
    : [];

  return (
    <section class={`ask${result ? " ask--answered" : ""}`}>
      <button type="button" class="button button--link ask__back" onClick={onBack}>
        <Icon name="back" />
        My panels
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
      {offline ? <p class="chip chip--ready">Works offline</p> : null}
      <button
        type="button"
        class="button button--secondary button--small"
        aria-expanded={sheet}
        aria-controls="answer-settings"
        onClick={() => setSheet(!sheet)}
      >
        Answer settings
      </button>
      {sheet ? (
        <section id="answer-settings" class="sheet" aria-labelledby="answer-settings-h">
          <h3 id="answer-settings-h">Answer settings</h3>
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
            Only answer on this device
          </label>
          <p class="muted">
            {deviceOnly
              ? "On: questions are answered only on this device. If on-device AI stalls, Panel says so and you can try again."
              : "Off: questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled."}
          </p>
        </section>
      ) : null}
      {url && !result ? (
        <PhotoBoxes url={url} alt={`Photo of the ${panel.name}`} controls={[]} />
      ) : null}
      <form
        class="goal"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(goal);
        }}
      >
        <label class="field field--big">
          What do you want to do?
          <input
            value={goal}
            onInput={(e) => setGoal(e.currentTarget.value)}
            placeholder="e.g. heat for 1:30"
          />
        </label>
        <div class="actions">
          <button
            type="submit"
            class="button button--primary button--big"
            disabled={!goal.trim() || busy}
          >
            Ask
          </button>
          {mic ? (
            <button
              type="button"
              class="button button--secondary button--big"
              onClick={() => void listen()}
              disabled={listening || busy}
            >
              <Icon name="mic" />
              {listening ? "Listening…" : "Speak"}
            </button>
          ) : null}
          {voice === "downloadable" || voice === "installing" || voice === "failed" ? (
            <button
              type="button"
              class="button button--secondary button--big"
              onClick={() => void getVoice()}
              disabled={voice === "installing"}
            >
              {voice === "installing" ? "Downloading voice input…" : "Download voice input"}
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
            ? "Getting ready…"
            : "Working it out…"
          : voice === "installing"
            ? "Downloading voice input to this device…"
            : voice === "failed"
              ? "Voice input couldn't download. You can still type, or try again."
              : ""}
      </p>
      {problem ? (
        <div role="alert" class="calm">
          <span class="calm__glyph">
            <Icon name={problem === "warming" ? "clock" : "minus"} />
          </span>
          <h3 ref={heading} tabIndex={-1}>
            {problem === "needs-ai"
              ? "Can't answer right now"
              : problem === "warming"
                ? "Getting ready… about 30 s"
                : "Not this time"}
          </h3>
          <p>{ASK_PROBLEM_COPY[problem]}</p>
        </div>
      ) : null}
      {result ? (
        <Result
          panel={panel}
          goal={goal}
          result={result}
          steps={steps}
          failed={failed}
          url={url}
          heading={heading}
          stepMode={stepMode}
          setStepMode={setStepMode}
          onChoose={(index, choice) =>
            setResult({ ...result, answer: chooseAnswer(panel.map, result.answer, index, choice) })
          }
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
  onChoose: (index: number, choice: string) => void;
}) {
  const { panel, result, steps, failed, url } = props;
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [result]);
  const words = steps.map((s) => stepWords(panel.map, s));
  // Read aloud: the English name and, for printed text in another script, where to look.
  const said = steps.map((s) => stepWords(panel.map, s, "speech"));
  const notes = failed;
  // A step the rules dropped instead of guessing comes back as one short question.
  const questions = result.answer.questions ?? [];
  // Never a blank list shown as an answer: no steps → say why, plainly, as the heading.
  const noAnswer =
    steps.length === 0 ? (result.answer.noAnswer === "cant" ? CANT_LINE : UNCLEAR_LINE) : null;
  const where = `${answeredWhere(result.ranOn)} · ${(result.latencyMs / 1000).toFixed(1)} s`;
  const stepMode = props.stepMode && steps.length > 1;
  const current = steps[i];
  const photo = photoTargets(panel.map, steps);
  const target = photo.steps[i];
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
    q.choices?.length ? `${q.text} Choices: ${q.choices.join(", ")}.` : q.text,
  );
  const footer = (
    <>
      {notes.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {result.answer.mode === "fallback" ? <p class="label label--warn">{FALLBACK_LABEL}</p> : null}
      <p class="safety">
        <Icon name="check" />
        {SAFETY_LINE}
      </p>
      {/* The hybrid chip: where this answer was worked out, with a one-line why on tap. */}
      <details class="hybrid">
        <summary>
          <Icon name={result.ranOn === "cloud" ? "cloud" : "laptop"} />
          <span data-testid="where">{where}</span>
          <Icon name="info" />
        </summary>
        <p>
          {result.ranOn === "cloud"
            ? "On-device AI wasn't ready, so this was answered online. Only the words were sent, never the photo."
            : "Answered by the AI on this device. Your question didn't leave it."}
        </p>
      </details>
    </>
  );
  const toggle =
    steps.length > 1 ? (
      <button
        type="button"
        class="button button--link"
        onClick={() => props.setStepMode(!props.stepMode)}
      >
        {stepMode ? "Show all steps" : "One step at a time"}
      </button>
    ) : null;

  if (stepMode && current) {
    return (
      <div class="result">
        <p class="stepcount" ref={props.heading as never} tabIndex={-1}>
          Step {i + 1} of {steps.length}
        </p>
        <span class="steps-bar" aria-hidden="true">
          {steps.map((_, n) => (
            <i key={n} class={n < i ? "done" : n === i ? "now" : ""} />
          ))}
        </span>
        {asks}
        <h3 class="step-card" aria-live="polite">
          {words[i]}
        </h3>
        <ReadAloud text={`Step ${i + 1}. ${said[i]}`} label="Read this step" />
        <PhotoBoxes
          url={url}
          alt={`Photo with ${words[i]} outlined`}
          controls={photo.controls}
          highlight={target ? [target.controlId] : []}
          numbers={target ? { [target.controlId]: String(i + 1) } : {}}
          focus={target?.controlId}
        />
        <div class="step-nav">
          <button
            type="button"
            class="button button--secondary button--big"
            disabled={i === 0}
            onClick={() => setI(i - 1)}
          >
            <Icon name="back" />
            Back
          </button>
          <button
            type="button"
            class="button button--primary button--big"
            disabled={i === steps.length - 1}
            onClick={() => setI(i + 1)}
          >
            Next
            <Icon name="next" />
          </button>
        </div>
        {toggle}
        {footer}
      </div>
    );
  }

  return (
    <div class="result">
      <h3 ref={props.heading} tabIndex={-1}>
        {noAnswer ??
          `${steps.length === 1 ? "1 step" : `${steps.length} steps`} for “${props.goal}”`}
      </h3>
      {noAnswer ? <p class="muted">You asked: “{props.goal}”</p> : null}
      {asks}
      {steps.length ? (
        <>
          <ReadAloud
            text={[...said.map((w, n) => `Step ${n + 1}. ${w}.`), ...spoken, SAFETY_LINE].join(" ")}
            label="Read all steps"
          />
          <PhotoBoxes
            url={url}
            alt={`Photo with the ${steps.length} step buttons outlined and numbered`}
            controls={photo.controls}
            highlight={[...new Set(photo.steps.map((s) => s.controlId))]}
            numbers={stepNumbers(photo.steps)}
          />
          <ol class="steps">
            {words.map((w, n) => (
              <li key={n}>{w}</li>
            ))}
          </ol>
        </>
      ) : null}
      {toggle}
      {footer}
    </div>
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
          New name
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
            Save name
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              setName(props.name);
              setMode("idle");
            }}
          >
            Cancel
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
          Delete {props.name}?
        </h3>
        <p>This removes its photo, buttons and how-tos from this device. You can't undo this.</p>
        <div class="actions">
          <button
            type="button"
            class="button button--danger"
            onClick={() => void props.onDelete?.()}
          >
            Delete {props.name}
          </button>
          <button type="button" class="button button--secondary" onClick={() => setMode("idle")}>
            Keep it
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
          Rename
        </button>
      ) : null}
      {props.onTeachAgain ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={props.onTeachAgain}
        >
          Read the photo again
        </button>
      ) : null}
      {props.onExport ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={() => void props.onExport?.()}
        >
          Export panel
        </button>
      ) : null}
      {props.onDelete ? (
        <button
          type="button"
          class="button button--secondary button--small"
          onClick={() => setMode("delete")}
        >
          Delete
        </button>
      ) : null}
    </div>
  );
}
