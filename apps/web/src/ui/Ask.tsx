/** Ask: a saved appliance, a goal, and the answer in plain words (on the device when it can be). */
import { downloadBlob, exportFileName, exportPanel } from "../store/exportPanel";
import {
  chooseAnswer,
  refinedGoal,
  safetyLine,
  stepWords,
  choiceWords,
  LANG_INFO,
  panelLang,
  questionWords,
  wordsToTranslate,
  type Control,
  type Lang,
  type PanelMap,
  type Step,
  type Voice,
  namedArrows,
  stepIds,
  stripBox,
  shownName,
  spokenName,
  type Box,
  chipParts,
  chipWords,
} from "@panel/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  askPanel,
  AskProblem,
  ASK_PROBLEM_COPY,
  type AskEnv,
  type AskProblemKind,
  type AskResult,
} from "../ask/pipeline";
import {
  installVoiceInput,
  listen as listenOnDevice,
  voiceStatus,
  type Listening,
  type VoiceStatus,
} from "../ask/speech";
import type { SavedPanel } from "../store/panels";
import {
  answeredDetail,
  answeredWhere,
  applianceWord,
  cantLine,
  lacksLine,
  missingLine,
} from "./copy";
import { t, tl } from "./strings";
import { LangBar } from "./Lang";
import {
  translatePreparing,
  translateStatus,
  translateWords,
  type TranslateStatus,
} from "../ask/translate";
import { Icon } from "./icons";
import { Crop, cropStyleFor, useImageSize, WithKeys } from "./crop";
import { Guided } from "./Guided";
import {
  loadAnswerLang,
  saveAnswerLang,
  saveLastLang,
  loadDeviceOnly,
  loadOneKeyPerStep,
  saveDeviceOnly,
  saveOneKeyPerStep,
  speak,
} from "./settings";
import { PhotoBoxes } from "./PhotoBoxes";
import { markOnce } from "./marks";
import { ReadAloud, useLocalVoice } from "./ReadAloud";
import {
  choiceParts,
  echoGoal,
  goalFor,
  shownGoal,
  suggestionChips,
  type Suggestion,
} from "./suggest";
import { useObjectUrl } from "./useObjectUrl";

/** Checking a spot the person tapped: idle, looking, nothing there, or couldn't look. */
type SpotState = "idle" | "looking" | "none" | "offline";

