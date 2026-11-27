/**
 * Per-appliance semantics, learned from the Scan, never from a fixed list: what each control is
 * called in everyday words (aliases), what it acts on (target), the part it plays (roles), and the
 * appliance's own words for its main choices and usual jobs. The rules read these and hold no
 * appliance words of their own.
 *
 * The Scan's photo call gives roles and target; one text-only call (SEMANTICS_PROMPT, the saved map
 * as text, never the photo) adds the rest, and fills them in for maps saved before they existed.
 * Until it has run, a control with no roles uses a few kind-level word checks (`byWords`), and the
 * answer says so in its `fired` log.
 */
import { contentWords, goalMentions } from "./goal";
import { meaningOf } from "./printed";
import { ROLES, type Control, type PanelMap, type Role } from "./types";

/** Bumped when the semantics fields change, so older maps get them written again. */
export const SEMANTICS_VERSION = 2;

/** Does this map still need its semantics written (one text-only call)? */
export const needsSemantics = (map: PanelMap) => (map.semantics ?? 0) < SEMANTICS_VERSION;

export const SEMANTICS_SYSTEM =
  "You describe one appliance's controls for an accessibility app, so that a person's everyday words find the right control. Answer with JSON only.";

const line = (c: Control) =>
  [
    c.id,
    c.kind,
    c.group,
    c.label,
    meaningOf(c),
    c.function,
    c.holdFunction ? `hold: ${c.holdFunction}` : "",
    c.options.length ? `options: ${c.options.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

/** The map as text: appliance, display, one line per control. Never the photo. */
export function semanticsPrompt(map: PanelMap): string {
  return [
    `Appliance: ${map.appliance}`,
    "Controls (id | kind | group | name | meaning | what pressing does | hold | options):",
    ...map.controls.filter((c) => !c.statusLight).map(line),
    "",
    "For the appliance:",
    "- programWord: the one word a person uses for its main choices (e.g. program, mode, setting, menu), or an empty string if it has none.",
    "- usualJobs: 5–15 functions this kind of appliance commonly has its own button for (e.g. keep warm, delay start, child lock), 1–3 words each, including ones that are not in the list above; functions only, never foods, items or ingredients.",
    "- genericGoals: 3–8 everyday requests that only say the kind of job, without choosing one of its main choices (for a bread maker: bake some bread, make a loaf).",
    "For each control above, once, with its id:",
    "- target: what it acts on, 1–4 words (e.g. crust colour, left zone temperature, timer). Arrows or +/− under a shared heading: the nearest label plus the heading.",
    "- aliases: 5–10 short everyday phrasings a person might say for what it does, including plain action words (e.g. darker, lighter, start it, stop, lock, louder, colder, warmer).",
    "- roles: every one that applies, else []: start (starts or resumes the main job), cancel (stops, pauses or clears), off (switches the appliance off), setsTime (sets a time or timer, then digits or arrows), setsPower (sets a power or heat level), setsAmount (sets an amount, weight or size), addsTime (each press adds a fixed time), hasHold (holding it does something), dial (turned, not pressed), programSelector (picks the main program or mode), optionSelector (adds or changes an option of a program).",
    "- offOptions: the options that mean off, in any language; else [].",
    "- optionAliases: for each option, 2–5 everyday words a person might use for it (for a crust position Dark: burnt, well done, extra crispy); [] if it has no options.",
    "- noun: what a person calls it: button, key, knob, dial, ring, wheel, slider, switch or pad.",
  ].join("\n");
}

const STRS = { type: "array", items: { type: "string" } };

export const SEMANTICS_SCHEMA = {
  type: "object",
  properties: {
    programWord: { type: "string" },
    usualJobs: STRS,
    genericGoals: STRS,
    controls: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          target: { type: "string" },
          aliases: STRS,
          roles: { type: "array", items: { type: "string", enum: [...ROLES] } },
          offOptions: STRS,
          optionAliases: {
            type: "array",
            items: {
              type: "object",
              properties: { option: { type: "string" }, aliases: STRS },
              required: ["option", "aliases"],
            },
          },
          noun: { type: "string" },
        },
        required: ["id", "target", "aliases", "roles", "offOptions", "optionAliases", "noun"],
      },
    },
  },
  required: ["programWord", "usualJobs", "genericGoals", "controls"],
};

const strs = (v: unknown, max: number): string[] =>
  Array.isArray(v)
    ? [
        ...new Set(
          v
            .filter((x): x is string => typeof x === "string")
            .map((x) => x.replace(/\s+/g, " ").trim())
            .filter(Boolean),
        ),
      ].slice(0, max)
    : [];

/** The roles a model wrote, known ones only, each once. */
export function cleanRoles(v: unknown): Role[] {
  return strs(v, ROLES.length).filter((r): r is Role => (ROLES as readonly string[]).includes(r));
}

/** A model's target: one short line, or nothing. */
export function cleanTarget(v: unknown): string | undefined {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return t ? t.slice(0, 60) : undefined;
}

/** Not an object with a controls list → the reason; otherwise null (unknown ids are dropped). */
export function validateSemantics(out: unknown): string | null {
  if (!out || typeof out !== "object") return "not an object";
  const cs = (out as { controls?: unknown }).controls;
  if (!Array.isArray(cs)) return "controls is not a list";
  return null;
}

/**
 * The map with the model's semantics added. Roles and target the photo Scan already gave are kept
 * (roles are joined); everything else comes from `out`. Unknown ids and options are dropped.
 */
export function withSemantics(map: PanelMap, out: unknown): PanelMap {
  if (validateSemantics(out)) return map;
  const o = out as {
    programWord?: unknown;
    usualJobs?: unknown;
    genericGoals?: unknown;
    controls: { id?: unknown }[];
  };
  const byId = new Map<string, Record<string, unknown>>();
  for (const c of o.controls)
    if (c && typeof c === "object" && typeof c.id === "string")
      byId.set(c.id, c as Record<string, unknown>);
  const controls = map.controls.map((c) => {
    const s = byId.get(c.id);
    if (!s) return c;
    const next: Control = { ...c };
    const roles = [...new Set([...(c.roles ?? []), ...cleanRoles(s["roles"])])];
    next.roles = roles;
    const target = c.target ?? cleanTarget(s["target"]);
    if (target) next.target = target;
    const aliases = strs(s["aliases"], 10);
    if (aliases.length) next.aliases = aliases;
    const opts = new Set(c.options.map((x) => x.toLowerCase()));
    const off = strs(s["offOptions"], c.options.length).filter((x) => opts.has(x.toLowerCase()));
    if (off.length) next.offOptions = off;
    const oa = (Array.isArray(s["optionAliases"]) ? s["optionAliases"] : [])
      .map((x) => x as { option?: unknown; aliases?: unknown })
      .filter((x) => typeof x.option === "string" && opts.has(x.option.trim().toLowerCase()))
      .map((x) => ({ option: (x.option as string).trim(), aliases: strs(x.aliases, 5) }))
      .filter((x) => x.aliases.length);
    if (oa.length) next.optionAliases = oa;
    const noun = cleanTarget(s["noun"])?.toLowerCase();
    if (noun && !/\s/.test(noun)) next.noun = noun;
    return next;
  });
  const pw = typeof o.programWord === "string" ? o.programWord.trim().toLowerCase() : "";
  return {
    ...map,
    controls,
    programWord: /^[\p{L}-]{2,20}$/u.test(pw) ? pw : "",
    usualJobs: strs(o.usualJobs, 15),
    genericGoals: strs(o.genericGoals, 8),
    semantics: SEMANTICS_VERSION,
  };
}

// ---------- Matching a goal to controls ----------

/** Every name a person might use for this control: label, meaning, target, hold job, aliases. */
export function namesOf(c: Control): string[] {
  return [c.label, c.meaning ?? "", c.target ?? "", c.holdFunction ?? "", ...(c.aliases ?? [])]
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Every word this control is called, does or offers (names, job, options and their words). */
export function controlWords(c: Control): Set<string> {
  const all = [
    ...namesOf(c),
    c.function,
    c.printedText ?? "",
    c.icon ?? "",
    ...c.options,
    ...(c.optionAliases ?? []).flatMap((o) => o.aliases),
  ];
  return new Set(all.flatMap((t) => [...contentWords(t)]));
}

/**
 * Does the goal share a word with what a control is called (label, meaning, target, aliases) or
 * offers (its options and their everyday words)? "Can't do" is only ever said when it doesn't (and
 * the model also found no steps).
 */
export function panelMatches(map: PanelMap, goal: string): boolean {
  const g = contentWords(goal);
  if (g.size === 0) return false;
  return map.controls.some((c) => {
    if (c.statusLight) return false;
    const names = [
      ...namesOf(c),
      ...c.options,
      ...(c.optionAliases ?? []).flatMap((o) => o.aliases),
    ];
    return names.some((n) => [...contentWords(n)].some((w) => g.has(w)));
  });
}

/** The appliance's usual job the goal names ("keep it warm" → "keep warm"), if any. */
export function usualJob(map: PanelMap, goal: string): string | null {
  return (
    (map.usualJobs ?? []).find((j) => contentWords(j).size > 0 && goalMentions(goal, j)) ?? null
  );
}

/** The controls that are this job: every word of the job is among the control's words. */
export function jobControls(map: PanelMap, job: string): Control[] {
  const j = [...contentWords(job)];
  return map.controls.filter((c) => {
    if (c.statusLight || j.length === 0) return false;
    const w = controlWords(c);
    return j.every((x) => w.has(x));
  });
}

/** The option of x whose everyday words the goal uses, when exactly one fits ("towels" → Cottons). */
export function aliasOption(x: Control, goal: string): string | undefined {
  const hits = (x.optionAliases ?? [])
    .filter((o) => o.aliases.some((a) => goalMentions(goal, a)))
    .map((o) => x.options.find((p) => p.toLowerCase() === o.option.toLowerCase()))
    .filter((o): o is string => Boolean(o));
  const one = [...new Set(hits)];
  return one.length === 1 ? one[0] : undefined;
}

/** A control's verbs: the first word of each everyday phrasing and its meaning ("start it" → start). */
function verbs(c: Control): Set<string> {
  const firsts = (c.aliases ?? []).map((a) => a.split(/\s+/)[0] ?? "");
  return new Set([...firsts, meaningOf(c)].flatMap((t) => [...contentWords(t)]));
}

/** Does the goal use one of these controls' verbs? null when none of them has everyday words. */
export function goalUsesVerbOf(controls: readonly Control[], goal: string): boolean | null {
  const withWords = controls.filter((c) => c.aliases?.length);
  if (!withWords.length) return null;
  const g = contentWords(goal);
  return withWords.some((c) => [...verbs(c)].some((v) => g.has(v)));
}

// ---------- Roles ----------

/**
 * Does control c play role r? From the Scan's roles; a control with none (an old map, or a button
 * added by tapping the photo) uses `byWords`, a kind-level check on its own words.
 */
export function hasRole(c: Control, r: Role, byWords: (c: Control) => boolean): boolean {
  return c.roles ? c.roles.includes(r) : byWords(c);
}

/** Some control of this map has no roles, so a word fallback may be used (logged in `fired`). */
export const usesWordFallback = (map: PanelMap) => map.controls.some((c) => !c.roles);
