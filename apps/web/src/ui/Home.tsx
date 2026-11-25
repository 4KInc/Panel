import type { SavedPanel } from "../store/panels";
import { useObjectUrl } from "./useObjectUrl";

function PanelCard({ panel }: { panel: SavedPanel }) {
  const url = useObjectUrl(panel.photo);
  const note =
    panel.recipes === "writing"
      ? "Writing how-tos…"
      : panel.recipes === "failed"
        ? "How-tos will be written next time you're online. You can still ask."
        : `${panel.map.controls.length} buttons`;
  return (
    <li class="card">
      {url ? <img class="card__photo" src={url} alt="" /> : null}
      <div>
        <h3 class="card__name">{panel.name}</h3>
        <p class="card__note" aria-live="polite">
          {note}
        </p>
      </div>
    </li>
  );
}

export function Home({ panels, onTeach }: { panels: readonly SavedPanel[]; onTeach: () => void }) {
  return (
    <section aria-labelledby="your-panels">
      <h2 id="your-panels">Your panels</h2>
      {panels.length === 0 ? (
        <p class="empty">Teach Panel your first appliance.</p>
      ) : (
        <ul class="cards">
          {panels.map((p) => (
            <PanelCard key={p.id} panel={p} />
          ))}
        </ul>
      )}
      <button type="button" class="button button--primary button--big" onClick={onTeach}>
        Teach a new appliance
      </button>
    </section>
  );
}
