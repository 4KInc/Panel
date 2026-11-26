import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Tests run from apps/web.
const gen = join(process.cwd(), "..", "..", "tools/design/gen-tokens.mjs");

describe("design tokens", () => {
  it("the web CSS and the Compose tokens match design/tokens.json", () => {
    // --check exits non-zero (and execFileSync throws) if either generated file is stale.
    expect(() => execFileSync(process.execPath, [gen, "--check"], { stdio: "pipe" })).not.toThrow();
  });
});
