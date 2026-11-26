// docs/COPY.md is the single source for every user-facing string: the web strings and Android's
// strings.xml must match it, and no banned word may appear outside the "How it works" sheet.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STRINGS } from "../src/ui/strings";

const ROOT = join(__dirname, "../../..");
const COPY = join(ROOT, "docs/COPY.md");
const XML = join(ROOT, "apps/android/app/src/main/res/values/strings.xml");

interface Row {
  screen: string;
  key: string;
  where: "both" | "web" | "android";
  text: string;
}

function rows(): Row[] {
  const out: Row[] = [];
  for (const line of readFileSync(COPY, "utf8").split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length !== 4) continue;
    const [screen = "", key = "", where = "", text = ""] = cells;
    if (key === "Key" || /^-+$/.test(key)) continue;
    if (where !== "both" && where !== "web" && where !== "android")
      throw new Error(`COPY.md: bad Where "${where}" for ${key}`);
    out.push({ screen, key, where, text });
  }
  return out;
}

function forPlatform(platform: "web" | "android"): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows()) {
    if (r.where !== "both" && r.where !== platform) continue;
    if (m.has(r.key)) throw new Error(`COPY.md: ${r.key} twice for ${platform}`);
    m.set(r.key, r.text);
  }
  return m;
}

function androidStrings(): Map<string, string> {
  const m = new Map<string, string>();
  const xml = readFileSync(XML, "utf8");
  for (const [, name = "", raw = ""] of xml.matchAll(
    /<string name="([^"]+)">([\s\S]*?)<\/string>/g,
  )) {
    const text = raw
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
    m.set(name, text);
  }
  return m;
}

// "panel" only as the app's name (app.name); the rest anywhere in UI strings.
const BANNED = /\b(on-device|cloud|models?|maps?|recipes?|controls?|inference|panels?)\b/i;
const checked = (text: string) => text.replace(/`[^`]*`/g, "");

describe("COPY.md", () => {
  it("the web strings are exactly the web rows", () => {
    const want = Object.fromEntries(forPlatform("web"));
    expect({ ...STRINGS }).toEqual(want);
  });

  it("Android's strings.xml is exactly the Android rows", () => {
    expect(existsSync(XML)).toBe(true);
    const want = Object.fromEntries(
      [...forPlatform("android")].map(([k, v]) => [k.replace(/\./g, "_"), v]),
    );
    expect(Object.fromEntries(androidStrings())).toEqual(want);
  });

  it("has no banned word outside the How it works sheet", () => {
    const bad = rows()
      .filter((r) => r.screen !== "How it works" && r.key !== "app.name")
      .filter((r) => BANNED.test(checked(r.text)))
      .map((r) => `${r.key} (${r.where}): ${r.text}`);
    expect(bad).toEqual([]);
  });

  it("no screen hard-codes a banned word around the copy", () => {
    const bad: string[] = [];
    const web = join(ROOT, "apps/web/src/ui");
    for (const f of readdirSync(web).filter((x) => x.endsWith(".tsx"))) {
      const src = readFileSync(join(web, f), "utf8");
      // JSX text and the attributes people see or hear.
      const texts = [
        ...src.matchAll(/>\s*([^<>{}();=/]*[A-Za-z][^<>{}();=/]*)\s*<\//g),
        ...src.matchAll(/\b(?:aria-label|alt|title|placeholder|label)="([^"]+)"/g),
      ].map((m) => m[1] ?? "");
      for (const s of texts)
        if (BANNED.test(s) && / /.test(s.trim())) bad.push(`${f}: ${s.trim()}`);
    }
    const ui = join(ROOT, "apps/android/app/src/main/java/com/heartlinmachado/panel/ui");
    if (existsSync(ui))
      for (const f of readdirSync(ui).filter((x) => x.endsWith(".kt"))) {
        const src = readFileSync(join(ui, f), "utf8");
        for (const m of src.matchAll(/(?:Text|contentDescription\s*=)\s*\(?\s*"([^"]+)"/g))
          if (BANNED.test(m[1] ?? "")) bad.push(`${f}: ${m[1]}`);
      }
    expect(bad).toEqual([]);
  });
});