export interface AskDeps {
  readonly env: AskEnv;
  /** For tests: whether on-device listening is available (default: ask the browser). */
  readonly canListen?: () => Promise<boolean>;
  /** For tests: on-device voice status and install (default: ask the browser). */
  readonly voice?: {
    status(lang?: string): Promise<VoiceStatus>;
    install(lang?: string): Promise<boolean>;
  };
  /** For tests: on-device listening (default: the browser's, `processLocally`). */
  readonly listen?: (lang: string, onWords: (words: string) => void) => Listening;
  /** For tests: the on-device translator (default: Chrome's Translator API). */
  readonly translate?: {
    status(lang: Lang): Promise<TranslateStatus>;
    words(lang: Lang, words: readonly string[], download: boolean): Promise<Record<string, string>>;
    /** True while the language is already being downloaded (started by a Scan). */
    preparing?(lang: Lang): boolean;
  };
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

/**
 * Badge text per control: one badge per step ("1", or "1, 3" for a control two steps use). A
 * two-button hold or a "▲ or ▼" step rings both controls; only the first carries the number (the
 * other is ringed with an empty badge, unless another step numbers it).
 */
export function stepNumbers(steps: readonly Step[]): Record<string, string> {
  const out: Record<string, string> = {};
  const ringOnly: string[] = [];
  steps.forEach((s, i) => {
    const [first, ...rest] = stepIds(s);
    if (first) out[first] = out[first] ? `${out[first]}, ${i + 1}` : String(i + 1);
    ringOnly.push(...rest);
  });
  for (const id of ringOnly) out[id] ??= "";
  return out;
}

export function Ask({
  panel,
  deps,
  onBack,
  onTeachAgain,
  onRelearn,
  onRename,
  onDelete,
  initialGoal,
  onAsked,
  onMapChange,
}: {
  panel: SavedPanel;
  /** Ask this as soon as the screen opens ("Ask again" on Home): the person's words from last time. */
  initialGoal?: string;
  /** After an answer: the person's own words for it, so Home can offer "Ask again". */
  onAsked?: (goal: string) => void | Promise<void>;
  deps: AskDeps;
  onBack: () => void;
  /** Read this panel's photo again (corrections are kept). */
  onTeachAgain?: () => void;
  /** "Re-learn this appliance": its words learned again (the person's choice only). */
  onRelearn?: () => Promise<boolean>;
  onRename?: (name: string) => void | Promise<void>;
  /** Called only after the person confirms. */
  onDelete?: () => void | Promise<void>;
  /** Save a changed map (a button the person pointed at on the photo). */
  onMapChange?: (map: PanelMap) => void | Promise<void>;
}) {
  const url = useObjectUrl(panel.photo);
  // "Show the buttons": every saved button, numbered on the photo, with what it does.
  const [buttons, setButtons] = useState(false);
  // The goal box (cleared once asked), and what was last asked: the goal and the person's words.
  const [goal, setGoal] = useState("");
  const [asked, setAsked] = useState({ goal: "", shown: "" });
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [relearn, setRelearn] = useState<"idle" | "working" | "done" | "failed">("idle");
  const [problem, setProblem] = useState<AskProblemKind | null>(null);
  const [voice, setVoice] = useState<VoiceStatus | "installing" | "failed">("unavailable");
  // The answer language, remembered per appliance; speech is recognised in it.
  const [answerLang, setAnswerLang] = useState<Lang>(() => loadAnswerLang(panel.id));
  useEffect(() => setAnswerLang(loadAnswerLang(panel.id)), [panel.id]);
  const chooseLang = (l: Lang) => {
    setAnswerLang(l);
    saveAnswerLang(panel.id, l);
    saveLastLang(l);
    // The words it needs are got right away (the tap allows the download): chips and meanings
    // follow the language before anything is asked.
    if (l === "en") return;
    const need = chipsNeed(l) || (panelLang(map.controls) !== l && steps.length > 0);
    if (!need) return;
    void tr.status(l).then((st) => {
      if (st === "downloadable") void getMeanings(l);
    });
  };
  // Button meanings in the answer language, translated on this device (else English).
  // Kept per language, for this appliance (a switch back needs no new translation).
  const [meaningsBy, setMeaningsBy] = useState<Partial<Record<Lang, Record<string, string>>>>({});
  const meanings = meaningsBy[answerLang] ?? {};
  const addMeanings = (l: Lang, got: Record<string, string>) =>
    setMeaningsBy((m) => ({ ...m, [l]: { ...m[l], ...got } }));
  // "none": this device can't translate into the answer language (English is shown).
  const [trState, setTrState] = useState<"ok" | "downloadable" | "getting" | "failed" | "none">(
    "ok",
  );
  const mic = voice === "available";
  const [listening, setListening] = useState(false);
  // "Listening" / "Stopped", announced to screen readers.
  const [micSaid, setMicSaid] = useState("");
  const session = useRef<Listening | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Guided steps are the default answer screen everywhere; the list icon opens the overview.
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
  const ready = deps.env.deviceReady();
  const [deviceOnly, setDeviceOnly] = useState(loadDeviceOnly);
  const [sheet, setSheet] = useState(false);
  const hasVoice = useLocalVoice(answerLang);
  const hasEnglishVoice = useLocalVoice("en");

  useEffect(() => {
    const status = deps.voice
      ? deps.voice.status(answerLang)
      : deps.canListen
        ? deps.canListen().then((ok): VoiceStatus => (ok ? "available" : "unavailable"))
        : voiceStatus(answerLang);
    void status.then(setVoice);
  }, [deps, answerLang]);

  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [spotState, setSpotState] = useState<SpotState>("idle");
  // The map in use: the saved one, plus any button the person pointed at since.
  const [map, setMap] = useState(panel.map);
  useEffect(() => setMap(panel.map), [panel.map]);
  const chips = suggestionChips(map, panel.tasks);

  /** Ask `text` (a how-to's goal, or as typed); `shown` is the person's own words for it. */
  async function ask(text: string, shown: string = text, using: PanelMap = map) {
    const g = text.trim();
    if (!g || busy) return;
    const words = shown.trim() || g;
    setSpot(null);
    setSpotState("idle");
    setGoal("");
    setAsked({ goal: g, shown: words });
    setBusy(true);
    setProblem(null);
    setResult(null);
    setStepMode(true);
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
      void onAsked?.(words);
    } catch (e) {
      setProblem(e instanceof AskProblem ? e.kind : "failed");
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  }
  /** Words typed (or from "Ask again"): a chip's words ask its how-to's own goal. */
  const askWords = (words: string) =>
    void ask(
      goalFor(words, [...chips, ...chips.map((c) => ({ ...c, label: chipText(c) }))]),
      words,
    );
  useEffect(() => {
    if (result || problem) heading.current?.focus();
  }, [result, problem]);
  useEffect(() => {
    if (initialGoal) askWords(initialGoal);
  }, []);

  async function getVoice() {
    setVoice("installing");
    const ok = await (deps.voice?.install ?? installVoiceInput)(answerLang);
    setVoice(ok ? "available" : "failed");
  }

  /** Tap the mic: listen (the words appear in the box); tap again, or pause, to ask. */
  async function listen() {
    if (session.current) {
      session.current.stop();
      return;
    }
    setGoal("");
    setListening(true);
    setMicSaid(tl(answerLang, "ask.listening"));
    const s = (deps.listen ?? listenOnDevice)(answerLang, setGoal);
    session.current = s;
    const heard = await s.result;
    session.current = null;
    setListening(false);
    setMicSaid(t("ask.stopped"));
    if (heard) askWords(heard);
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
      await ask(asked.goal, asked.shown, next);
    } catch {
      setSpotState("offline");
    }
  }

