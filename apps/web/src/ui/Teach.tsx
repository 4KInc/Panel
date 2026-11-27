/**
 * Teach: photo → map → highlights → confirm step → name and usual tasks → save.
 * One question per screen, plain words, every question can be read aloud.
 */
import { t } from "./strings";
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
  type PhotoIssue,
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
  /** The photo check before a Scan (too dark, glare, blurry); none: no check. */
  readonly check?: (photo: Blob) => Promise<PhotoIssue | null>;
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
  | { k: "quality"; issue: PhotoIssue; photo: PreparedPhoto }
  | { k: "overview" }
  | { k: "add"; spot: { x: number; y: number } | null }
  | { k: "split"; id: string | null }
  | { k: "notButton" }
  | { k: "question"; i: number }
  | { k: "missing"; i: number }
  | { k: "name" };

const PROGRESS: Record<LearnProgress, string> = {
  finding: t("teach.progress.finding"),
  retrying: t("teach.progress.retrying"),
  checking: t("teach.progress.checking"),
};

/** A box around a tapped spot, kept inside the photo. */
export function boxAround(spot: { x: number; y: number }, w = 0.1, h = 0.08): Box {
  const x = Math.max(0, Math.min(1 - w, spot.x - w / 2));
  const y = Math.max(0, Math.min(1 - h, spot.y - h / 2));
  return { x, y, w, h };
}

/** A control's name read aloud: the English, and where to look for printed text in another script. */
const stepNameSpoken = (c: Control) => spokenName(c, c.label);

