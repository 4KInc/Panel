#!/usr/bin/env node
// Turns design/tokens.json into the web CSS variables and the Android Compose tokens.
//   node tools/design/gen-tokens.mjs          write both files
//   node tools/design/gen-tokens.mjs --check  exit 1 if either file is out of date (used by a test)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_CSS = join(ROOT, "apps/web/src/ui/tokens.css");
const OUT_KT = join(ROOT, "apps/android/app/src/main/java/com/heartlinmachado/panel/ui/Tokens.kt");
const BASE = 18; // web text sizes are rem of the "Large" text setting (18 px), so the setting scales them

const kebab = (s) => s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const rem = (px) => `${+(px / BASE).toFixed(4)}rem`;
const HEADER =
  "Generated from design/tokens.json by tools/design/gen-tokens.mjs. Don't edit by hand.";

export function webCss(t) {
  const colors = (mode) =>
    Object.entries(t.color[mode]).map(([k, v]) => `  --c-${kebab(k)}: ${v.value};`);
  const shared = [];
  for (const [k, s] of Object.entries(t.type.scale)) {
    shared.push(`  --t-${kebab(k)}-size: ${rem(s.size)};`);
    shared.push(`  --t-${kebab(k)}-line: ${+(s.lineHeight / s.size).toFixed(3)};`);
    shared.push(`  --t-${kebab(k)}-weight: ${s.weight};`);
    if (s.family) shared.push(`  --t-${kebab(k)}-family: var(--font-${s.family});`);
  }
  for (const [k, v] of Object.entries(t.space)) shared.push(`  --s-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(t.radius))
    if (k !== "note") shared.push(`  --r-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(t.elevation))
    if (k !== "note") shared.push(`  --e-${k}: ${v};`);
  for (const [k, v] of Object.entries(t.motion))
    if (typeof v === "number")
      shared.push(`  --m-${kebab(k)}: ${v}${/Cycles$/.test(k) ? "" : "ms"};`);
  for (const [k, v] of Object.entries(t.motion.easing)) shared.push(`  --ease-${k}: ${v};`);
  for (const [k, v] of Object.entries(t.size)) shared.push(`  --size-${kebab(k)}: ${v}px;`);
  for (const [k, v] of Object.entries(t.spotlight))
    if (typeof v === "number") shared.push(`  --spot-${kebab(k)}: ${v > 4 ? v + "px" : v};`);
  const f = t.type.family;
  shared.push(
    `  --font: "${f.ui}", "${f.cjkFallback}", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;`,
    `  --font-ui: var(--font);`,
    `  --font-mono: "${f.mono}", "${f.cjkFallback}", "PingFang SC", ui-monospace, monospace;`,
    `  --font-display: "${f.display}", var(--font);`,
  );
  return [
    `/* ${HEADER} */`,
    ":root {",
    ...shared,
    ...colors("light"),
    "  color-scheme: light;",
    "}",
    "@media (prefers-color-scheme: dark) {",
    '  :root:not([data-theme="light"]) {',
    ...colors("dark").map((l) => "  " + l),
    "    color-scheme: dark;",
    "  }",
    "}",
    ':root[data-theme="dark"] {',
    ...colors("dark"),
    "  color-scheme: dark;",
    "}",
    "",
  ].join("\n");
}

const ktColor = (v) => {
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return `Color(0xFF${m[1].toUpperCase()})`;
  const r = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (!r) throw new Error(`colour ${v}`);
  const a = Math.round(+r[4] * 255);
  const hex = (n) => (+n).toString(16).padStart(2, "0").toUpperCase();
  return `Color(0x${hex(a)}${hex(r[1])}${hex(r[2])}${hex(r[3])})`;
};

export function composeKt(t) {
  const cls = (mode) =>
    Object.entries(t.color[mode])
      .map(([k, v]) => `        val ${k} = ${ktColor(v.value)}`)
      .join("\n");
  const type = Object.entries(t.type.scale)
    .map(
      ([k, s]) =>
        `    val ${k} = TextStyle(fontSize = ${s.size}.sp, lineHeight = ${s.lineHeight}.sp, fontWeight = FontWeight(${s.weight}))`,
    )
    .join("\n");
  const num = (o, unit) =>
    Object.entries(o)
      .filter(([, v]) => typeof v === "number")
      .map(([k, v]) => `    val ${/^\d/.test(k) ? "s" + k : k} = ${v}${unit}`)
      .join("\n");
  // [dampingRatio, stiffness] → a Pair for Compose spring().
  const spring = Object.entries(t.motion.spring)
    .filter(([, v]) => Array.isArray(v))
    .map(([k, [d, st]]) => `    val ${k} = ${d}f to ${st}f`)
    .join("\n");
  const spot = Object.entries(t.spotlight)
    .filter(([, v]) => typeof v === "number")
    .map(([k, v]) =>
      Number.isInteger(v) && v > 4 ? `    val ${k} = ${v}.dp` : `    val ${k} = ${v}f`,
    )
    .join("\n");
  return `// ${HEADER}
package com.heartlinmachado.panel.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Tokens {
    object Light {
${cls("light")}
    }

    object Dark {
${cls("dark")}
    }

    object Type {
${type.replace(/^/gm, "    ")}
    }

    object Space {
${num(t.space, ".dp").replace(/^/gm, "    ")}
    }

    object Radius {
${num(t.radius, ".dp").replace(/^/gm, "    ")}
    }

    object Motion {
${num(t.motion, "").replace(/^/gm, "    ")}
    }

    object Spring {
${spring.replace(/^/gm, "    ")}
    }

    object Size {
${num(t.size, ".dp").replace(/^/gm, "    ")}
    }

    object Spotlight {
${spot.replace(/^/gm, "    ")}
    }
}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = JSON.parse(readFileSync(join(ROOT, "design/tokens.json"), "utf8"));
  const out = [
    [OUT_CSS, webCss(t)],
    [OUT_KT, composeKt(t)],
  ];
  if (process.argv.includes("--check")) {
    const stale = out.filter(([p, s]) => {
      try {
        return readFileSync(p, "utf8") !== s;
      } catch {
        return true;
      }
    });
    for (const [p] of stale) console.error(`out of date: ${p}`);
    process.exit(stale.length ? 1 : 0);
  }
  for (const [p, s] of out) writeFileSync(p, s);
  console.log("wrote", out.map(([p]) => p.replace(ROOT + "/", "")).join(", "));
}
