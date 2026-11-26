/**
 * Teach: photo → map → highlights → confirm step → name and usual tasks → save.
 * One question per screen, plain words, every question can be read aloud.
 */
import {
  applyCorrections,
  keyCorrections,
  matchCorrections,
  type MissingCorrection,
  type SavedCorrections,
  secondsFromAnswer,
  stepSeconds,
  confirmQuestions,
  holdPatch,
  shownName,
  spokenName,
  langTag,
  printedDiffers,
  type Box,
  type Control,
  type Corrections,
  type PanelMap,
} from "@panel/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { learnPanel, type LearnProgress, type TeachServices } from "../teach/learn";
import type { PreparedPhoto } from "../teach/photo";
import { classifyProblem, PHOTO_TIPS, PROBLEM_COPY, type ProblemKind } from "../teach/problems";
import { Icon } from "./icons";
import { PhotoBoxes } from "./PhotoBoxes";
import { ReadAloud } from "./ReadAloud";
import { useObjectUrl } from "./useObjectUrl";

export interface TeachDeps {
  readonly services: TeachServices;
  readonly prepare: (file: Blob) => Promise<PreparedPhoto>;
  /** A saved photo's exact bytes for a re-Teach (default: prepare it again). */
  readonly reuse?: (saved: Blob) => Promise<PreparedPhoto>;
  /** For tests: a shorter map timeout. */
  readonly timeoutMs?: number;
}

export interface TeachResult {
  readonly name: string;
  readonly map: PanelMap;
  readonly photo: Blob;
  readonly tasks: string[];
  /** Every correction, keyed by printed label, including ones still to place. */
  readonly corrections: SavedCorrections;
  /** Optional, shown under the name. */
  readonly note?: string;
}

/** Read a saved panel's photo again, keeping the owner's corrections. */
export interface TeachAgain {
  readonly photo: Blob;
  readonly name: string;
  readonly tasks: readonly string[];
  readonly corrections?: SavedCorrections | undefined;
}