/** A new appliance is named by its type ("washing machine" → "Washing machine"); editable. */
export function applianceName(type: string): string {
  const s = type.trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

function guessText(c: Control): string {
  const guess = t("teach.guess", { fn: c.function });
  return c.holdFunction ? `${guess} ${t("teach.guess.hold", { fn: c.holdFunction })}` : guess;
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
        // A sideways photo turned upright: the upright one is shown and saved.
        onRotated: (up) => {
          if (!ctl.signal.aborted) setPhoto(up);
        },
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
      // A new photo that's too dark, glared or blurry: say so before the Scan (a saved one: no).
      const issue = !saved && deps.check ? await deps.check(p.blob) : null;
      if (issue) {
        setStage({ k: "quality", issue, photo: p });
        return;
      }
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
        {/* The same back link as Ask, in the same place. */}
        <button type="button" class="button button--link ask__back" onClick={onCancel}>
          <Icon name="back" />
          {t("ask.back")}
        </button>
        {h(t("teach.photo.title"))}
        <p>{t("teach.photo.tip")}</p>
        <label
          class={`drop drop--frame${dragging ? " drop--over" : ""}`}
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
          <span class="button button--primary button--big">{t("teach.pick")}</span>
          <span class="drop__hint">{t("teach.drop")}</span>
          <input
            class="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            data-testid="photo-input"
            onChange={(e) => void usePhoto(e.currentTarget.files?.[0])}
          />
          {/* A simple frame: four corners around where the buttons should go. */}
          <span class="frame" aria-hidden="true" />
        </label>
      </section>
    );
  }

  if (stage.k === "mapping") {
    return (
      <section class="teach">
        {h(t("teach.reading"))}
        <p class="progress" role="status" aria-live="polite">
          <span class="progress__bar" aria-hidden="true" />
          {PROGRESS[stage.progress]}
        </p>
        <button type="button" class="button button--secondary" onClick={cancel}>
          {t("teach.cancel")}
        </button>
        {url ? (
          <div class="scanning">
            <PhotoBoxes url={url} alt={t("teach.yourPhoto")} controls={[]} />
            <p class="scanning__note">
              <Icon name="cloud" />
              {t("teach.once")}
            </p>
          </div>
        ) : null}
      </section>
    );
  }

  if (stage.k === "quality") {
    const p = stage.photo;
    return (
      <section class="teach calm" role="alert">
        <span class="calm__glyph">
          <Icon name="minus" />
        </span>
        {h(t("teach.quality.title"))}
        <p>{t(`teach.quality.${stage.issue}`)}</p>
        <div class="actions">
          <button
            type="button"
            class="button button--primary"
            onClick={() => setStage({ k: "pick" })}
          >
            {t("teach.quality.retake")}
          </button>
          <button type="button" class="button button--secondary" onClick={() => void learn(p)}>
            {t("teach.quality.anyway")}
          </button>
        </div>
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
            <p>{t("teach.tips")}</p>
            <ul class="tips">
              {PHOTO_TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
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
              {t("teach.retry")}
            </button>
          ) : null}
          {stage.kind !== "paused" ? (
            <button
              type="button"
              class="button button--secondary"
              onClick={() => setStage({ k: "pick" })}
            >
              {t("teach.clearer")}
            </button>
          ) : null}
          <button type="button" class="button button--secondary" onClick={onCancel}>
            {t("teach.back")}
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
    const q = t("teach.missing.q", { label: m.label });
    return (
      <section class="teach">
        <p class="muted">{t("teach.missing.position", { i: stage.i + 1, n: missing.length })}</p>
        {h(q)}
        <ReadAloud text={q} />
        <PhotoBoxes url={url} alt={t("check.numberedAlt")} controls={controls} />
        <div class="actions">
          <button
            type="button"
            class="button button--primary"
            onClick={() => {
              setPlacing({ m, i: stage.i });
              setStage(m.kind === "split" ? { k: "split", id: null } : { k: "add", spot: null });
            }}
          >
            {t("teach.missing.yes")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              forget(m.key);
              nextMissing(stage.i);
            }}
          >
            {t("teach.missing.gone")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => nextMissing(stage.i)}
          >
            {t("teach.missing.later")}
          </button>
        </div>
      </section>
    );
  }

  // ---------- confirm, screen 1 ----------
  if (stage.k === "overview") {
    const found =
      controls.length === 1 ? t("teach.found.one") : t("teach.found", { n: controls.length });
    const q = t("check.title");
    // Up to 8 translations, so a foreign panel reads at a glance.
    const tags = controls.filter((c) => printedDiffers(c)).slice(0, 8);
    return (
      <section class="teach">
        {h(found)}
        {map.cutOff ? (
          <p class="note" role="note">
            {t("teach.quality.cutOff")}
          </p>
        ) : null}
        <p>{q}</p>
        {tags.length ? (
          <ul class="tags" aria-label={t("check.tags")}>
            {tags.map((c) => (
              <li key={c.id} class="tag">
                <span lang={langTag(c) ?? undefined}>{printedDiffers(c)}</span>
                <span aria-hidden="true"> → </span>
                <span class="visually-hidden"> {t("check.means")} </span>
                {c.meaning ?? c.label}
              </li>
            ))}
          </ul>
        ) : null}
        <p class="flow">
          <Icon name="laptop" />
          {t("check.offline")}
        </p>
        <button
          type="button"
          class="button button--primary button--big button--skip"
          onClick={() => setStage({ k: "name" })}
        >
          {t("check.ok")}
        </button>
        <ReadAloud
          text={[
            found,
            q,
            ...controls.map((c, i) => t("check.spoken", { n: i + 1, name: stepNameSpoken(c) })),
          ].join(" ")}
        />
        <PhotoBoxes url={url} alt={t("check.numberedAlt")} controls={controls} />
        <ol class="controls">
          {controls.map((c) => (
            <li key={c.id}>
              <strong>{shownName(c, c.label)}</strong> <span class="muted">{c.function}</span>
            </li>
          ))}
        </ol>
        <div class="actions">
          <button type="button" class="button button--secondary" onClick={toQuestions}>
            {t("check.each")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "add", spot: null })}
          >
            {t("check.add")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "split", id: null })}
          >
            {t("check.split")}
          </button>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => setStage({ k: "notButton" })}
          >
            {t("check.notButton")}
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
    const q = isSplit ? t("split.q") : t("notButton.q");
    return (
      <section class="teach">
        {h(q)}
        <ReadAloud text={q} />
        {!isSplit ? <p>{t("notButton.example")}</p> : null}
        <PhotoBoxes url={url} alt={t("check.numberedAlt")} controls={controls} />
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
          {t("teach.backShort")}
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
      suggestion={again?.name ?? applianceName(map.appliance)}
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
  const q = props.spot ? t("add.q.name") : t("add.q.spot");
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={q} />
      <PhotoBoxes
        url={props.url}
        alt={t("teach.yourPhoto")}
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
            {t("add.name")}
            <input value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
          </label>
          <button type="submit" class="button button--primary" disabled={!label.trim()}>
            {t("add.save")}
          </button>
        </form>
      ) : (
        <p>{t("add.keyboard")}</p>
      )}
      <button type="button" class="button button--secondary" onClick={props.onBack}>
        {t("teach.backShort")}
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
  const q = t("splitNames.q", { label: props.control.label });
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={q} />
      <PhotoBoxes
        url={props.url}
        alt={t("teach.yourPhoto")}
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
          {t("splitNames.first")}
          <input value={a} onInput={(e) => setA(e.currentTarget.value)} />
        </label>
        <label class="field">
          {t("splitNames.second")}
          <input value={b} onInput={(e) => setB(e.currentTarget.value)} />
        </label>
        <button type="submit" class="button button--primary" disabled={!a.trim() || !b.trim()}>
          {t("splitNames.save")}
        </button>
      </form>
      <button type="button" class="button button--secondary" onClick={props.onBack}>
        {t("teach.backShort")}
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
    per ? (per < 60 ? t("q.seconds", { n: per }) : t("q.min", { n: per / 60 })) : "",
  );
  const q =
    props.kind === "options"
      ? t("q.steps", { label: c.label })
      : props.kind === "adds"
        ? t("q.adds", { label: c.label })
        : props.kind === "hold"
          ? t("q.hold", { label: c.label })
          : c.mergedOrUncertain
            ? t("q.one", { label: c.label })
            : t("q.does", { label: c.label });
  const guess =
    props.kind === "guess"
      ? guessText(c)
      : props.kind === "adds"
        ? per
          ? t("q.guess", {
              value:
                per < 60
                  ? t("q.seconds", { n: per })
                  : per === 60
                    ? t("q.minute")
                    : t("q.minutes", { n: per / 60 }),
            })
          : t("q.addsExample")
        : props.kind === "hold"
          ? c.holdSeconds
            ? t("q.holdPrinted", { s: c.holdSeconds, fn: c.function })
            : t("q.holdMaybe", { fn: c.function })
          : t("q.doesExample");
  return (
    <section class="teach">
      <p class="muted">{props.position}</p>
      {props.heading(q)}
      <ReadAloud text={`${q} ${guess}`} />
      <PhotoBoxes
        url={props.url}
        alt={t("q.outlined", { label: c.label })}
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
            <ul class="chips" aria-label={t("q.printed")}>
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
            {props.choices.length ? t("q.else") : t("q.holdDoes")}
            <input
              value={job}
              placeholder={t("q.holdExample")}
              onInput={(e) => setJob(e.currentTarget.value)}
            />
          </label>
          <div class="actions">
            <button type="submit" class="button button--primary" disabled={!job.trim()}>
              {t("q.save")}
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => props.onHold(null)}
            >
              {t("q.none")}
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
            {t("q.addsLabel")}
            <input value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
          </label>
          <div class="actions">
            <button
              type="submit"
              class="button button--primary"
              disabled={secondsFromAnswer(amount) === null}
            >
              {t("q.save")}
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
            {t("q.stepsLabel")}
            <input value={options} onInput={(e) => setOptions(e.currentTarget.value)} />
          </label>
          <div class="actions">
            <button type="submit" class="button button--primary">
              {t("q.save")}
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
            {t("q.nameLabel")}
            <input value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
          </label>
          <label class="field">
            {t("q.doesLabel")}
            <input value={fn} onInput={(e) => setFn(e.currentTarget.value)} />
          </label>
          <button type="submit" class="button button--primary" disabled={!label.trim()}>
            {t("q.save")}
          </button>
        </form>
      ) : (
        <div class="actions">
          <button type="button" class="button button--primary" onClick={props.onYes}>
            {t("q.yes")}
          </button>
          <button type="button" class="button button--secondary" onClick={() => setRenaming(true)}>
            {t("q.rename")}
          </button>
          <button type="button" class="button button--secondary" onClick={props.onNotButton}>
            {t("q.notButton")}
          </button>
        </div>
      )}
      <button type="button" class="button button--link" onClick={props.onSkipAll}>
        {t("q.skipRest")}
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
  const q = t("name.q");
  return (
    <section class="teach">
      {props.heading(q)}
      <ReadAloud text={`${q} ${t("name.example")}`} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim())
            props.onSave(name.trim(), tasks.map((x) => x.trim()).filter(Boolean), note.trim());
        }}
      >
        <label class="field">
          {t("name.label")}
          <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <label class="field">
          {t("name.note")}
          <input value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        </label>
        <fieldset class="field">
          <legend>{t("name.tasks")}</legend>
          {tasks.map((task, i) => (
            <input
              key={i}
              aria-label={t("name.task", { n: i + 1 })}
              value={task}
              placeholder={i === 0 ? t("name.taskExample") : ""}
              onInput={(e) => {
                const v = e.currentTarget.value;
                setTasks((old) => old.map((x, j) => (j === i ? v : x)));
              }}
            />
          ))}
        </fieldset>
        <button type="submit" class="button button--primary button--big" disabled={!name.trim()}>
          {t("name.save")}
        </button>
      </form>
    </section>
  );
}
