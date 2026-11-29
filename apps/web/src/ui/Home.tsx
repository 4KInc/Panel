import { useEffect, useRef, useState } from "preact/hooks";
import { languageName, printedDiffers } from "@panel/core";
import type { DeviceAiState } from "../ai/availability";
import type { SavedPanel } from "../store/panels";
import { DeviceNote } from "./DeviceHelp";
import { Icon } from "./icons";
import { t } from "./strings";
import { useObjectUrl } from "./useObjectUrl";

/** A close crop of the panel's own buttons: centre on them and zoom in (display only). */
export function cropStyle(panel: SavedPanel): Record<string, string> {
  const boxes = panel.map.controls.map((c) => c.box);
  if (!boxes.length) return {};
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const at = `${(((x0 + x1) / 2) * 100).toFixed(1)}% ${(((y0 + y1) / 2) * 100).toFixed(1)}%`;
  const zoom = Math.max(1, Math.min(2.2, 0.85 / Math.max(x1 - x0, 0.05)));
  return { objectPosition: at, transformOrigin: at, transform: `scale(${zoom.toFixed(2)})` };
}

/** "Chinese → English" when the appliance's buttons are printed in another language, else null. */
export function languageTag(panel: SavedPanel): string | null {
  const c = panel.map.controls.find((x) => printedDiffers(x) && x.language);
  return c ? t("home.language", { language: languageName(c.language) }) : null;
}

function PanelCard({
  panel,
  onOpen,
  onAskAgain,
}: {
  panel: SavedPanel;
  onOpen: () => void;
  onAskAgain: (goal: string) => void;
}) {
  const url = useObjectUrl(panel.photo);
  const status =
    panel.recipes === "writing"
      ? t("card.writing")
      : panel.recipes === "failed"
        ? t("card.failed")
        : t("home.buttons", { n: panel.map.controls.length });
  const last = panel.lastGoal;
  return (
    <li class="card" data-panel-id={panel.id}>
      <div class="card__crop" aria-hidden="true">
        {url ? <img class="card__photo" src={url} alt="" style={cropStyle(panel)} /> : null}
      </div>
      <div class="card__body">
        <div class="card__text">
          {/* The whole card opens the panel (this button stretches over it). */}
          <h3 class="card__name">
            <button type="button" class="card__open" onClick={onOpen}>
              {panel.name}
            </button>
          </h3>
          {panel.sample ? <p class="card__sample">{t("card.sample")}</p> : null}
          {panel.note ? <p class="card__note">{panel.note}</p> : null}
          <div class="card__foot">
            <p class="card__status" aria-live="polite">
              {last && panel.recipes === "ready" ? t("home.last", { goal: last }) : status}
            </p>
            {last ? (
              <button
                type="button"
                class="button button--link card__again"
                aria-label={t("home.againLabel", { goal: last })}
                onClick={() => onAskAgain(last)}
              >
                {t("home.again")}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

/** "Try a sample": adds the demo appliances; says calmly when they can't load. */
function TrySamples({ onTry }: { onTry: () => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "adding" | "failed">("idle");
  return (
    <div class="samples">
      <button
        type="button"
        class="button button--secondary button--big"
        disabled={state === "adding"}
        onClick={() => {
          setState("adding");
          void onTry().then((ok) => setState(ok ? "idle" : "failed"));
        }}
      >
        {state === "adding" ? t("empty.adding") : t("empty.sample")}
      </button>
      <p class="muted" aria-live="polite">
        {state === "failed" ? t("empty.failed") : t("empty.samplesNote")}
      </p>
    </div>
  );
}

/** The ⓘ on Home: the one place that says how it works (Gemini reads once; Nano answers). */
export function HowItWorks() {
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) heading.current?.focus();
    else if (was.current) opener.current?.focus();
    was.current = open;
  }, [open]);
  return (
    <>
      <button
        ref={opener}
        type="button"
        class="icon-button how__open"
        aria-label={t("how.open")}
        aria-expanded={open}
        aria-controls="how-it-works"
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" />
      </button>
      {open ? (
        <section id="how-it-works" class="sheet how" aria-labelledby="how-h">
          <h3 id="how-h" tabIndex={-1} ref={heading}>
            {t("how.title")}
          </h3>
          {(["snap", "ask", "never"] as const).map((k) => (
            <p key={k}>
              <strong>{t(`how.${k}.lead`)}</strong> {t(`how.${k}`)}
            </p>
          ))}
          <button
            type="button"
            class="button button--secondary button--small"
            onClick={() => setOpen(false)}
          >
            {t("how.close")}
          </button>
        </section>
      ) : null}
    </>
  );
}

export function Home({
  panels,
  onTeach,
  onOpen,
  onAskAgain,
  device,
  onTrySamples,
}: {
  panels: readonly SavedPanel[];
  /** One tap: add the sample panels (while none is saved). Resolves false if they couldn't load. */
  onTrySamples?: () => Promise<boolean>;
  /** On-device AI state: with none, a calm note says answers come from the cloud. */
  device?: DeviceAiState;
  onTeach: () => void;
  onOpen: (p: SavedPanel) => void;
  /** One tap: open the panel and ask its last goal again. */
  onAskAgain?: (p: SavedPanel, goal: string) => void;
}) {
  const scan = (
    <button type="button" class="button button--primary button--big home__scan" onClick={onTeach}>
      <Icon name="camera" />
      {t("home.add")}
    </button>
  );
  const title = (
    <div class="home__title">
      <h2 id="your-panels">{t("home.title")}</h2>
      <HowItWorks />
    </div>
  );
  return (
    <section class="home" aria-labelledby="your-panels">
      {device ? <DeviceNote state={device} /> : null}
      {panels.length === 0 ? (
        <div class="empty">
          <div class="empty__finder" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <span class="empty__keys">
              <b />
              <b />
              <b />
              <b />
              <b class="lit" />
              <b />
            </span>
          </div>
          {title}
          <p class="empty__lead">{t("empty.lead")}</p>
          {scan}
          {onTrySamples ? <TrySamples onTry={onTrySamples} /> : null}
        </div>
      ) : (
        <>
          <div class="home__head">
            {title}
            {scan}
          </div>
          <ul class="cards">
            {panels.map((p) => (
              <PanelCard
                key={p.id}
                panel={p}
                onOpen={() => onOpen(p)}
                onAskAgain={(goal) => (onAskAgain ? onAskAgain(p, goal) : onOpen(p))}
              />
            ))}
          </ul>
          {/* Your own appliances first; the samples stay one tap away until any is saved. */}
          {onTrySamples && !panels.some((p) => p.sample) ? (
            <TrySamples onTry={onTrySamples} />
          ) : null}
        </>
      )}
    </section>
  );
}
