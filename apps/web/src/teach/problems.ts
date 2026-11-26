import { t } from "../ui/strings";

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
  paused: { title: t("teach.offline"), body: t("teach.paused.body") },
  appcheck: { title: t("teach.appcheck.title"), body: t("teach.appcheck.body") },
  offline: { title: t("teach.noInternet.title"), body: t("teach.noInternet.body") },
  timeout: { title: t("teach.another"), body: t("teach.slow") },
  // The photo was too hard to read.
  unclear: { title: t("teach.another"), body: t("teach.blurry") },
  other: { title: t("teach.wrong.title"), body: t("teach.wrong.body") },
};

export const PHOTO_TIPS = [
  t("teach.tip.straight"),
  t("teach.tip.fill"),
  t("teach.tip.light"),
  t("teach.tip.still"),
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
