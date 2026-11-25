/** Ask: a saved panel, a goal, and the answer in plain words (on the device when it can be). */
import { FALLBACK_LABEL, SAFETY_LINE, stepWords, type Step } from "@panel/core";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  askPanel,
  AskProblem,
  ASK_PROBLEM_COPY,
  type AskEnv,
  type AskProblemKind,
  type AskResult,
} from "../ask/pipeline";
import { canListenOnDevice, listenOnce } from "../ask/speech";
import type { SavedPanel } from "../store/panels";
import { answeredWhere } from "./copy";
import { PhotoBoxes } from "./PhotoBoxes";
import { ReadAloud } from "./ReadAloud";
import { useObjectUrl } from "./useObjectUrl";

export interface AskDeps {
  readonly env: AskEnv;
  /** For tests: whether on-device listening is available (default: ask the browser). */
  readonly canListen?: () => Promise<boolean>;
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
}: {
  panel: SavedPanel;
  deps: AskDeps;
  onBack: () => void;
}) {
  const url = useObjectUrl(panel.photo);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [problem, setProblem] = useState<AskProblemKind | null>(null);
  const [mic, setMic] = useState(false);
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

  useEffect(() => {
    void (deps.canListen ?? canListenOnDevice)().then(setMic);
  }, [deps]);

  async function ask(text: string) {
    const g = text.trim();
    if (!g || busy) return;
    setGoal(g);
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      setResult(await askPanel(panel.map, g, deps.env));
    } catch (e) {
      setProblem(e instanceof AskProblem ? e.kind : "failed");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (result || problem) heading.current?.focus();
  }, [result, problem]);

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
  const failed = result ? result.answer.words.filter((w) => w.startsWith("I couldn't")) : [];

  return (
    <section class="ask">
      <button type="button" class="button button--link" onClick={onBack}>
        ← My panels
      </button>
      <h2>{panel.name}</h2>
      {offline ? <p class="chip chip--ready">Works offline</p> : null}
      {url ? <PhotoBoxes url={url} alt={`Photo of the ${panel.name}`} controls={[]} /> : null}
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
            placeholder="For example, cook for 1 minute"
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
              {listening ? "Listening…" : "Speak"}
            </button>
          ) : null}
        </div>
      </form>
      {suggestions(panel).length ? (
        <ul class="chips" aria-label="Suggestions">
          {suggestions(panel).map((s) => (
            <li key={s}>
              <button
                type="button"
                class="button button--secondary button--small"
                onClick={() => void ask(s)}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p role="status" aria-live="polite" class="progress">
        {busy ? "Working it out…" : ""}
      </p>
      {problem ? (
        <div role="alert">
          <h3 ref={heading} tabIndex={-1}>
            {problem === "needs-ai" ? "Can't answer right now" : "Not this time"}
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
}) {
  const { panel, result, steps, failed, url } = props;
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [result]);
  const words = steps.map((s) => stepWords(panel.map, s));
  const notes = [
    ...failed,
    ...(result.answer.mode === "none" && !failed.length
      ? ["I couldn't work that out. Try saying it another way."]
      : []),
  ];
  const where = `${answeredWhere(result.ranOn)} · ${(result.latencyMs / 1000).toFixed(1)} s`;
  const stepMode = props.stepMode && steps.length > 1;
  const current = steps[i];
  const footer = (
    <>
      {notes.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {result.answer.mode === "fallback" ? <p class="label label--warn">{FALLBACK_LABEL}</p> : null}
      <p class="safety">{SAFETY_LINE}</p>
      <p class="badge" data-testid="where">
        {where}
      </p>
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
        <p class="muted" ref={props.heading as never} tabIndex={-1}>
          Step {i + 1} of {steps.length}
        </p>
        <h3 class="step-card" aria-live="polite">
          {words[i]}
        </h3>
        <ReadAloud text={`Step ${i + 1}. ${words[i]}`} label="Read this step" />
        <PhotoBoxes
          url={url}
          alt={`Photo with ${words[i]} outlined`}
          controls={panel.map.controls}
          highlight={[current.controlId]}
          numbers={{ [current.controlId]: String(i + 1) }}
        />
        <div class="step-nav">
          <button
            type="button"
            class="button button--secondary button--big"
            disabled={i === 0}
            onClick={() => setI(i - 1)}
          >
            Back
          </button>
          <button
            type="button"
            class="button button--primary button--big"
            disabled={i === steps.length - 1}
            onClick={() => setI(i + 1)}
          >
            Next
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
        {steps.length
          ? `${steps.length === 1 ? "1 step" : `${steps.length} steps`} for “${props.goal}”`
          : `“${props.goal}”`}
      </h3>
      {steps.length ? (
        <>
          <ReadAloud
            text={[...words.map((w, n) => `Step ${n + 1}. ${w}.`), SAFETY_LINE].join(" ")}
            label="Read all steps"
          />
          <PhotoBoxes
            url={url}
            alt={`Photo with the ${steps.length} step buttons outlined and numbered`}
            controls={panel.map.controls}
            highlight={[...new Set(steps.map((s) => s.controlId))]}
            numbers={stepNumbers(steps)}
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
