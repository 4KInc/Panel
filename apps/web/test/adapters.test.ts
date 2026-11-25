// Browser adapters: IndexedDB store, photo preparation, and the real Teach services with the
// Firebase model calls mocked (no live calls).
import "fake-indexeddb/auto";
import { deleteApp, getApps } from "firebase/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as Hybrid from "../src/ai/hybrid";
import { createMapModel, createRecipesModel } from "../src/ai/hybrid";
import { _resetFirebaseForTests, bootstrapFirebase } from "../src/firebase/app";
import { idbStore, memoryStore, newPanelId, type SavedPanel } from "../src/store/panels";
import { preparePhoto, toBase64 } from "../src/teach/photo";
import { madeUpMap } from "./fakes";

const remote = vi.hoisted(() => ({ value: true, fetchFails: false }));
vi.mock("firebase/remote-config", () => ({
  getRemoteConfig: () => ({ defaultConfig: {}, settings: {} }),
  fetchAndActivate: () =>
    remote.fetchFails ? Promise.reject(new Error("offline")) : Promise.resolve(true),
  getBoolean: () => remote.value,
}));
const models = vi.hoisted(() => ({ outputs: [] as string[], requests: [] as unknown[] }));
vi.mock("../src/ai/hybrid", async (orig) => {
  const real = await orig<typeof Hybrid>();
  const fake = () => ({
    generateContent: async (req: unknown) => {
      models.requests.push(req);
      const text = models.outputs.shift() ?? "{}";
      return { response: { text: () => text, inferenceSource: "in_cloud" } };
    },
  });
  return { ...real, createMapModel: vi.fn(fake), createRecipesModel: vi.fn(fake), _real: real };
});

afterEach(async () => {
  _resetFirebaseForTests();
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

const panel = (id: string, createdAt: number): SavedPanel => ({
  id,
  name: id,
  map: madeUpMap(),
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "writing",
  createdAt,
  updatedAt: createdAt,
});

describe("panel stores", () => {
  it("IndexedDB keeps panels on the device, newest first", async () => {
    const s = idbStore();
    await s.put(panel("old", 1));
    await s.put(panel("new", 2));
    await s.put({ ...panel("old", 1), recipes: "ready" });
    expect((await s.list()).map((p) => p.id)).toEqual(["new", "old"]);
    expect((await s.get("old"))?.recipes).toBe("ready");
    expect(await s.get("none")).toBeUndefined();
  });

  it("memory store and ids", async () => {
    const s = memoryStore([panel("a", 1)]);
    expect((await s.get("a"))?.id).toBe("a");
    expect(newPanelId()).not.toBe(newPanelId());
  });
});

describe("photo", () => {
  it("base64 of a blob", async () => {
    expect(await toBase64(new Blob([new Uint8Array([104, 105])]))).toBe("aGk=");
  });

  it("scales the longest side to 1536 px with EXIF orientation applied", async () => {
    const close = vi.fn();
    const bitmapOpts: unknown[] = [];
    vi.stubGlobal("createImageBitmap", async (_f: Blob, o: unknown) => {
      bitmapOpts.push(o);
      return { width: 4000, height: 3000, close };
    });
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (cb: (b: Blob) => void, type: string) => cb(new Blob(["jpg"], { type })),
    };
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) =>
      tag === "canvas" ? (canvas as unknown as HTMLCanvasElement) : realCreate(tag),
    );
    const p = await preparePhoto(new Blob(["raw"]));
    expect(bitmapOpts[0]).toEqual({ imageOrientation: "from-image" });
    expect([p.width, p.height]).toEqual([1536, 1152]);
    expect(p.blob.type).toBe("image/jpeg");
    expect(p.base64).toBe("anBn");
    expect(close).toHaveBeenCalled();
  });
});

describe("Teach services", () => {
  it("builds the cloud models with JSON output", () => {
    const { ai } = bootstrapFirebase({}, "localhost");
    return import("../src/ai/hybrid").then((h) => {
      const real = (h as unknown as { _real: typeof h })._real;
      expect(real.createMapModel(ai, {}).model).toContain("gemini");
      expect(real.createRecipesModel(ai, {}, "test-recipes").model).toContain("test-recipes");
    });
  });

  it("kill switch from Remote Config; offline keeps the last value", async () => {
    const { createTeachServices } = await import("../src/teach/services");
    const s = createTeachServices(bootstrapFirebase({}, "localhost"));
    remote.value = false;
    expect(await s.cloudEnabled()).toBe(false);
    remote.fetchFails = true;
    remote.value = true;
    expect(await s.cloudEnabled()).toBe(true);
    expect(s.appCheckReady()).toBe(false); // no debug token in tests
  });

  it("maps a photo and writes recipes through panel-core", async () => {
    const { createTeachServices } = await import("../src/teach/services");
    const s = createTeachServices(bootstrapFirebase({}, "localhost"));
    const raw = {
      appliance: "kettle",
      display: null,
      controls: [{ ...madeUpMap().controls[0], box_2d: [100, 100, 200, 300] }],
    };
    models.outputs.push("```json\n" + JSON.stringify(raw) + "\n```");
    const map = await s.mapPhoto(
      { blob: new Blob(), base64: "QUJD", width: 1, height: 1 },
      { signal: new AbortController().signal, timeoutMs: 1000 },
    );
    expect(map.controls[0]?.box).toEqual({ x: 0.1, y: 0.1, w: 0.2, h: 0.1 });
    expect(JSON.stringify(models.requests[0])).toContain("QUJD");
    models.outputs.push(
      JSON.stringify({
        recipes: [
          {
            id: "go",
            goal: "start",
            params: [],
            options: [],
            steps: [{ action: "press", controlId: "start" }],
          },
        ],
      }),
    );
    const withRecipes = await s.writeRecipes(map, ["boil water"]);
    expect(withRecipes.recipes.map((r) => r.id)).toEqual(["go"]);
    expect(createMapModel).toHaveBeenCalled();
    expect(createRecipesModel).toHaveBeenCalled();
  });
});
