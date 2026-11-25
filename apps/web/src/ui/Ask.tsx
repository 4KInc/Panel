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
        <div class="result">
          <h3 ref={heading} tabIndex={-1}>
            {steps.length
              ? `${steps.length === 1 ? "1 step" : `${steps.length} steps`} for “${goal}”`
              : `“${goal}”`}
          </h3>
          {steps.length ? (
            <ol class="steps">
              {steps.map((s, i) => (
                <li key={i}>{stepWords(panel.map, s)}</li>
              ))}
            </ol>
          ) : null}
          {failed.map((f) => (
            <p key={f}>{f}</p>
          ))}
          {result.answer.mode === "none" && !failed.length ? (
            <p>I couldn't work that out. Try saying it another way.</p>
          ) : null}
          {result.answer.mode === "fallback" ? (
            <p class="label label--warn">{FALLBACK_LABEL}</p>
          ) : null}
          <p class="safety">{SAFETY_LINE}</p>
          <p class="badge" data-testid="where">
            {answeredWhere(result.ranOn)} · {(result.latencyMs / 1000).toFixed(1)} s
          </p>
        </div>
      ) : null}
    </section>
  );
}
