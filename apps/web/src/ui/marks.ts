/**
 * Timing marks for the demo notes (cold start): read with performance.getEntriesByName(...).
 * Local only: nothing is sent anywhere, nothing is logged.
 */
export function markOnce(name: "panel:ready" | "panel:first-answer"): void {
  const p = globalThis.performance;
  if (!p?.mark || p.getEntriesByName?.(name).length) return;
  p.mark(name);
}
