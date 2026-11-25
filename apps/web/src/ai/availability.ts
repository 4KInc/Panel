/**
 * On-device model status for the always-visible chip. Wraps Chrome's built-in Prompt API
 * (`LanguageModel.availability()` / `LanguageModel.create({ monitor })`) directly.
 * No Firebase code here — all Firebase AI Logic calls live in hybrid.ts.
 *
 * Chrome only starts the model download from a user gesture, so `download()` must be called from a
 * click handler (the "Get on-device AI" button).
 */
import { DEVICE_LANGUAGE_OPTIONS } from "./deviceOptions";

export type DeviceAiState =
  | { readonly kind: "checking" }
  | { readonly kind: "unsupported" }
  | { readonly kind: "downloadable" }
  | { readonly kind: "downloading"; readonly progress: number | null }
  | { readonly kind: "ready" }
  | { readonly kind: "error" };

/** The subset of Chrome's LanguageModel API this module uses. */
export interface LanguageModelLike {
  availability(options?: object): Promise<string>;
  create(options?: object): Promise<{ destroy(): void }>;
}

type Listener = (state: DeviceAiState) => void;

export function getLanguageModel(): LanguageModelLike | undefined {
  const lm = (globalThis as { LanguageModel?: unknown }).LanguageModel;
  if (lm && typeof (lm as LanguageModelLike).availability === "function") {
    return lm as LanguageModelLike;
  }
  return undefined;
}

/** Map Chrome's availability strings to our states. */
export function toState(availability: string): DeviceAiState {
  switch (availability) {
    case "available":
      return { kind: "ready" };
    case "downloadable":
      return { kind: "downloadable" };
    case "downloading":
      return { kind: "downloading", progress: null };
    default:
      // "unavailable" and anything unknown.
      return { kind: "unsupported" };
  }
}

export interface DeviceAiOptions {
  readonly languageModel?: LanguageModelLike | undefined;
  /** While Chrome reports "downloading" (e.g. started in another tab), poll this often. */
  readonly pollMs?: number;
}

export class DeviceAi {
  private state: DeviceAiState = { kind: "checking" };
  private readonly listeners = new Set<Listener>();
  private readonly lm: LanguageModelLike | undefined;
  private readonly pollMs: number;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private downloadInFlight = false;

  constructor(options: DeviceAiOptions = {}) {
    this.lm = "languageModel" in options ? options.languageModel : getLanguageModel();
    this.pollMs = options.pollMs ?? 2000;
  }

  get current(): DeviceAiState {
    return this.state;
  }

  get isReady(): boolean {
    return this.state.kind === "ready";
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private set(next: DeviceAiState): void {
    this.state = next;
    for (const l of this.listeners) l(next);
  }

  /** Ask Chrome for the current status. Safe to call any time. */
  async refresh(): Promise<DeviceAiState> {
    if (!this.lm) {
      this.set({ kind: "unsupported" });
      return this.state;
    }
    if (this.downloadInFlight) return this.state;
    try {
      const next = toState(await this.lm.availability(DEVICE_LANGUAGE_OPTIONS));
      this.set(next);
      this.schedulePoll();
    } catch {
      this.set({ kind: "unsupported" });
    }
    return this.state;
  }

  private schedulePoll(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
    if (this.state.kind === "downloading" && !this.downloadInFlight) {
      this.pollTimer = setTimeout(() => void this.refresh(), this.pollMs);
    }
  }

  /**
   * Start the model download. Must be called from a user gesture (click / key press).
   * Progress comes from Chrome's `downloadprogress` events (`loaded` is 0–1).
   */
  async download(): Promise<DeviceAiState> {
    if (!this.lm || this.downloadInFlight) return this.state;
    if (this.state.kind === "ready" || this.state.kind === "unsupported") return this.state;
    this.downloadInFlight = true;
    this.set({ kind: "downloading", progress: 0 });
    try {
      const session = await this.lm.create({
        ...DEVICE_LANGUAGE_OPTIONS,
        monitor: (m: EventTarget) => {
          m.addEventListener("downloadprogress", (e) => {
            const loaded = (e as Event & { loaded?: number }).loaded;
            if (typeof loaded === "number") {
              this.set({ kind: "downloading", progress: Math.max(0, Math.min(1, loaded)) });
            }
          });
        },
      });
      session.destroy();
      this.downloadInFlight = false;
      return await this.refresh();
    } catch {
      this.downloadInFlight = false;
      this.set({ kind: "error" });
      return this.state;
    }
  }

  dispose(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.listeners.clear();
  }
}
