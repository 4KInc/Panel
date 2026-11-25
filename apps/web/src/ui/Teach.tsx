/**
 * Teach: photo → map → highlights → confirm step → name and usual tasks → save.
 * One question per screen, plain words, every question can be read aloud.
 */
import {
  applyCorrections,
  secondsFromAnswer,
  stepSeconds,
  confirmQuestions,
  type Box,
  type Control,
  type Corrections,
  type PanelMap,
} from "@panel/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { learnPanel, type LearnProgress, type TeachServices } from "../teach/learn";
import type { PreparedPhoto } from "../teach/photo";
import { classifyProblem, PHOTO_TIPS, PROBLEM_COPY, type ProblemKind } from "../teach/problems";
import { PhotoBoxes } from "./PhotoBoxes";
import { ReadAloud } from "./ReadAloud";
import { useObjectUrl } from "./useObjectUrl";

export interface TeachDeps {
  readonly services: TeachServices;
  readonly prepare: (file: Blob) => Promise<PreparedPhoto>;
  /** For tests: a shorter map timeout. */
  readonly timeoutMs?: number;
}

export interface TeachResult {
  readonly name: string;
  readonly map: PanelMap;
  readonly photo: Blob;
  readonly tasks: string[];
}

type Stage =
  | { k: "pick" }
  | { k: "mapping"; progress: LearnProgress }
  | { k: "problem"; kind: ProblemKind }
  | { k: "overview" }
  | { k: "add"; spot: { x: number; y: number } | null }
  | { k: "split"; id: string | null }
  | { k: "notButton" }
  | { k: "question"; i: number }
  | { k: "name" };

const PROGRESS: Record<LearnProgress, string> = {
  finding: "Learning your appliance… finding buttons",
  retrying: "This is taking longer than usual. Trying once more…",
};

/** A box around a tapped spot, kept inside the photo. */
export function boxAround(spot: { x: number; y: number }, w = 0.1, h = 0.08): Box {
  const x = Math.max(0, Math.min(1 - w, spot.x - w / 2));
  const y = Math.max(0, Math.min(1 - h, spot.y - h / 2));
  return { x, y, w, h };
}

function guessText(c: Control): string {
  const hold = c.holdFunction ? ` Holding it: ${c.holdFunction}.` : "";
  return `My guess. Pressing it: ${c.function}.${hold}`;
}