  const shown = { ...panel, map };
  const steps = result ? knownSteps(shown, result.answer.steps) : [];
  const named = namedArrows(map);
  const toTranslate = (lang: Lang = answerLang): string[] => [
    ...wordsToTranslate(named, steps, lang, [
      applianceWord(panel.name),
      result?.answer.missingFunction ?? "",
      ...(result?.answer.questions ?? []).map((q) => /^Which (.+)\?$/.exec(q.text)?.[1] ?? ""),
    ]),
    // The suggestion chips' words, numbers kept (display only: a chip asks its English goal).
    ...chips.flatMap((c) => chipParts(map, c.label, lang)),
  ];
  // Chips this language still needs words for (the samples ship theirs: none).
  const chipsNeed = (lang: Lang) =>
    !result &&
    chips.some((c) => chipParts(map, c.label, lang).some((w) => !(w in (meaningsBy[lang] ?? {}))));
  const tr = deps.translate ?? {
    status: translateStatus,
    words: translateWords,
    preparing: translatePreparing,
  };
  const trKey = `${answerLang}|${toTranslate().join("|")}`;
  useEffect(() => {
    let live = true;
    if (answerLang === "en") {
      setTrState("ok");
      return;
    }
    void (async () => {
      const status = await tr.status(answerLang);
      if (!live) return;
      if (status === "downloadable") {
        // Already being downloaded (picked after a Scan): its words follow when it's ready.
        if (tr.preparing?.(answerLang)) void getMeanings();
        else setTrState((s) => (s === "getting" ? s : "downloadable"));
        return;
      }
      // Unavailable: the English meanings are shown (and said, when chips stay English).
      setTrState(status === "available" ? "ok" : "none");
      if (status === "available") {
        const got = await tr.words(answerLang, toTranslate(), false);
        if (live) addMeanings(answerLang, got);
      }
    })();
    return () => {
      live = false;
    };
  }, [trKey]);
  const getMeanings = async (lang: Lang = answerLang) => {
    setTrState("getting");
    const got = await tr.words(lang, toTranslate(lang), true);
    const ok = Object.keys(got).length > 0 || (await tr.status(lang)) === "available";
    addMeanings(lang, got);
    setTrState(ok ? "ok" : "failed");
  };
  const answerVoice: Voice = { lang: answerLang, tr: (w) => meanings[w] ?? w };
  // A chip in the answer language once every word has a translation; until then, English.
  const chipText = (s: Suggestion) => chipWords(map, s.label, answerVoice, (w) => w in meanings);
  const chipsNeedWords = chipsNeed(answerLang);
  const native = LANG_INFO[answerLang].native;
  const langBar = (
    <div class="lang">
      <LangBar lang={answerLang} panelLang={panelLang(map.controls)} onChange={chooseLang} />
      {/* On a panel printed in the answer language every name is already in it: no offer. */}
      {(trState === "downloadable" &&
        ((steps.length && panelLang(map.controls) !== answerLang) || chipsNeedWords)) ||
      trState === "getting" ? (
        <button
          type="button"
          class="button button--secondary button--small"
          disabled={trState === "getting"}
          onClick={() => void getMeanings()}
        >
          {trState === "getting"
            ? tl(answerLang, "translate.getting")
            : tl(answerLang, "translate.get", { language: native })}
        </button>
      ) : trState === "failed" ? (
        <p class="muted" role="status">
          {tl(answerLang, "translate.failed")}
        </p>
      ) : null}
    </div>
  );
  // Parts of a several-part goal that couldn't be worked out ('I couldn't work out "…".').
  const failed = result
    ? result.answer.words.filter((w) => w.startsWith("I couldn't work out"))
    : [];
  const guided = Boolean(result && stepMode && steps.length);
  // Read aloud lives in the top bar on the overview: the steps, any question, the safety line.
  // No local voice in the answer language: say so, and offer English.
  const readIn = (l: Lang) => {
    if (!result || !steps.length || guided) return "";
    const v: Voice = l === answerLang ? answerVoice : { lang: l, tr: (w) => w };
    return [
      ...steps.map((s, n) =>
        tl(l, "result.stepSpoken", { n: n + 1, words: stepWords(named, s, "speech", v) }),
      ),
      ...(result.answer.questions ?? []).map((q) =>
        q.choices?.length
          ? tl(l, "result.choices", {
              q: questionWords(map, q, v),
              list: q.choices
                .map((c) => (l === "en" ? choiceParts(c)[0] : choiceWords(map, q, c, v)))
                .join(", "),
            })
          : questionWords(map, q, v),
      ),
      safetyLine(map, steps, l),
    ].join(" ");
  };
  const readLang: Lang = hasVoice ? answerLang : "en";
  const readText = hasVoice || hasEnglishVoice ? readIn(readLang) : "";
  const noVoiceNote =
    readText && !hasVoice && answerLang !== "en"
      ? tl(answerLang, "read.noVoice", { language: native })
      : "";

