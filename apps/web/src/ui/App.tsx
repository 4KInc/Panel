import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { needsSemantics, type Lang, type PanelMap } from "@panel/core";
import type { DeviceAi, DeviceAiState } from "../ai/availability";
import { newPanelId, type PanelStore, type SavedPanel } from "../store/panels";
import { learnRecipes, learnSemantics } from "../teach/learn";
import { Ask, type AskDeps } from "./Ask";
import { Home } from "./Home";
import { markOnce } from "./marks";
import {
  loadLastLang,
  loadTextSize,
  saveAnswerLang,
  saveTextSize,
  TEXT_SIZES,
  type TextSize,
} from "./settings";
import { prepareLanguage } from "../ask/translate";
import { Mark } from "./icons";
import { StatusChip } from "./StatusChip";
import { t } from "./strings";
import { Teach, type TeachDeps, type TeachResult } from "./Teach";

export interface AppDeps {
  readonly deviceAi: DeviceAi;
  readonly store: PanelStore;
  readonly teach: TeachDeps;
  readonly ask: AskDeps;
  readonly now?: () => number;
  /** "Try a sample panel": the demo panels from Hosting. */
  readonly samples?: () => Promise<SavedPanel[]>;
  /**
   * First visit: add the samples on their own, once, like the judge APK (Try a sample stays for
   * anyone who deletes them). Remembers that it ran, so deleted samples don't come back.
   */
  readonly firstVisit?: { readonly seen: () => boolean; readonly markSeen: () => void };
  /** Dev server with ?reset-demo only: offer "Reset demo state" (clears "Last time", keeps appliances). */
  readonly resetDemo?: boolean;
  /** For tests: start downloading a language's translator (default: Chrome's Translator API). */
  readonly prepareLanguage?: (lang: Lang) => void;
}

const SIZE_NAMES: Record<TextSize, string> = {
  standard: t("size.standard"),
  large: t("size.large"),
  largest: t("size.largest"),
};

type Screen = "home" | "teach" | "ask" | "again";
type Entry = { panelScreen?: Screen; panelDepth?: number } | null;

