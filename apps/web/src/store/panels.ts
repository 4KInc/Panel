/** Saved panels live on this device only (IndexedDB). No sync, no sign-in. */
import type { PanelMap, SavedCorrections } from "@panel/core";

export type RecipesStatus = "writing" | "ready" | "failed";

export interface SavedPanel {
  readonly id: string;
  readonly name: string;
  readonly map: PanelMap;
  readonly photo: Blob;
  readonly tasks: readonly string[];
  readonly recipes: RecipesStatus;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** The owner's confirm-step corrections, keyed by printed label: re-applied on a re-Teach. */
  readonly corrections?: SavedCorrections;
  /** Shown under the name ("Simulated foreign-language panel (labels added digitally)"). */
  readonly note?: string;
  /** The last goal asked on this device, for "Ask again" on Home. Never leaves the device. */
  readonly lastGoal?: string;
  /** Added with "Try a sample panel" (shown as a sample; deletable like any panel). */
  readonly sample?: boolean;
}

export interface PanelStore {
  list(): Promise<SavedPanel[]>;
  get(id: string): Promise<SavedPanel | undefined>;
  put(panel: SavedPanel): Promise<void>;
  /** Removes the panel (its photo, map and how-tos) from this device. */
  delete(id: string): Promise<void>;
}

export function newPanelId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? `p${Date.now()}${Math.random().toString(36).slice(2)}`
  );
}

const newestFirst = (a: SavedPanel, b: SavedPanel) => b.createdAt - a.createdAt;

export function memoryStore(initial: SavedPanel[] = []): PanelStore {
  const rows = new Map(initial.map((p) => [p.id, p]));
  return {
    async list() {
      return [...rows.values()].sort(newestFirst);
    },
    async get(id) {
      return rows.get(id);
    },
    async put(p) {
      rows.set(p.id, p);
    },
    async delete(id) {
      rows.delete(id);
    },
  };
}

const DB = "panel";
const STORE = "panels";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => reject(tx.error);
      }),
  );
}

export function idbStore(): PanelStore {
  return {
    async list() {
      return ((await run("readonly", (s) => s.getAll())) as SavedPanel[]).sort(newestFirst);
    },
    async get(id) {
      return (await run("readonly", (s) => s.get(id))) as SavedPanel | undefined;
    },
    async put(p) {
      await run("readwrite", (s) => s.put(p));
    },
    async delete(id) {
      await run("readwrite", (s) => s.delete(id));
    },
  };
}
