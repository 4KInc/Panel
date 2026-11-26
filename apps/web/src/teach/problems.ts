/** Calm Teach failures (ARCHITECTURE.md → "Cloud failures degrade calmly"). Never raw errors. */
export type ProblemKind = "paused" | "appcheck" | "offline" | "timeout" | "unclear" | "other";

export class TeachProblem extends Error {
  constructor(
    readonly kind: ProblemKind,
    cause?: unknown,
  ) {
    super(kind, cause === undefined ? undefined : { cause });
    this.name = "TeachProblem";
  }
}

export const PROBLEM_COPY: Readonly<Record<ProblemKind, { title: string; body: string }>> = {
  paused: {
    title: "Scanning new appliances is paused right now",
    body: "Your saved panels still work. Please try again later.",
  },
  appcheck: {
    title: "Panel couldn't connect safely just now",
    body: "Scanning a new appliance needs a safe connection. Your saved panels still work. Your photo is kept, so you can try again.",
  },
  offline: {
    title: "You seem to be offline",
    body: "Scanning a new appliance needs the internet. Your photo is kept, so you can try again when you're back online. Your saved panels still work.",
  },
  timeout: {
    title: "Let's try another photo",
    body: "That took too long. A clearer photo usually helps.",
  },
  unclear: {
    title: "Let's try another photo",
    body: "I couldn't find the buttons in this photo.",
  },
  other: {
    title: "Something went wrong while scanning this appliance",
    body: "Your photo is kept, so you can try again. Your saved panels still work.",
  },
};

export const PHOTO_TIPS = [
  "Stand straight in front of the buttons.",
  "Fill the photo with the panel.",
  "Turn on a light and avoid glare.",
  "Hold the phone still.",
] as const;

const msg = (e: unknown) =>
  `${(e as { code?: string }).code ?? ""} ${e instanceof Error ? e.message : String(e)}`;

/** Sort an error from the map call into a calm kind. */
export function classifyProblem(
  e: unknown,
  online = globalThis.navigator?.onLine ?? true,
): ProblemKind {
  if (e instanceof TeachProblem) return e.kind;
  const m = msg(e);
  if (/app.?check|appcheck|\b401\b|\b403\b|unauthenticated|permission/i.test(m)) return "appcheck";
  if (!online || /fetch-error|failed to fetch|network|offline/i.test(m)) return "offline";
  if (/timeout|timed out|deadline|abort|\b503\b|\b504\b/i.test(m)) return "timeout";
  return "other";
}