export function Teach({
  deps,
  onDone,
  onCancel,
}: {
  deps: TeachDeps;
  onDone: (r: TeachResult) => void;
  onCancel: () => void;
}) {
  const [stage, setStage] = useState<Stage>({ k: "pick" });
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [raw, setRaw] = useState<PanelMap | null>(null);
  const [corr, setCorr] = useState<Corrections>({});
  const [questions, setQuestions] = useState<{ id: string; question: string }[]>([]);
  const [dragging, setDragging] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const url = useObjectUrl(photo?.blob);
  const map = useMemo(() => (raw ? applyCorrections(raw, corr) : null), [raw, corr]);

  // Move focus to each new screen's heading so keyboard and screen-reader users follow along.
  useEffect(() => heading.current?.focus(), [stage.k, stage.k === "question" ? stage.i : 0]);
  useEffect(() => () => abort.current?.abort(), []);

  async function learn(p: PreparedPhoto) {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setStage({ k: "mapping", progress: "finding" });
    try {
      const m = await learnPanel(deps.services, p, {
        signal: ctl.signal,
        onProgress: (progress) => setStage({ k: "mapping", progress }),
        ...(deps.timeoutMs ? { timeoutMs: deps.timeoutMs } : {}),
      });
      if (ctl.signal.aborted) return;
      setRaw(m);
      setCorr({});
      setStage({ k: "overview" });
    } catch (e) {
      if (ctl.signal.aborted) return;
      setStage({ k: "problem", kind: classifyProblem(e) });
    }
  }

  async function usePhoto(file: Blob | undefined | null) {
    if (!file) return;
    try {
      const p = await deps.prepare(file);
      setPhoto(p);
      await learn(p);
    } catch {
      setStage({ k: "problem", kind: "unclear" });
    }
  }

  const cancel = () => {
    abort.current?.abort();
    setStage({ k: "pick" });
  };
  const toQuestions = () => {
    if (!map) return;
    const qs = confirmQuestions(map).filter((q) => q.id !== "_all");
    setQuestions(qs);
    setStage(qs.length ? { k: "question", i: 0 } : { k: "name" });
  };
  const nextQuestion = (i: number) =>
    setStage(i + 1 < questions.length ? { k: "question", i: i + 1 } : { k: "name" });
  const rename = (id: string, patch: NonNullable<Corrections["rename"]>[string]) =>
    setCorr((c) => ({ ...c, rename: { ...c.rename, [id]: { ...c.rename?.[id], ...patch } } }));
  const remove = (id: string) => setCorr((c) => ({ ...c, remove: [...(c.remove ?? []), id] }));

  const h = (text: string) => (
    <h2 ref={heading} tabIndex={-1}>
      {text}
    </h2>
  );

  // ---------- photo ----------
  if (stage.k === "pick") {
    return (
      <section class="teach">
        {h("Take a photo of the buttons")}
        <p>Stand in front of the appliance and fill the photo with its buttons and dials.</p>
        <label
          class={`drop${dragging ? " drop--over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void usePhoto(e.dataTransfer?.files[0]);
          }}
        >
          <span class="button button--primary button--big">Take or choose a photo</span>
          <span class="drop__hint">On a computer you can also drop a photo here.</span>
          <input
            class="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            data-testid="photo-input"
            onChange={(e) => void usePhoto(e.currentTarget.files?.[0])}
          />
        </label>
        <button type="button" class="button button--secondary" onClick={onCancel}>
          Back to my panels
        </button>
      </section>
    );
  }

  if (stage.k === "mapping") {
    return (
      <section class="teach">
        {h("Learning your appliance")}
        <p class="progress" role="status" aria-live="polite">
          <span class="progress__bar" aria-hidden="true" />
          {PROGRESS[stage.progress]}
        </p>
        <button type="button" class="button button--secondary" onClick={cancel}>
          Cancel
        </button>
        {url ? <PhotoBoxes url={url} alt="Your photo" controls={[]} /> : null}
      </section>
    );
  }

  if (stage.k === "problem") {
    const copy = PROBLEM_COPY[stage.kind];
    const photoTips = stage.kind === "timeout" || stage.kind === "unclear";
    const canRetry = stage.kind !== "paused" && photo;
    return (
      <section class="teach" role="alert">
        {h(copy.title)}
        <p>{copy.body}</p>
        {photoTips ? (
          <>
            <p>Tips for a clearer photo:</p>
            <ul class="tips">
              {PHOTO_TIPS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </>
        ) : null}
        <div class="actions">
          {canRetry ? (
            <button
              type="button"
              class="button button--primary"
              onClick={() => photo && void learn(photo)}
            >
              Try again
            </button>
          ) : null}
          {stage.kind !== "paused" ? (
            <button
              type="button"
              class="button button--secondary"
              onClick={() => setStage({ k: "pick" })}
            >
              Use a clearer photo
            </button>
          ) : null}
          <button type="button" class="button button--secondary" onClick={onCancel}>
            Back to my panels
          </button>
        </div>
      </section>
    );
  }

  if (!map || !photo) return null;
  const controls = map.controls;

  // ---------- confirm, screen 1 ----------
  if (stage.k === "overview") {
    const q = `I found ${controls.length} buttons. Did I miss any, or count two as one?`;
    return (
      <section class="teach">
        {h(q)}
        <ReadAloud text={`${q} ${controls.map((c, i) => `${i + 1}, ${c.label}`).join(". ")}`} />
        <PhotoBoxes url={url} alt="Your photo with each button numbered" controls={controls} />
        <ol class="controls">
          {controls.map((c) => (
            <li key={c.id}>
              <strong>{c.label}</strong> <span class="muted">{c.function}</span>
            </li>
          ))}
        </ol>
        <div class="actions">
          <button type="button" class="button button--primary" onClick={toQuestions}>
            Looks right
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "add", spot: null })}
          >
            Add a missed button
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "split", id: null })}
          >
            This is 2 buttons
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "notButton" })}
          >
            Not a button
          </button>
        </div>
      </section>
    );
  }

  if (stage.k === "add") {
    return (
      <AddButton
        heading={h}
        url={url}
        controls={controls}
        spot={stage.spot}
        onSpot={(spot) => setStage({ k: "add", spot })}
        onAdd={(label) => {
          if (!stage.spot) return;
          const box = boxAround(stage.spot);
          setCorr((c) => ({ ...c, add: [...(c.add ?? []), { label, function: label, box }] }));
          setStage({ k: "overview" });
        }}
        onBack={() => setStage({ k: "overview" })}
      />
    );
  }

  if (stage.k === "split" || stage.k === "notButton") {
    const isSplit = stage.k === "split";
    const chosen = isSplit ? controls.find((c) => c.id === stage.id) : undefined;
    if (isSplit && chosen) {
      return (
        <SplitNames
          heading={h}
          url={url}
          controls={controls}
          control={chosen}
          onSplit={(a, b) => {
            setCorr((c) => ({
              ...c,
              split: {
                ...c.split,
                [chosen.id]: [
                  { label: a, function: a },
                  { label: b, function: b },
                ],
              },
            }));
            setStage({ k: "overview" });
          }}
          onBack={() => setStage({ k: "overview" })}
        />
      );
    }
    const q = isSplit ? "Which box is really 2 buttons?" : "Which one is not a button?";
    return (
      <section class="teach">
        {h(q)}
        <ReadAloud text={q} />
        {!isSplit ? <p>For example a light that only shows a status, like Clean.</p> : null}
        <PhotoBoxes url={url} alt="Your photo with each button numbered" controls={controls} />
        <ol class="choices">
          {controls.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                class="button button--secondary button--wide"
                onClick={() => {
                  if (isSplit) setStage({ k: "split", id: c.id });
                  else {
                    remove(c.id);
                    setStage({ k: "overview" });
                  }
                }}
              >
                {i + 1}. {c.label}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          class="button button--secondary"
          onClick={() => setStage({ k: "overview" })}
        >
          Back
        </button>
      </section>
    );
  }

  // ---------- confirm, one question per screen ----------
  if (stage.k === "question") {
    const q = questions[stage.i];
    if (!q) return null;
    const [cid, extra] = q.id.split(":");
    const c = controls.find((x) => x.id === cid);
    if (!c) {
      nextQuestion(stage.i);
      return null;
    }
    return (
      <Question
        key={q.id}
        heading={h}
        url={url}
        controls={controls}
        control={c}
        kind={extra === "options" ? "options" : extra === "adds" ? "adds" : "guess"}
        question={q.question}
        position={`Question ${stage.i + 1} of ${questions.length}`}
        onYes={() => {
          rename(c.id, {});
          nextQuestion(stage.i);
        }}
        onRename={(label, fn) => {
          rename(c.id, { label, function: fn || label });
          nextQuestion(stage.i);
        }}
        onOptions={(options) => {
          if (options.length) rename(c.id, { options });
          nextQuestion(stage.i);
        }}
        onAdds={(seconds) => {
          // "I don't know" stores null: Ask then says "press until the display shows …".
          rename(c.id, { addsSeconds: seconds });
          nextQuestion(stage.i);
        }}
        onNotButton={() => {
          remove(c.id);
          nextQuestion(stage.i);
        }}
        onSkipAll={() => setStage({ k: "name" })}
      />
    );
  }

  // ---------- name + usual tasks ----------
  return (
    <NameAndTasks
      heading={h}
      suggestion={map.appliance}
      onSave={(name, tasks) => onDone({ name, map, photo: photo.blob, tasks })}
    />
  );
}

type Heading = (text: string) => preact.JSX.Element;

function AddButton(props: {
  heading: Heading;
  url: string;
  controls: readonly Control[];
  spot: { x: number; y: number } | null;
  onSpot: (s: { x: number; y: number }) => void;
  onAdd: (label: string) => void;
  onBack: () => void;
}) {
  const [label, setLabel] = useState("");
  const q = props.spot ? "What is this button called?" : "Tap the spot of the missed button";
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={q} />
      <PhotoBoxes
        url={props.url}
        alt="Your photo"
        controls={props.controls}
        spot={props.spot}
        onPick={props.onSpot}
      />
      {props.spot ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) props.onAdd(label.trim());
          }}
        >
          <label class="field">
            Its name, as printed or what it does
            <input value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
          </label>
          <button type="submit" class="button button--primary" disabled={!label.trim()}>
            Add this button
          </button>
        </form>
      ) : (
        <p>On a keyboard: focus the photo, move the marker with the arrow keys and press Enter.</p>
      )}
      <button type="button" class="button button--secondary" onClick={props.onBack}>
        Back
      </button>
    </section>
  );
}

function SplitNames(props: {
  heading: Heading;
  url: string;
  controls: readonly Control[];
  control: Control;
  onSplit: (a: string, b: string) => void;
  onBack: () => void;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const q = `What are the 2 buttons in "${props.control.label}" called?`;
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={q} />
      <PhotoBoxes
        url={props.url}
        alt="Your photo"
        controls={props.controls}
        highlight={[props.control.id]}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (a.trim() && b.trim()) props.onSplit(a.trim(), b.trim());
        }}
      >
        <label class="field">
          First button (left or top)
          <input value={a} onInput={(e) => setA(e.currentTarget.value)} />
        </label>
        <label class="field">
          Second button (right or bottom)
          <input value={b} onInput={(e) => setB(e.currentTarget.value)} />
        </label>
        <button type="submit" class="button button--primary" disabled={!a.trim() || !b.trim()}>
          Save the 2 buttons
        </button>
      </form>
      <button type="button" class="button button--secondary" onClick={props.onBack}>
        Back
      </button>
    </section>
  );
}

function Question(props: {
  heading: Heading;
  url: string;
  controls: readonly Control[];
  control: Control;
  kind: "guess" | "options" | "adds";
  question: string;
  position: string;
  onYes: () => void;
  onRename: (label: string, fn: string) => void;
  onOptions: (options: string[]) => void;
  onAdds: (seconds: number | null) => void;
  onNotButton: () => void;
  onSkipAll: () => void;
}) {
  const c = props.control;
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState(c.label);
  const [fn, setFn] = useState(c.function);
  const [options, setOptions] = useState("");
  const per = stepSeconds(c);
  const [amount, setAmount] = useState(
    per ? (per < 60 ? `${per} seconds` : `${per / 60} min`) : "",
  );
  const q =
    props.kind === "options"
      ? `What does ${c.label} step through?`
      : props.kind === "adds"
        ? `Each press of ${c.label} adds how much?`
        : c.mergedOrUncertain
          ? `Is "${c.label}" one button?`
          : `What does the ${c.label} button do?`;
  const guess =
    props.kind === "guess"
      ? guessText(c)
      : props.kind === "adds"
        ? per
          ? `My guess: ${per < 60 ? `${per} seconds` : `${per / 60} minute${per === 60 ? "" : "s"}`}.`
          : "For example: 30 seconds, or 1 minute."
        : "For example: Heat, Cool, Off.";
  return (
    <section class="teach">
      <p class="muted">{props.position}</p>
      {props.heading(q)}
      <ReadAloud text={`${q} ${guess}`} />
      <PhotoBoxes
        url={props.url}
        alt={`Your photo with ${c.label} outlined`}
        controls={props.controls}
        highlight={[c.id]}
      />
      <p class="guess">{guess}</p>
      {props.kind === "adds" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            props.onAdds(secondsFromAnswer(amount));
          }}
        >
          <label class="field">
            Time added by one press
            <input value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
          </label>
          <div class="actions">
            <button
              type="submit"
              class="button button--primary"
              disabled={secondsFromAnswer(amount) === null}
            >
              Save
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => props.onAdds(null)}
            >
              I don't know
            </button>
          </div>
        </form>
      ) : props.kind === "options" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            props.onOptions(
              options
                .split(/[,\n]/)
                .map((s) => s.trim())
                .filter(Boolean),
            );
          }}
        >
          <label class="field">
            List what it steps through, in order, with commas between
            <input value={options} onInput={(e) => setOptions(e.currentTarget.value)} />
          </label>
          <div class="actions">
            <button type="submit" class="button button--primary">
              Save
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => props.onOptions([])}
            >
              I don't know
            </button>
          </div>
        </form>
      ) : renaming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) props.onRename(label.trim(), fn.trim());
          }}
        >
          <label class="field">
            Its name
            <input value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
          </label>
          <label class="field">
            What pressing it does
            <input value={fn} onInput={(e) => setFn(e.currentTarget.value)} />
          </label>
          <button type="submit" class="button button--primary" disabled={!label.trim()}>
            Save
          </button>
        </form>
      ) : (
        <div class="actions">
          <button type="button" class="button button--primary" onClick={props.onYes}>
            Yes
          </button>
          <button type="button" class="button button--secondary" onClick={() => setRenaming(true)}>
            Rename
          </button>
          <button type="button" class="button button--secondary" onClick={props.onNotButton}>
            Not a button
          </button>
        </div>
      )}
      <button type="button" class="button button--link" onClick={props.onSkipAll}>
        Skip the rest and keep my guesses
      </button>
    </section>
  );
}

function NameAndTasks(props: {
  heading: Heading;
  suggestion: string;
  onSave: (name: string, tasks: string[]) => void;
}) {
  const [name, setName] = useState(
    props.suggestion ? props.suggestion[0]?.toUpperCase() + props.suggestion.slice(1) : "",
  );
  const [tasks, setTasks] = useState(["", "", ""]);
  const q = "What should we call this appliance?";
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={`${q} For example, Kitchen microwave.`} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) props.onSave(name.trim(), tasks.map((t) => t.trim()).filter(Boolean));
        }}
      >
        <label class="field">
          Name (for example, Kitchen microwave)
          <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <fieldset class="field">
          <legend>What do you usually do with it? (optional, up to 3)</legend>
          {tasks.map((t, i) => (
            <input
              key={i}
              aria-label={`Usual task ${i + 1}`}
              value={t}
              placeholder={i === 0 ? "For example, reheat a cup of coffee" : ""}
              onInput={(e) => {
                const v = e.currentTarget.value;
                setTasks((old) => old.map((x, j) => (j === i ? v : x)));
              }}
            />
          ))}
        </fieldset>
        <button type="submit" class="button button--primary button--big" disabled={!name.trim()}>
          Save this appliance
        </button>
      </form>
    </section>
  );
}