  return (
    <section class={`ask${result ? " ask--answered" : ""}${guided ? " ask--guided" : ""}`}>
      <div class="ask__bar">
        <button type="button" class="button button--link ask__back" onClick={onBack}>
          <Icon name="back" />
          {t("ask.back")}
        </button>
        <span class="ask__spacer" />
        {readText ? (
          <button
            type="button"
            class="icon-button"
            aria-label={hasVoice ? tl(answerLang, "guided.read") : tl(answerLang, "read.english")}
            onClick={() => speak(readText, readLang)}
          >
            <Icon name="speaker" />
          </button>
        ) : null}
        <MoreMenu
          name={panel.name}
          settingsOpen={sheet}
          onSettings={() => setSheet(!sheet)}
          buttonsOpen={buttons}
          onButtons={() => setButtons(!buttons)}
          onTeachAgain={onTeachAgain}
          onRelearn={
            onRelearn && relearn !== "working"
              ? () => {
                  setRelearn("working");
                  onRelearn().then(
                    () => setRelearn("done"),
                    () => setRelearn("failed"),
                  );
                }
              : undefined
          }
          onRename={onRename}
          onDelete={onDelete}
          onExport={async () => downloadBlob(await exportPanel(panel), exportFileName(panel.name))}
        />
      </div>
      <div class="ask__title">
        <h2 class="ask__name">{panel.name}</h2>
        {ready ? (
          <p class="status-dot" data-testid="status">
            <span class="status-dot__dot" aria-hidden="true" />
            {tl(answerLang, "status.ready")}
          </p>
        ) : null}
      </div>
      {panel.note ? <p class="panel-note">{panel.note}</p> : null}
      {guided ? null : langBar}
      {noVoiceNote ? <p class="muted">{noVoiceNote}</p> : null}
      <p role="status" class="progress" hidden={relearn === "idle"}>
        {relearn === "working"
          ? t("actions.relearning")
          : relearn === "done"
            ? t("actions.relearned")
            : relearn === "failed"
              ? t("actions.relearnFailed")
              : ""}
      </p>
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
      {buttons && url ? (
        <ButtonList url={url} controls={map.controls} onClose={() => setButtons(false)} />
      ) : null}
      {url && !buttons && (!result || (!steps.length && result.answer.questions?.length)) ? (
        <Hero url={url} map={map} alt={t("ask.photoAlt", { name: panel.name })} />
      ) : null}
      <p role="status" aria-live="polite" class="progress">
        {busy
          ? waiting
            ? t("ask.waiting")
            : t("ask.working")
          : voice === "installing"
            ? tl(answerLang, "ask.voiceGetting")
            : voice === "failed"
              ? tl(answerLang, "ask.voiceFailed")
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
          goal={asked.goal}
          shown={asked.shown}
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
          lang={answerLang}
          voice={answerVoice}
          langBar={langBar}
          chipText={chipText}
          onAsk={(g, words) => void ask(g, words)}
          onChoose={(index, choice) => {
            // A vague goal's choice asks again with it; a dial's choice adds its step.
            if (result.answer.questions?.[index]?.refine)
              void ask(
                refinedGoal(asked.goal, choice),
                refinedGoal(asked.shown, choiceParts(choice)[0]),
              );
            else setResult({ ...result, answer: chooseAnswer(map, result.answer, index, choice) });
          }}
        />
      ) : null}
      {guided ? null : (
        <form
          class="ask__dock"
          onSubmit={(e) => {
            e.preventDefault();
            // The phone keyboard closes once asked, so it doesn't cover the answer.
            (document.activeElement as HTMLElement | null)?.blur();
            askWords(goal);
          }}
        >
          {!result && chips.length && chipsNeedWords && trState === "getting" ? (
            <p class="muted chips__note" role="status">
              {tl(answerLang, "translate.readying", { language: native })}
            </p>
          ) : !result && chips.length && chipsNeedWords && trState === "none" ? (
            <p class="muted chips__note" role="status">
              {tl(answerLang, "translate.unavailable", { language: native })}
            </p>
          ) : null}
          {!result && chips.length ? (
            <ul class="chips chips--row" aria-label="Suggestions">
              {chips.map((s) => (
                <li key={s.label}>
                  <button
                    type="button"
                    class="button suggestion"
                    disabled={busy}
                    onClick={() => void ask(s.goal, chipText(s))}
                  >
                    {chipText(s)}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div class="goalbox">
            <input
              aria-label={tl(answerLang, "ask.question")}
              value={goal}
              onInput={(e) => setGoal(e.currentTarget.value)}
              placeholder={
                listening ? tl(answerLang, "ask.listening") : tl(answerLang, "ask.question")
              }
              enterKeyHint="send"
              readOnly={listening}
            />
            {mic ? (
              <button
                type="button"
                class={`icon-button goalbox__mic${listening ? " is-listening" : ""}`}
                aria-label={
                  listening ? tl(answerLang, "ask.stopListening") : tl(answerLang, "ask.speak")
                }
                aria-pressed={listening}
                onClick={() => void listen()}
                disabled={busy}
              >
                <Icon name="mic" />
              </button>
            ) : null}
            <button
              type="submit"
              class="goalbox__send"
              aria-label={tl(answerLang, "ask.ask")}
              disabled={!goal.trim() || busy}
            >
              <Icon name="send" />
            </button>
          </div>
          {listening ? (
            <p class="goalbox__listening" aria-hidden="true">
              {tl(answerLang, "ask.listening")}
            </p>
          ) : null}
          {mic ? (
            <p class="visually-hidden" role="status" aria-live="polite" data-testid="mic-status">
              {micSaid}
            </p>
          ) : null}
          {voice === "downloadable" || voice === "installing" || voice === "failed" ? (
            <button
              type="button"
              class="button button--link"
              onClick={() => void getVoice()}
              disabled={voice === "installing"}
            >
              {voice === "installing"
                ? tl(answerLang, "ask.voiceGetting")
                : tl(answerLang, "ask.voiceGet")}
            </button>
          ) : null}
        </form>
      )}
    </section>
  );
}

/** The control area of the photo with a small margin, widened or heightened to an aspect of 1–2.4. */
export function heroRegion(map: PanelMap, ratio: number): Box {
  const s = stripBox(map);
  const m = 0.04;
  let x0 = Math.max(0, s.x - m);
  let y0 = Math.max(0, s.y - m);
  let x1 = Math.min(1, s.x + s.w + m);
  let y1 = Math.min(1, s.y + s.h + m);
  const aspect = ((x1 - x0) * ratio) / Math.max(y1 - y0, 0.001);
  const grow = (a0: number, a1: number, want: number): [number, number] => {
    const w = Math.min(1, want);
    const c = (a0 + a1) / 2;
    const lo = Math.min(Math.max(0, c - w / 2), 1 - w);
    return [lo, lo + w];
  };
  if (aspect < 1) [x0, x1] = grow(x0, x1, (y1 - y0) / ratio);
  else if (aspect > 2.4) [y0, y1] = grow(y0, y1, ((x1 - x0) * ratio) / 2.4);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The Ask hero: the saved photo cropped to the buttons. */
function Hero({ url, map, alt }: { url: string; map: PanelMap; alt: string }) {
  const img = useImageSize(url);
  const ratio = img.w / img.h;
  const style = cropStyleFor(url, heroRegion(map, ratio), ratio);
  return <div class="ask__hero" role="img" aria-label={alt} style={style} data-testid="hero" />;
}

/** A question's choice: the English first, the printed words smaller below. */
function ChoiceChip({ choice, onClick }: { choice: string; onClick: () => void }) {
  const [english, printed] = choiceParts(choice);
  return (
    <button type="button" class="button choice" onClick={onClick}>
      <span class="choice__english">{english}</span>
      {printed ? (
        <span class="choice__printed" lang="">
          {printed}
        </span>
      ) : null}
    </button>
  );
}

function Result(props: {
  panel: SavedPanel;
  /** What was asked, and the person's own words for it (for the echo). */
  goal: string;
  shown: string;
  result: AskResult;
  steps: Step[];
  failed: string[];
  url: string;
  heading: { current: HTMLHeadingElement | null };
  stepMode: boolean;
  setStepMode: (on: boolean) => void;
  groupDigits?: boolean;
  /** The answer language and its on-device meanings; the language chips. */
  lang: Lang;
  voice: Voice;
  langBar: ComponentChildren;
  /** A suggestion chip's words in the answer language (display only). */
  chipText: (s: Suggestion) => string;
  onChoose: (index: number, choice: string) => void;
  /** A can't-do chip: ask that instead. */
  onAsk: (goal: string, shown: string) => void;
  /** Couldn't find the named button: the spot the person marked on the photo, and checking it. */
  spot: { x: number; y: number } | null;
  spotState: SpotState;
  onPick?: (at: { x: number; y: number }) => void;
  onCheck: (fn: string) => void;
}) {
  const { panel, result, steps, failed, url, lang, voice } = props;
  // A new answer (or a chosen dial position) starts the guided steps again from step 1.
  // (Counted during render, not in an effect, so a late effect never resets a step already taken.)
  const seen = useRef<{ result: AskResult | null; gen: number }>({ result: null, gen: 0 });
  if (seen.current.result !== result) seen.current = { result, gen: seen.current.gen + 1 };
  const gen = seen.current.gen;
  // Arrow pairs named after what they set ("Freezer ▲"), as in the answer.
  const shownMap = namedArrows(panel.map);
  const words = steps.map((s) => stepWords(shownMap, s, "screen", voice));
  const notes = failed;
  // A step the rules dropped instead of guessing comes back as one short question.
  const questions = result.answer.questions ?? [];
  const onlyQuestion = steps.length === 0 && questions.length > 0;
  // Never a blank list shown as an answer: no steps → say why, plainly, as the heading.
  const cant = steps.length === 0 && result.answer.noAnswer === "cant";
  // A job this appliance doesn't do ("quick dry" on a washer), decided in code: name the job.
  const lacks = cant ? result.answer.lacks : undefined;
  // No button for the function the goal names: never a stand-in; ask for a tap on the photo.
  const absent =
    steps.length === 0 && result.answer.noAnswer === "missing"
      ? (result.answer.missingFunction ?? null)
      : null;
  const noAnswer =
    steps.length === 0 && !onlyQuestion
      ? absent
        ? missingLine(panel.name, absent, lang, voice.tr)
        : lacks
          ? lacksLine(panel.name, lacks.verb, lang, voice.tr)
          : cant
            ? cantLine(panel.name, props.shown, lang, voice.tr)
            : tl(lang, "unclear")
      : null;
  // Can't do that: up to 3 things it can do, one tap each; the closest one first (the part of the
  // goal it can do, or the same goal with its own job), never answered silently.
  const closest = lacks?.tryGoal ? [{ label: lacks.tryGoal, goal: lacks.tryGoal }] : [];
  const tries = cant
    ? [
        ...closest,
        ...suggestionChips(panel.map, panel.tasks, 3).filter(
          (s) => !closest.some((c) => c.label.toLowerCase() === s.label.toLowerCase()),
        ),
      ].slice(0, 3)
    : [];
  const where = answeredWhere(result.ranOn, lang);
  const stepMode = props.stepMode && steps.length > 0;
  const photo = photoTargets(panel.map, steps);
  const img = useImageSize(url);
  const ratio = img.w / img.h;
  const boxOf = (id: string) => panel.map.controls.find((c) => c.id === id)?.box;
  // A question: only the question, a short line, and its choices (English first).
  const asks = questions.map((q, n) => (
    <div key={q.text} class="question" role="group" aria-labelledby={`q${n}`}>
      {onlyQuestion && n === 0 ? (
        <h3 id={`q${n}`} data-testid="question" ref={props.heading} tabIndex={-1}>
          {questionWords(panel.map, q, voice)}
        </h3>
      ) : (
        <p id={`q${n}`} data-testid="question">
          {questionWords(panel.map, q, voice)}
        </p>
      )}
      {onlyQuestion ? <p class="muted">{tl(lang, "question.pick")}</p> : null}
      {q.choices?.length ? (
        <ul class="chips">
          {q.choices.map((choice) => (
            <li key={choice}>
              {lang === "en" ? (
                <ChoiceChip choice={choice} onClick={() => props.onChoose(n, choice)} />
              ) : (
                <button
                  type="button"
                  class="button choice"
                  onClick={() => props.onChoose(n, choice)}
                >
                  <span class="choice__english">
                    {choiceWords(panel.map, q, choiceParts(choice)[0], voice)}
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  ));
  const notesAndWhere = (
    <>
      {notes.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {/* With steps, "Suggested steps" is part of the safety line (one line, not two). */}
      {result.answer.mode === "fallback" && !steps.length ? (
        <p class="label label--warn">{tl(lang, "result.fallback")}</p>
      ) : null}
      {/* The hybrid chip: where this answer was worked out; open it for where it came from. */}
      <WhereSheet result={result} where={where} lang={lang} />
    </>
  );
  // Before pressing Start when a step presses Start, else that the display shows the change.
  // Only where there are steps to press: never on a question or a can't-do.
  const safety = safetyLine(panel.map, steps, lang, result.answer.mode === "fallback");

  if (stepMode) {
    return (
      <div class="result result--guided">
        <Guided
          key={`${gen}-${props.groupDigits ? "g" : "k"}`}
          map={panel.map}
          url={url}
          steps={steps}
          groupDigits={Boolean(props.groupDigits)}
          goal={echoGoal(props.goal, props.shown, tl(lang, "guided.goal"))}
          heading={props.heading}
          asks={asks}
          safety={safety}
          footer={
            <>
              {notesAndWhere}
              {props.langBar}
            </>
          }
          lang={lang}
          voice={voice}
          onShowAll={() => props.setStepMode(false)}
        />
      </div>
    );
  }

  if (onlyQuestion)
    return (
      <div class="result">
        {asks}
        {notesAndWhere}
      </div>
    );

  const said = shownGoal(props.goal, props.shown);
  return (
    <div class="result">
      <h3 ref={props.heading} tabIndex={-1}>
        {noAnswer ??
          (steps.length === 1
            ? tl(lang, "result.steps.one", { goal: said })
            : tl(lang, "result.steps", { n: steps.length, goal: said }))}
      </h3>
      {lacks?.spin ? (
        <p class="muted">
          {lang === "en"
            ? t("cant.spin", { spin: lacks.spin })
            : voice.tr(t("cant.spin", { spin: lacks.spin }))}
        </p>
      ) : null}
      {tries.length ? (
        <div class="tries" role="group" aria-labelledby="tries-h">
          <p id="tries-h">{tl(lang, "cant.try")}</p>
          <ul class="chips">
            {tries.map((s) => (
              <li key={s.label}>
                <button
                  type="button"
                  class="button button--secondary suggestion"
                  onClick={() => props.onAsk(s.goal, props.chipText(s))}
                >
                  {props.chipText(s)}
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
            pickLabel={tl(lang, "spot.photo")}
          />
          <button
            type="button"
            class="button button--primary"
            disabled={!props.spot || props.spotState === "looking"}
            onClick={() => props.onCheck(absent)}
          >
            {tl(lang, "spot.check")}
          </button>
          <p class="muted">{tl(lang, "spot.privacy")}</p>
          <p role="status">
            {props.spotState === "looking"
              ? tl(lang, "spot.looking")
              : props.spotState === "none"
                ? tl(lang, "spot.none")
                : props.spotState === "offline"
                  ? tl(lang, "spot.offline")
                  : ""}
          </p>
        </div>
      ) : noAnswer && !cant ? (
        <p class="muted">{tl(lang, "result.asked", { goal: props.shown })}</p>
      ) : null}
      {steps.length ? (
        <>
          <PhotoBoxes
            url={url}
            alt={tl(lang, "result.photoAlt", { n: steps.length })}
            controls={photo.controls}
            highlight={[...new Set(photo.steps.flatMap((s) => stepIds(s)))]}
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
          {asks}
          <p class="safety note">
            <Icon name="info" />
            {safety}
          </p>
        </>
      ) : null}
      {notesAndWhere}
    </div>
  );
}

/**
 * The hybrid chip, and what it opens: where this answer came from, as three steps (read online
 * once → saved on this device → answered here), and one honest sentence.
 */
function WhereSheet({ result, where, lang }: { result: AskResult; where: string; lang: Lang }) {
  const online = result.ranOn === "cloud";
  return (
    <details class={`hybrid${online ? " hybrid--cloud" : " hybrid--device"}`}>
      <summary>
        {online ? <Icon name="cloud" /> : <span class="led" aria-hidden="true" />}
        <span data-testid="where">{where}</span>
        <Icon name="info" />
      </summary>
      <div class="where">
        <p>{answeredDetail(result.ranOn, result.latencyMs, lang)}</p>
      </div>
    </details>
  );
}

/**
 * The ⋯ menu in the top bar: answer settings, rename, read the photo again, re-learn the
 * appliance's words, save as a file, and
 * delete (with a plain confirm, never a browser dialog).
 */
function MoreMenu(props: {
  name: string;
  settingsOpen: boolean;
  onSettings: () => void;
  buttonsOpen: boolean;
  onButtons: () => void;
  onTeachAgain?: (() => void) | undefined;
  onRelearn?: (() => void) | undefined;
  onRename?: ((name: string) => void | Promise<void>) | undefined;
  onDelete?: (() => void | Promise<void>) | undefined;
  onExport?: (() => void | Promise<void>) | undefined;
}) {
  const [mode, setMode] = useState<"closed" | "open" | "rename" | "delete">("closed");
  const [name, setName] = useState(props.name);
  const focus = useRef<HTMLElement | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  useEffect(() => focus.current?.focus(), [mode]);
  const close = () => {
    setMode("closed");
    toggle.current?.focus();
  };
  const item = (label: string, f: () => void, first = false) => (
    <li>
      <button
        type="button"
        class="more__item"
        ref={(el) => {
          if (first) focus.current = el;
        }}
        onClick={f}
      >
        {label}
      </button>
    </li>
  );
  return (
    <div
      class="more"
      onKeyDown={(e) => {
        if (e.key === "Escape" && mode !== "closed") close();
      }}
    >
      <button
        type="button"
        class="icon-button"
        ref={toggle}
        aria-label={t("ask.more")}
        aria-expanded={mode !== "closed"}
        aria-controls="more-panel"
        onClick={() => (mode === "closed" ? setMode("open") : close())}
      >
        <Icon name="more" />
      </button>
      {mode === "open" ? (
        <ul id="more-panel" class="more__panel" aria-label={t("ask.more")}>
          {item(
            t("ask.settings"),
            () => {
              props.onSettings();
              setMode("closed");
            },
            true,
          )}
          {item(props.buttonsOpen ? t("actions.hideButtons") : t("actions.buttons"), () => {
            props.onButtons();
            setMode("closed");
          })}
          {props.onRename ? item(t("actions.rename"), () => setMode("rename")) : null}
          {props.onTeachAgain ? item(t("actions.again"), props.onTeachAgain) : null}
          {props.onRelearn
            ? item(t("actions.relearn"), () => {
                close();
                props.onRelearn?.();
              })
            : null}
          {props.onExport
            ? item(t("actions.export"), () => {
                setMode("closed");
                void props.onExport?.();
              })
            : null}
          {props.onDelete ? item(t("actions.delete"), () => setMode("delete")) : null}
        </ul>
      ) : null}
      {mode === "rename" ? (
        <form
          id="more-panel"
          class="more__panel"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void props.onRename?.(name.trim());
            close();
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
                close();
              }}
            >
              {t("actions.cancel")}
            </button>
          </div>
        </form>
      ) : null}
      {mode === "delete" ? (
        <div id="more-panel" class="more__panel confirm" role="group" aria-labelledby="delete-q">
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
            <button type="button" class="button button--secondary" onClick={close}>
              {t("actions.keep")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * "Show the buttons": the saved photo with every button numbered, and a list of what each one
 * does, the same as the Scan's check, any time after. Read-only; Read the photo again changes it.
 */
function ButtonList(props: { url: string; controls: readonly Control[]; onClose: () => void }) {
  const { controls } = props;
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => heading.current?.focus(), []);
  // A row tapped: only that button is shown on the photo (a busy panel has many numbers).
  const [picked, setPicked] = useState<string | null>(null);
  const n = picked ? controls.findIndex((c) => c.id === picked) + 1 : 0;
  const photo = useRef<HTMLDivElement | null>(null);
  const pick = (id: string) => {
    const on = picked === id;
    setPicked(on ? null : id);
    // On a phone the photo sits above the list: bring it back into view (a laptop keeps it pinned).
    if (!on) {
      const still = matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      photo.current?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
    }
  };
  // Three parts, like an answer: on a laptop the photo stays in view on the left.
  return (
    <>
      <section id="button-list" class="sheet button-list" aria-labelledby="button-list-h">
        <h3 id="button-list-h" ref={heading} tabIndex={-1}>
          {t("buttons.title")}
        </h3>
        {controls.length ? (
          <>
            <p class="muted">{t("buttons.tap")}</p>
            <ReadAloud
              text={controls
                .map(
                  (c, i) =>
                    `${t("check.spoken", { n: i + 1, name: spokenName(c, c.label) })} ${c.function}.`,
                )
                .join(" ")}
            />
          </>
        ) : (
          <p>{t("buttons.none")}</p>
        )}
      </section>
      {controls.length ? (
        <div class="button-list__photo" ref={photo}>
          <PhotoBoxes
            url={props.url}
            alt={t("check.numberedAlt")}
            controls={controls}
            {...(picked ? { highlight: [picked], numbers: { [picked]: String(n) } } : {})}
          />
        </div>
      ) : null}
      <div class="button-list__list">
        {controls.length ? (
          <ol class="button-list__rows" data-testid="button-list">
            {controls.map((c, i) => (
              <li key={c.id}>
                <button
                  type="button"
                  class="button-list__row"
                  aria-pressed={picked === c.id}
                  onClick={() => pick(c.id)}
                >
                  <span class="button-list__n">{i + 1}</span>
                  <span>
                    <strong>{shownName(c, c.label)}</strong> <span class="muted">{c.function}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : null}
        <button type="button" class="button button--secondary" onClick={props.onClose}>
          {t("actions.hideButtons")}
        </button>
      </div>
    </>
  );
}
