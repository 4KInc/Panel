import type { SavedPanel } from "../store/panels";
import { useObjectUrl } from "./useObjectUrl";

function PanelCard({ panel, onOpen }: { panel: SavedPanel; onOpen: () => void }) {
  const url = useObjectUrl(panel.photo);
  const note =
    panel.recipes === "writing"
      ? "Writing how-tos…"
      : panel.recipes === "failed"
        ? "How-tos will be written next time you're online. You can still ask."
        : `${panel.map.controls.length} buttons`;
  return (
    <li>
      <button type="button" class="card" onClick={onOpen}>
        {url ? <img class="card__photo" src={url} alt="" /> : null}
        <div>
          <h3 class="card__name">{panel.name}</h3>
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
}: {
  panels: readonly SavedPanel[];
  onTeach: () => void;
  onOpen: (p: SavedPanel) => void;
}) {
  return (
    <section aria-labelledby="your-panels">
      <h2 id="your-panels">Your panels</h2>
      {panels.length === 0 ? (
        <p class="empty">Teach Panel your first appliance.</p>
      ) : (
        <ul class="cards">
          {panels.map((p) => (
            <PanelCard key={p.id} panel={p} onOpen={() => onOpen(p)} />
          ))}
        </ul>
      )}
      <button type="button" class="button button--primary button--big" onClick={onTeach}>
        Teach a new appliance
      </button>
    </section>
  );
}
