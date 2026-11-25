/**
 * Panel uses no analytics or telemetry. This test fails if:
 *  - the ESLint rule that bans analytics/telemetry imports stops firing, or
 *  - any source file imports an analytics/telemetry SDK (even with lint skipped), or
 *  - any workspace package.json depends on one.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const BANNED = [
  /^firebase\/analytics/,
  /^@firebase\/analytics/,
  /^firebase\/performance/,
  /^@firebase\/performance/,
  /analytics/i,
  /telemetry/i,
  /^@sentry\//,
  /^@datadog\//,
  /^@amplitude\//,
  /^@segment\//,
  /^posthog/,
  /^mixpanel/,
  /^react-ga/,
  /^logrocket/,
  /^@fullstory\//,
  /^@bugsnag\//,
  /hotjar/,
  /^@newrelic\//,
  /^@vercel\/speed-insights/,
];

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "coverage" || name.startsWith(".")) {
      continue;
    }
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

/** Every workspace package under packages/ (panel-core and any later ones). */
const PACKAGES = existsSync(join(ROOT, "packages"))
  ? readdirSync(join(ROOT, "packages")).filter((n) =>
      existsSync(join(ROOT, "packages", n, "package.json")),
    )
  : [];

const IMPORT_RE =
  /(?:import|export)[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

describe("no analytics or telemetry", () => {
  it("ESLint blocks analytics/telemetry imports", async () => {
    const eslint = new ESLint({ cwd: ROOT });
    for (const spec of [
      "firebase/analytics",
      "@firebase/analytics",
      "@sentry/browser",
      "posthog-js",
    ]) {
      const [res] = await eslint.lintText(`import "${spec}";\n`, {
        filePath: join(ROOT, "apps/web/src/probe.ts"),
      });
      const rules = res?.messages.map((m) => m.ruleId);
      expect(rules, spec).toContain("no-restricted-imports");
    }
  });

  it("no source file imports one", () => {
    const sources = [
      ...files(join(ROOT, "apps/web/src")),
      ...PACKAGES.flatMap((n) => files(join(ROOT, "packages", n, "src"))),
    ];
    expect(sources.length).toBeGreaterThan(5);
    for (const f of sources) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2] ?? m[3] ?? "";
        for (const re of BANNED) expect(re.test(spec), `${f} imports ${spec}`).toBe(false);
      }
    }
  });

  it("no workspace package depends on one", () => {
    for (const pkgPath of [
      "package.json",
      "apps/web/package.json",
      ...PACKAGES.map((n) => `packages/${n}/package.json`),
    ]) {
      const pkg = JSON.parse(readFileSync(join(ROOT, pkgPath), "utf8")) as Record<string, unknown>;
      const deps = Object.keys({
        ...(pkg["dependencies"] as object),
        ...(pkg["devDependencies"] as object),
      });
      for (const d of deps) {
        for (const re of BANNED) expect(re.test(d), `${pkgPath} depends on ${d}`).toBe(false);
      }
    }
  });

  it("the Firebase config has no measurementId", () => {
    const config = readFileSync(join(ROOT, "apps/web/src/firebase/config.ts"), "utf8");
    expect(config).not.toMatch(/measurementId\s*:/);
  });
});