/** New corrections win; saved ones not placed yet are kept for the next read. */
export function mergeSaved(now: SavedCorrections, kept: SavedCorrections): SavedCorrections {
  const out: SavedCorrections = { ...now };
  if (kept.rename) out.rename = { ...kept.rename, ...now.rename };
  if (kept.split) out.split = { ...kept.split, ...now.split };
  if (kept.labels) out.labels = { ...kept.labels, ...now.labels };
  return out;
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
  | { k: "missing"; i: number }
  | { k: "name" };

const PROGRESS: Record<LearnProgress, string> = {
  finding: "Scanning your appliance… finding buttons",
  retrying: "This is taking longer than usual. Trying once more…",
  checking: "Looking again for buttons I missed…",
};

/** A box around a tapped spot, kept inside the photo. */
export function boxAround(spot: { x: number; y: number }, w = 0.1, h = 0.08): Box {
  const x = Math.max(0, Math.min(1 - w, spot.x - w / 2));
  const y = Math.max(0, Math.min(1 - h, spot.y - h / 2));
  return { x, y, w, h };
}

/** A control's name read aloud: the English, and where to look for printed text in another script. */
const stepNameSpoken = (c: Control) => spokenName(c, c.label);

function guessText(c: Control): string {
  const hold = c.holdFunction ? ` Holding it: ${c.holdFunction}.` : "";
  return `My guess. Pressing it: ${c.function}.${hold}`;
}

export function Teach({
  deps,
  again,
  onDone,
  onCancel,
}: {
  deps: TeachDeps;
  again?: TeachAgain;
  onDone: (r: TeachResult) => void;
  onCancel: () => void;
}) {
  const [stage, setStage] = useState<Stage>(
    again ? { k: "mapping", progress: "finding" } : { k: "pick" },
  );
  /** Saved corrections the new read didn't match: asked about, never dropped silently. */
  const [missing, setMissing] = useState<MissingCorrection[]>([]);
  const [leftover, setLeftover] = useState<SavedCorrections>({});
  /** The missing correction being placed now (add a missed button / split a box). */
  const [placing, setPlacing] = useState<{ m: MissingCorrection; i: number } | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [raw, setRaw] = useState<PanelMap | null>(null);
  const [corr, setCorr] = useState<Corrections>({});
  const [questions, setQuestions] = useState<
    { id: string; question: string; choices?: string[] }[]
  >([]);
  const [dragging, setDragging] = useState(false);
  /** Controls the second look added (shown in the quick check). */
  const [added, setAdded] = useState(0);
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
        onAdded: setAdded,
        ...(deps.timeoutMs ? { timeoutMs: deps.timeoutMs } : {}),
      });
      if (ctl.signal.aborted) return;
      setRaw(m);
      const matched = matchCorrections(m, again?.corrections);
      setCorr(matched.corr);
      setMissing(matched.missing);
      setLeftover(matched.leftover);
      setStage(matched.missing.length ? { k: "missing", i: 0 } : { k: "overview" });
    } catch (e) {
      if (ctl.signal.aborted) return;
      setStage({ k: "problem", kind: classifyProblem(e) });
    }
  }

  async function usePhoto(file: Blob | undefined | null, saved = false) {
    if (!file) return;
    try {
      const p = await (saved && deps.reuse ? deps.reuse : deps.prepare)(file);
      setPhoto(p);
      await learn(p);
    } catch {
      setStage({ k: "problem", kind: "unclear" });
    }
  }

  useEffect(() => {
    if (again) void usePhoto(again.photo, true);
    // Once, on open: read the saved photo again.
  }, []);
  const forget = (key: string) =>
    setLeftover((l) => {
      const out: SavedCorrections = { ...l };
      if (out.rename)
        out.rename = Object.fromEntries(Object.entries(out.rename).filter(([k]) => k !== key));
      if (out.split)
        out.split = Object.fromEntries(Object.entries(out.split).filter(([k]) => k !== key));
      if (out.labels)
        out.labels = Object.fromEntries(Object.entries(out.labels).filter(([k]) => k !== key));
      return out;
    });
  const nextMissing = (i: number) =>
    setStage(i + 1 < missing.length ? { k: "missing", i: i + 1 } : { k: "overview" });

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
        {h("Scanning your appliance")}
        <p class="progress" role="status" aria-live="polite">
          <span class="progress__bar" aria-hidden="true" />
          {PROGRESS[stage.progress]}
        </p>
        <button type="button" class="button button--secondary" onClick={cancel}>
          Cancel
        </button>
        {url ? (
          <div class="scanning">
            <PhotoBoxes url={url} alt="Your photo" controls={[]} />
            <p class="scanning__note">
              <Icon name="cloud" />
              Reading your panel online · this happens once
            </p>
          </div>
        ) : null}
      </section>
    );
  }

  if (stage.k === "problem") {
    const copy = PROBLEM_COPY[stage.kind];
    const photoTips = stage.kind === "timeout" || stage.kind === "unclear";
    const canRetry = stage.kind !== "paused" && photo;
    return (
      <section class="teach calm" role="alert">
        <span class="calm__glyph">
          <Icon name={stage.kind === "paused" ? "cloudOff" : "minus"} />
        </span>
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

  // ---------- re-Teach: a saved correction the new read didn't match ----------
  if (stage.k === "missing") {
    const m = missing[stage.i];
    if (!m) return null;
    const q = `I couldn't find ${m.label} on this new read. Is it still there?`;
    return (
      <section class="teach">
        <p class="muted">{`${stage.i + 1} of ${missing.length} from your last check`}</p>
        {h(q)}
        <ReadAloud text={q} />
        <PhotoBoxes url={url} alt="Your photo with each button numbered" controls={controls} />
        <div class="actions">
          <button
            type="button"
            class="button button--primary"
            onClick={() => {
              setPlacing({ m, i: stage.i });
              setStage(m.kind === "split" ? { k: "split", id: null } : { k: "add", spot: null });
            }}
          >
            Yes, show me where
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              forget(m.key);
              nextMissing(stage.i);
            }}
          >
            No, it's gone
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => nextMissing(stage.i)}
          >
            Ask me next time
          </button>
        </div>
      </section>
    );
  }

  // ---------- confirm, screen 1 ----------
  if (stage.k === "overview") {
    // A second look added controls: say so, and ask the person to check for more.
    const q = added
      ? `I found ${controls.length} controls; did I miss any?`
      : `I found ${controls.length} buttons. Skip this, or check them: answers work either way.`;
    // Up to 8 translations, so a foreign panel reads at a glance.
    const tags = controls.filter((c) => printedDiffers(c)).slice(0, 8);
    return (
      <section class="teach">
        {h("Quick check (optional)")}
        <p class="found">
          Found {controls.length} {controls.length === 1 ? "button" : "buttons"}
        </p>
        <p>{q}</p>
        {tags.length ? (
          <ul class="tags" aria-label="What the buttons say">
            {tags.map((c) => (
              <li key={c.id} class="tag">
                <span lang={langTag(c) ?? undefined}>{printedDiffers(c)}</span>
                <span aria-hidden="true"> → </span>
                <span class="visually-hidden"> means </span>
                {c.meaning ?? c.label}
              </li>
            ))}
          </ul>
        ) : null}
        {added ? null : <p class="missq">Did Panel miss any buttons?</p>}
        <ol class="flow" aria-label="What happens now">
          <li>
            <Icon name="cloud" />
            Read once in the cloud
          </li>
          <li>
            <Icon name="laptop" />
            Answers now run on this device, even offline
          </li>
        </ol>
        <button
          type="button"
          class="button button--primary button--big button--skip"
          onClick={() => setStage({ k: "name" })}
        >
          Skip
        </button>
        <ReadAloud
          text={`Quick check, optional. ${q} ${controls.map((c, i) => `${i + 1}, ${stepNameSpoken(c)}`).join(". ")}`}
        />
        <PhotoBoxes url={url} alt="Your photo with each button numbered" controls={controls} />
        <ol class="controls">
          {controls.map((c) => (
            <li key={c.id}>
              <strong>{shownName(c, c.label)}</strong> <span class="muted">{c.function}</span>
            </li>
          ))}
        </ol>
        <div class="actions">
          <button type="button" class="button button--secondary" onClick={toQuestions}>
            Check the buttons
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
        initialLabel={placing ? (leftover.rename?.[placing.m.key]?.label ?? placing.m.label) : ""}
        onAdd={(label) => {
          if (!stage.spot) return;
          const box = boxAround(stage.spot);
          const saved = placing ? leftover.rename?.[placing.m.key] : undefined;
          setCorr((c) => ({
            ...c,
            add: [...(c.add ?? []), { function: label, ...saved, label, box }],
          }));
          if (placing) {
            forget(placing.m.key);
            setPlacing(null);
            nextMissing(placing.i);
          } else setStage({ k: "overview" });
        }}
        onBack={() => {
          if (placing) {
            setStage({ k: "missing", i: placing.i });
            setPlacing(null);
          } else setStage({ k: "overview" });
        }}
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
          initial={placing ? leftover.split?.[placing.m.key]?.map((p) => p.label ?? "") : undefined}
          onSplit={(a, b) => {
            const saved = placing ? leftover.split?.[placing.m.key] : undefined;
            setCorr((c) => ({
              ...c,
              split: {
                ...c.split,
                [chosen.id]: [
                  { function: a, ...saved?.[0], label: a },
                  { function: b, ...saved?.[1], label: b },
                ],
              },
            }));
            if (placing) {
              forget(placing.m.key);
              setPlacing(null);
              nextMissing(placing.i);
            } else setStage({ k: "overview" });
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
        kind={
          extra === "options"
            ? "options"
            : extra === "adds"
              ? "adds"
              : extra === "hold"
                ? "hold"
                : "guess"
        }
        choices={q.choices ?? []}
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
        onHold={(job) => {
          // A named job becomes the hold function ("fast cool"); "Nothing / not sure" = unknown.
          rename(c.id, holdPatch(job));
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
      suggestion={again?.name ?? map.appliance}
      tasks={again?.tasks}
      onSave={(name, tasks, note) =>
        onDone({
          name,
          map,
          photo: photo.blob,
          tasks,
          corrections: mergeSaved(raw ? keyCorrections(raw, corr) : {}, leftover),
          ...(note ? { note } : {}),
        })
      }
    />
  );
}

type Heading = (text: string) => preact.JSX.Element;

function AddButton(props: {
  heading: Heading;
  url: string;
  controls: readonly Control[];
  spot: { x: number; y: number } | null;
  initialLabel?: string;
  onSpot: (s: { x: number; y: number }) => void;
  onAdd: (label: string) => void;
  onBack: () => void;
}) {
  const [label, setLabel] = useState(props.initialLabel ?? "");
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
  initial?: string[] | undefined;
  onSplit: (a: string, b: string) => void;
  onBack: () => void;
}) {
  const [a, setA] = useState(props.initial?.[0] ?? "");
  const [b, setB] = useState(props.initial?.[1] ?? "");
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
  kind: "guess" | "options" | "adds" | "hold";
  question: string;
  /** Hold question: printed hold names to tap. */
  choices: readonly string[];
  position: string;
  onYes: () => void;
  onRename: (label: string, fn: string) => void;
  onOptions: (options: string[]) => void;
  onAdds: (seconds: number | null) => void;
  onHold: (job: string | null) => void;
  onNotButton: () => void;
  onSkipAll: () => void;
}) {
  const c = props.control;
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState(c.label);
  const [fn, setFn] = useState(c.function);
  const [options, setOptions] = useState("");
  const [job, setJob] = useState("");
  const per = stepSeconds(c);
  const [amount, setAmount] = useState(
    per ? (per < 60 ? `${per} seconds` : `${per / 60} min`) : "",
  );
  const q =
    props.kind === "options"
      ? `What does ${c.label} step through?`
      : props.kind === "adds"
        ? `Each press of ${c.label} adds how much?`
        : props.kind === "hold"
          ? `What does holding ${c.label} do?`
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
        : props.kind === "hold"
          ? c.holdSeconds
            ? `Printed: hold ${c.holdSeconds} seconds. Pressing it: ${c.function}.`
            : `Pressing it: ${c.function}. Some buttons do a second job when held.`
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
      {props.kind === "hold" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (job.trim()) props.onHold(job.trim());
          }}
        >
          {props.choices.length ? (
            <ul class="chips" aria-label="Printed on the panel">
              {props.choices.map((choice) => (
                <li key={choice}>
                  <button
                    type="button"
                    class="button button--secondary"
                    onClick={() => props.onHold(choice)}
                  >
                    {choice}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <label class="field">
            {props.choices.length ? "Something else" : "What holding it does"}
            <input
              value={job}
              placeholder="For example: fast cool, lock"
              onInput={(e) => setJob(e.currentTarget.value)}
            />
          </label>
          <div class="actions">
            <button type="submit" class="button button--primary" disabled={!job.trim()}>
              Save
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => props.onHold(null)}
            >
              Nothing / not sure
            </button>
          </div>
        </form>
      ) : props.kind === "adds" ? (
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
  tasks?: readonly string[] | undefined;
  onSave: (name: string, tasks: string[], note: string) => void;
}) {
  const [name, setName] = useState(
    props.suggestion ? props.suggestion[0]?.toUpperCase() + props.suggestion.slice(1) : "",
  );
  const [tasks, setTasks] = useState([0, 1, 2].map((i) => props.tasks?.[i] ?? ""));
  const [note, setNote] = useState("");
  const q = "What should we call this appliance?";
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={`${q} For example, Kitchen microwave.`} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim())
            props.onSave(name.trim(), tasks.map((t) => t.trim()).filter(Boolean), note.trim());
        }}
      >
        <label class="field">
          Name (for example, Kitchen microwave)
          <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <label class="field">
          Note shown under the name (optional)
          <input value={note} onInput={(e) => setNote(e.currentTarget.value)} />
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
