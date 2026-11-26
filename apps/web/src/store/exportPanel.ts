/**
 * 6c: "Export panel" writes one saved panel to a JSON file with its photo embedded, so the Android
 * app can import it (no Teach needed). Format `panel.export` v1 (docs/ANDROID.md):
 * { format, version, name, map, tasks, recipes, corrections?, createdAt, updatedAt,
 *   photo: { type, base64 } }. Local file only; nothing is uploaded.
 */
import type { SavedPanel } from "./panels";

export const EXPORT_FORMAT = "panel.export";
export const EXPORT_VERSION = 1;

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function exportPanel(p: SavedPanel): Promise<Blob> {
  const body = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    name: p.name,
    map: p.map,
    tasks: p.tasks,
    recipes: p.recipes,
    ...(p.corrections ? { corrections: p.corrections } : {}),
    ...(p.note ? { note: p.note } : {}),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    photo: { type: p.photo.type || "image/jpeg", base64: await toBase64(p.photo) },
  };
  return new Blob([JSON.stringify(body)], { type: "application/json" });
}

/** "Kitchen microwave" → "kitchen-microwave.panel.json". */
export function exportFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "panel"}.panel.json`;
}

/** Read an export back (round-trip check; the Android importer follows the same rules). */
export function parsePanelExport(text: string): Omit<SavedPanel, "id" | "photo"> & { photo: Blob } {
  const o = JSON.parse(text) as Record<string, unknown>;
  if (o["format"] !== EXPORT_FORMAT || o["version"] !== EXPORT_VERSION)
    throw new Error("Not a Panel export file");
  const photo = o["photo"] as { type: string; base64: string };
  const bin = atob(photo.base64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const rest: Record<string, unknown> = { ...o };
  delete rest["format"];
  delete rest["version"];
  delete rest["photo"];
  return {
    ...(rest as Omit<SavedPanel, "id" | "photo">),
    photo: new Blob([bytes], { type: photo.type }),
  };
}

/** Save a blob as a file through a temporary link (no browser dialogs beyond the download). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
