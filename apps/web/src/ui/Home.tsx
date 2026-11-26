import type { DeviceAiState } from "../ai/availability";
import type { SavedPanel } from "../store/panels";
import { DeviceNote } from "./DeviceHelp";
import { useObjectUrl } from "./useObjectUrl";

function PanelCard({ panel, onOpen }: { panel: SavedPanel; onOpen: () => void }) {
  const url = useObjectUrl(panel.photo);
  const note =
    panel.recipes === "writing"
      ? "Writing how-tos…"
      : panel.recipes === "failed"
        ? "Panel saved. Some answers will be slower until setup finishes."
        : `${panel.map.controls.length} buttons`;
  return (
    <li>
      <button type="button" class="card" onClick={onOpen}>
        {url ? <img class="card__photo" src={url} alt="" /> : null}
        <div>
          <h3 class="card__name">{panel.name}</h3>
          {panel.note ? <p class="card__note">{panel.note}</p> : null}
          <p class="card__note" aria-live="polite">
            {note}
          </p>
        </div>
      </button>
    </li>
  );
}

export function Home({
  panels,
  onTeach,
  onOpen,
  device,
}: {
  panels: readonly SavedPanel[];
  /** On-device AI state: with none, a calm note says answers come from the cloud. */
  device?: DeviceAiState;
  onTeach: () => void;
  onOpen: (p: SavedPanel) => void;
}) {
  return (
    <section aria-labelledby="your-panels">
      {device ? <DeviceNote state={device} /> : null}
      <h2 id="your-panels">Your panels</h2>
      {panels.length === 0 ? (
        <p class="empty">Scan your first appliance.</p>
      ) : (
        <ul class="cards">
          {panels.map((p) => (
            <PanelCard key={p.id} panel={p} onOpen={() => onOpen(p)} />
          ))}
        </ul>
      )}
      <button type="button" class="button button--primary button--big" onClick={onTeach}>
        Scan a new appliance
      </button>
    </section>
  );
}