export function App({ deps }: { deps: AppDeps }) {
  const [state, setState] = useState<DeviceAiState>(deps.deviceAi.current);
  const [screen, setScreen] = useState<Screen>("home");
  const [open, setOpen] = useState<SavedPanel | null>(null);
  // "Ask again" on Home: the goal to ask as soon as the panel opens.
  const [again, setAgain] = useState<string | null>(null);
  const [panels, setPanels] = useState<SavedPanel[]>([]);
  const [listed, setListed] = useState(false);
  const [size, setSize] = useState<TextSize>(() => loadTextSize());
  const [resetDone, setResetDone] = useState(false);
  const now = deps.now ?? Date.now;

  // Browser Back: each screen above Home is one history entry, so Back returns one screen, like
  // the app's own back links. Home comes back where it was, with the appliance's card in view.
  const homeY = useRef(0);
  const cameFrom = useRef<string | null>(null);
  const skipPop = useRef(0);
  const depth = () => (history.state as Entry)?.panelDepth ?? 0;
  const enter = (next: Screen, id?: string) => {
    if (screen === "home") {
      homeY.current = window.scrollY;
      cameFrom.current = id ?? null;
    }
    history.pushState({ panelScreen: next, panelDepth: depth() + 1 }, "");
    setScreen(next);
  };
  /** Back `steps` screens (or all the way to Home), keeping browser history in step. */
  const back = (to: Screen, steps = 1) => {
    const n = Math.min(steps, depth());
    if (n > 0) {
      skipPop.current += 1;
      history.go(-n);
    }
    setScreen(to);
  };
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (skipPop.current > 0) {
        skipPop.current -= 1;
        return;
      }
      const s = (e.state as Entry)?.panelScreen ?? "home";
      if (s === "home") setAgain(null);
      setScreen(s);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const id = cameFrom.current;
    if (screen !== "home" || !id) return;
    const show = () => {
      try {
        window.scrollTo(0, homeY.current);
      } catch {
        // No scrolling here (tests): the card still gets focus.
      }
      const card = document.querySelector<HTMLElement>(`[data-panel-id="${id}"]`);
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) card.scrollIntoView?.({ block: "center" });
      card.querySelector<HTMLElement>(".card__open")?.focus({ preventScroll: true });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(show);
    else show();
  }, [screen]);

  useEffect(() => {
    const off = deps.deviceAi.subscribe(setState);
    void deps.deviceAi.refresh();
    return off;
  }, [deps.deviceAi]);
  useEffect(() => {
    document.documentElement.dataset["textSize"] = size;
    saveTextSize(size);
  }, [size]);
  const refresh = useCallback(async () => {
    setPanels(await deps.store.list());
    setListed(true);
  }, [deps.store]);
  useEffect(() => void refresh(), [refresh]);
  const seeding = useRef(false);
  useEffect(() => {
    const first = deps.firstVisit;
    if (!listed || !first || !deps.samples || seeding.current || first.seen()) return;
    seeding.current = true;
    if (panels.length) return first.markSeen(); // already has appliances: nothing to add
    void deps
      .samples()
      .then(async (list) => {
        if ((await deps.store.list()).length) return; // added one meanwhile
        for (const p of list) await deps.store.put(p);
        await refresh();
      })
      // Marked only once they're in, so a failed load tries again next visit (the button is there).
      .then(() => first.markSeen())
      .catch(() => undefined);
  }, [listed, panels.length, deps, refresh]);
  // Warm the on-device model in the background once there is a saved panel to ask about: on
  // load, and right after Teach saves the first one. Only when the model is already available.
  const hasPanels = panels.length > 0;
  useEffect(() => {
    if (state.kind === "ready" && hasPanels) void deps.deviceAi.warmUp();
    // Timing mark for "Ready on this device": the saved panels are listed and, if there are any,
    // the model is loaded (warm-up done), not just reported available.
    if (state.kind === "ready" && listed && (!hasPanels || deps.deviceAi.warmUpMs !== null))
      markOnce("panel:ready");
  }, [state.kind, hasPanels, listed, deps.deviceAi]);

  /**
   * Save straight away (usable for Ask at once), then write recipes in the background. A re-Teach
   * replaces the same panel (same id), keeping when it was first taught.
   */
  async function saved(r: TeachResult, existing?: SavedPanel) {
    const t = now();
    const note = r.note || existing?.note;
    const panel: SavedPanel = {
      id: existing?.id ?? newPanelId(),
      name: r.name,
      map: r.map,
      photo: r.photo,
      tasks: r.tasks,
      recipes: "writing",
      createdAt: existing?.createdAt ?? t,
      updatedAt: t,
      corrections: r.corrections,
      ...(note ? { note } : {}),
    };
    await deps.store.put(panel);
    if (!existing) {
      // A new Scan starts in the language last chosen; its download starts now (the tap allows it),
      // so the chips are in that language as soon as the appliance has them.
      const lang = loadLastLang();
      if (lang !== "en") {
        saveAnswerLang(panel.id, lang);
        (deps.prepareLanguage ?? prepareLanguage)(lang);
      }
    }
    back("home", depth());
    await refresh();
    await writeRecipes(panel);
  }

  /**
   * Recipes in the background (60 s per attempt, one retry). On failure the panel stays saved
   * without them (Ask composes from the buttons, slower) and it is tried again on the next open.
   */
  async function writeRecipes(panel: SavedPanel) {
    // Each recipe part is saved as it lands (Ask uses it at once); one slow part doesn't wait.
    let saving = Promise.resolve();
    const onPart = (map: PanelMap) => {
      saving = saving.then(async () => {
        const latest = await deps.store.get(panel.id);
        if (latest) await deps.store.put({ ...latest, map, updatedAt: now() });
        await refresh();
      });
    };
    try {
      const map = await learnRecipes(deps.teach.services, panel.map, panel.tasks, { onPart });
      await saving;
      // Keep anything the person changed meanwhile (a rename); take the map with recipes.
      const latest = (await deps.store.get(panel.id)) ?? panel;
      await deps.store.put({ ...latest, map, recipes: "ready", updatedAt: now() });
    } catch {
      await saving;
      const latest = await deps.store.get(panel.id);
      if (latest) await deps.store.put({ ...latest, recipes: "failed", updatedAt: now() });
    }
    await refresh();
  }

  // Next time the app opens: finish setup for panels saved without recipes (failed, or the app
  // closed while they were being written). Once per open, one panel at a time.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    void (async () => {
      const all = await deps.store.list();
      const unfinished = all.filter((p) => p.recipes !== "ready");
      for (const p of unfinished) {
        if (!(await deps.store.get(p.id))) continue; // deleted meanwhile
        await deps.store.put({ ...p, recipes: "writing" });
        await refresh();
        await writeRecipes(p);
      }
      // Semantics are never learned on app start: a Scan learns them once, and an old map
      // without them learns them the first time it is opened (below).
      await refresh();
    })();
  }, []);

  /** Learn this map's words (text only, never the photo) and save them on this device. */
  async function learnWords(id: string, force: boolean): Promise<boolean> {
    const p = await deps.store.get(id);
    if (!p) return false;
    const map = await learnSemantics(deps.teach.services, p.map, { force });
    const latest = await deps.store.get(id);
    if (!latest || map === p.map) return false;
    const next = { ...latest, map, updatedAt: now() };
    await deps.store.put(next);
    setOpen((o) => (o && o.id === id ? next : o));
    await refresh();
    return true;
  }
  // An old map saved without semantics: learned once, the first time it is opened, then kept.
  // Samples ship with theirs and are never re-learned.
  const firstOpen = useRef(new Set<string>());
  useEffect(() => {
    if (screen !== "ask" || !open || open.sample || open.recipes !== "ready") return;
    if (!needsSemantics(open.map) || firstOpen.current.has(open.id)) return;
    firstOpen.current.add(open.id);
    learnWords(open.id, false).catch(() =>
      console.warn("[Panel] semantics not written; the map keeps its meanings for now"),
    );
  }, [screen, open]);

  return (
    <main class="page">
      <header class="header">
        <div class="header__row">
          <div>
            <h1 class="brand">
              {/* The mark and name go back to Your appliances from any screen, like a site logo. */}
              <a
                class="brand__home"
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  if (screen === "home") return;
                  setAgain(null);
                  back("home", depth());
                }}
              >
                <Mark />
                <span class="wordmark">{t("app.name")}</span>
              </a>
            </h1>
            <p class="tagline">{t("app.tagline")}</p>
          </div>
          <label class="size">
            {t("size.label")}
            <select value={size} onChange={(e) => setSize(e.currentTarget.value as TextSize)}>
              {TEXT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {SIZE_NAMES[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <StatusChip state={state} onGetDeviceAi={() => void deps.deviceAi.download()} />
      </header>
      {screen === "ask" && open ? (
        <Ask
          key={`ask-${open.id}-${again ?? ""}`}
          panel={panels.find((p) => p.id === open.id) ?? open}
          deps={deps.ask}
          {...(again ? { initialGoal: again } : {})}
          onAsked={async (goal) => {
            // Remembered on this device only, for "Ask again" on Home.
            const latest = await deps.store.get(open.id);
            if (latest && latest.lastGoal !== goal) {
              await deps.store.put({ ...latest, lastGoal: goal });
              await refresh();
            }
          }}
          onBack={() => {
            setAgain(null);
            back("home");
          }}
          onTeachAgain={() => enter("again")}
          onRelearn={() => learnWords(open.id, true)}
          onMapChange={async (map) => {
            // A button the person pointed at on the photo, saved on this device.
            const latest = await deps.store.get(open.id);
            if (!latest) return;
            const next = { ...latest, map, updatedAt: now() };
            await deps.store.put(next);
            setOpen(next);
            await refresh();
          }}
          onRename={async (name) => {
            const p = panels.find((x) => x.id === open.id) ?? open;
            const next = { ...p, name, updatedAt: now() };
            await deps.store.put(next);
            setOpen(next);
            await refresh();
          }}
          onDelete={async () => {
            await deps.store.delete(open.id);
            setOpen(null);
            cameFrom.current = null;
            back("home", depth());
            await refresh();
          }}
        />
      ) : screen === "again" && open ? (
        <Teach
          key={`again-${open.id}`}
          deps={deps.teach}
          again={{
            photo: open.photo,
            name: open.name,
            tasks: open.tasks,
            corrections: open.corrections,
          }}
          onDone={(r) => void saved(r, open)}
          onCancel={() => back("ask")}
        />
      ) : screen === "home" ? (
        <Home
          panels={panels}
          device={state}
          {...(deps.samples
            ? {
                onTrySamples: async () => {
                  try {
                    const list = await (deps.samples as () => Promise<SavedPanel[]>)();
                    for (const p of list) await deps.store.put(p);
                    await refresh();
                    return true;
                  } catch {
                    return false;
                  }
                },
              }
            : {})}
          onTeach={() => enter("teach")}
          onOpen={(p) => {
            setAgain(null);
            setOpen(p);
            enter("ask", p.id);
          }}
          onAskAgain={(p, goal) => {
            setAgain(goal);
            setOpen(p);
            enter("ask", p.id);
          }}
        />
      ) : (
        <Teach deps={deps.teach} onDone={(r) => void saved(r)} onCancel={() => back("home")} />
      )}
      {screen === "home" && deps.resetDemo ? (
        <section class="debug-reset">
          <button
            type="button"
            class="button button--secondary"
            onClick={async () => {
              for (const p of await deps.store.list()) {
                if (p.lastGoal === undefined) continue;
                const { lastGoal: _drop, ...rest } = p;
                void _drop;
                await deps.store.put(rest);
              }
              await refresh();
              setResetDone(true);
            }}
          >
            {t("debug.reset")}
          </button>
          <p role="status">{resetDone ? t("debug.reset.done") : ""}</p>
        </section>
      ) : null}
    </main>
  );
}
