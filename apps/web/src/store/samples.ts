/**
 * "Try a sample panel": the demo panels, served from Hosting (public/samples/, made by
 * tools/judge-panels/bundle.py --web; the same blurred photos as the judge APK). One tap adds them
 * to this device, marked as samples; each can be deleted like any panel.
 */
import { parsePanelExport } from "./exportPanel";
import { newPanelId, type SavedPanel } from "./panels";

export const SAMPLES_BASE = "/samples/";

type Fetch = (url: string) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** The sample panels, top of Home first. Throws if the list or any panel can't be read. */
export async function loadSamples(
  fetchText: Fetch = (u) => fetch(u),
  now: number = Date.now(),
  base: string = SAMPLES_BASE,
): Promise<SavedPanel[]> {
  const list = await fetchText(`${base}index.json`);
  if (!list.ok) throw new Error("No samples");
  const files = (JSON.parse(await list.text()) as { samples?: unknown }).samples;
  if (!Array.isArray(files) || !files.length) throw new Error("No samples");
  const out: SavedPanel[] = [];
  for (const [i, f] of files.entries()) {
    if (typeof f !== "string" || !/^[\w.-]+\.panel\.json$/.test(f)) throw new Error("Bad sample");
    const r = await fetchText(`${base}${f}`);
    if (!r.ok) throw new Error("No sample");
    const e = parsePanelExport(await r.text());
    // Top of Home first: Home lists newest first.
    const at = now - i;
    out.push({ ...e, id: newPanelId(), sample: true, createdAt: at, updatedAt: at });
  }
  return out;
}

const SEEN_KEY = "panel.samplesAdded";

/** Whether this browser has had the samples added on its first visit (localStorage; never throws). */
export const firstVisit = {
  seen(): boolean {
    try {
      return localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return true; // storage blocked: don't add samples on every visit
    }
  },
  markSeen(): void {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage blocked: nothing to remember */
    }
  },
};
