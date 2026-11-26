import { useState } from "preact/hooks";
import { languageName, printedDiffers } from "@panel/core";
import type { DeviceAiState } from "../ai/availability";
import type { SavedPanel } from "../store/panels";
import { DeviceNote } from "./DeviceHelp";
import { Icon } from "./icons";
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

/** "Chinese → English" when the panel's buttons are printed in another language, else null. */
export function languageTag(panel: SavedPanel): string | null {
  const c = panel.map.controls.find((x) => printedDiffers(x) && x.language);
  return c ? `${languageName(c.language)} → English` : null;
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
      ? "Writing how-tos…"
      : panel.recipes === "failed"
        ? "Panel saved. Some answers will be slower until setup finishes."
        : `${panel.map.controls.length} buttons`;
  const last = panel.lastGoal;
  return (
    <li class="card">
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
          {panel.sample ? <p class="card__sample">Sample</p> : null}
          {panel.note ? <p class="card__note">{panel.note}</p> : null}
          <div class="card__foot">
            <p class="card__status" aria-live="polite">
              {last && panel.recipes === "ready" ? `Last: “${last}”` : status}
            </p>
            {last ? (
              <button
                type="button"
                class="button button--link card__again"
                aria-label={`Ask again: ${last}`}
                onClick={() => onAskAgain(last)}
              >
                Ask again
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

/** "Try a sample panel": adds the demo panels; says calmly when they can't load. */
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
        {state === "adding" ? "Adding sample panels…" : "Try a sample panel"}
      </button>
      <p class="muted" aria-live="polite">
        {state === "failed"
          ? "The sample panels couldn't load. Scan your own appliance instead."
          : "Real panels: a Dutch dryer and dishwasher, a microwave, a fridge and a dishwasher, plus a simulated Chinese-label microwave. Delete them any time."}
      </p>
    </div>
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
  /** One tap: add the sample panels (empty Home only). Resolves false if they couldn't load. */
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
      Scan a new appliance
    </button>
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
          <h2 id="your-panels">Your panels</h2>
          <p class="empty__lead">Scan your first appliance.</p>
          <p class="muted">
            Take one photo of its buttons. Panel reads them once online, then answers your questions
            on this device.
          </p>
          {scan}
          {onTrySamples ? <TrySamples onTry={onTrySamples} /> : null}
        </div>
      ) : (
        <>
          {/* The hybrid story, once: read once online → answers on this device. */}
          <p class="hybrid-line">
            <span>
              <Icon name="cloud" />
              Read once online
            </span>
            <span>
              <Icon name="device" />
              Answers on this device
            </span>
          </p>
          <div class="home__head">
            <h2 id="your-panels">Your panels</h2>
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
        </>
      )}
    </section>
  );
}
