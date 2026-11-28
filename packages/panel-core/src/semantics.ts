/**
 * Per-appliance semantics, learned from the Scan, never from a fixed list: what each control is
 * called in everyday words (aliases), what it acts on (target), the part it plays (roles), and the
 * appliance's own words for its main choices and usual jobs. The rules read these and hold no
 * appliance words of their own.
 *
 * The Scan's photo call gives roles and target; a text-only call (SEMANTICS_PROMPT, the saved map
 * as text, never the photo) adds the rest. It is learned once and kept with the map:
 * - at Scan time; a map saved without semantics gets them once, the first time it is opened; never
 *   again unless the person asks ("Re-learn this appliance"). Never on app start, never by version.
 * - stable: the call is made three times (temperature 0) and merged, keeping what two of three
 *   agree on (`consensus`); usual jobs carry a kind and only actions are kept.
 * - checked in plain code before saving (`checkSemantics`): a target must share a word with the
 *   control's own label, its group or its nearest label, else the control's meaning is used; a
 *   printed label always stays among its aliases.
 * Until it has run, a control with no roles uses a few kind-level word checks (`byWords`), and the
 * answer says so in its `fired` log.
 */
import { contentWords, goalMentions } from "./goal";
import { meaningOf } from "./printed";
import { ROLES, type Control, type PanelMap, type Role } from "./types";

/** The format written now. Older maps keep theirs: a version is never a reason to re-learn. */
export const SEMANTICS_VERSION = 3;

/** Learned runs merged into one (`consensus`); two of them must agree. */
export const SEMANTICS_RUNS = 3;

/** Does this map still need its semantics written? Only when it has none at all. */
export const needsSemantics = (map: PanelMap) => !map.semantics;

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
    '- usualJobs: 5–15 functions this kind of appliance commonly has its own button for (e.g. keep warm, delay start, child lock), 1–3 words each, including ones that are not in the list above. Each with a kind: "action" for a function or action; a food, item or ingredient would be "food" or "object", and those are never usual jobs.',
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
    usualJobs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          job: { type: "string" },
          kind: { type: "string", enum: ["action", "food", "object"] },
        },
        required: ["job", "kind"],
      },
    },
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
 * A model's usual jobs: the actions kept, the rest (a food or object, or no kind) rejected. Plain
 * strings (older answers) count as actions.
 */
export function usualJobsOf(v: unknown): { kept: string[]; rejected: string[] } {
  const kept: string[] = [];
  const rejected: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const job = typeof x === "string" ? x : (x as { job?: unknown } | null)?.job;
    const kind = typeof x === "string" ? "action" : (x as { kind?: unknown } | null)?.kind;
    if (typeof job !== "string") continue;
    const j = job.replace(/\s+/g, " ").trim();
    if (!j) continue;
    (kind === "action" ? kept : rejected).push(j);
  }
  return { kept, rejected };
}

/**
 * Why one learned run should be asked again (once): not usable, a usual job that is a food or an
 * object, or fewer than three usual jobs. Null when it is fine.
 */
export function semanticsReask(out: unknown): string | null {
  const bad = validateSemantics(out);
  if (bad) return bad;
  const { kept, rejected } = usualJobsOf((out as { usualJobs?: unknown }).usualJobs);
  if (rejected.length) return `usual jobs that are not actions: ${rejected.join(", ")}`;
  if (kept.length < 3) return "fewer than three usual jobs";
  return null;
}

// ---------- Two of three agree ----------

/** The same words, any order or form: "Fridge temp" and "temperature of the fridge" differ. */
const sameKey = (s: string) => [...contentWords(s)].sort().join(" ");

/** The entries at least `need` lists give (each list counted once), first spelling kept. */
function agreed(lists: readonly (readonly string[])[], need: number): string[] {
  const count = new Map<string, { n: number; first: string }>();
  for (const l of lists) {
    const seen = new Set<string>();
    for (const x of l) {
      const k = sameKey(x) || x.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      const e = count.get(k) ?? { n: 0, first: x };
      e.n++;
      count.set(k, e);
    }
  }
  return [...count.values()].filter((e) => e.n >= need).map((e) => e.first);
}

/** The one value at least `need` runs give, or undefined. */
function agreedOne(values: readonly (string | undefined)[], need: number): string | undefined {
  return agreed(
    values.map((v) => (v ? [v] : [])),
    need,
  )[0];
}

type Raw = Record<string, unknown>;
const rawControls = (o: unknown): Raw[] =>
  validateSemantics(o)
    ? []
    : ((o as { controls: unknown[] }).controls.filter(
        (c) => c && typeof c === "object" && typeof (c as Raw)["id"] === "string",
      ) as Raw[]);

/**
 * Several learned runs of the same map merged into one answer in the same shape: what at least two
 * of them agree on (all of them when there are fewer than two). A control's target, roles, noun and
 * off positions, every alias and option word, the usual jobs (actions only), the generic requests
 * and the program word. Unusable runs are left out.
 */
export function consensus(outs: readonly unknown[]): unknown {
  const ok = outs.filter((o) => !validateSemantics(o));
  if (ok.length === 0) return outs[0] ?? null;
  const need = Math.min(2, ok.length);
  const str = (o: unknown, k: string) => {
    const v = (o as Raw)[k];
    return typeof v === "string" ? v.trim() : undefined;
  };
  const list = (o: unknown, k: string) => strs((o as Raw)[k], 50);
  const ids = [...new Set(ok.flatMap((o) => rawControls(o).map((c) => c["id"] as string)))];
  const controls = ids.map((id) => {
    const runs = ok
      .map((o) => rawControls(o).find((c) => c["id"] === id))
      .filter((c): c is Raw => Boolean(c));
    const options = [
      ...new Set(
        runs.flatMap((c) =>
          (Array.isArray(c["optionAliases"]) ? c["optionAliases"] : [])
            .map((x) => (x as { option?: unknown }).option)
            .filter((x): x is string => typeof x === "string")
            .map((x) => x.trim()),
        ),
      ),
    ];
    const optionAliases = options
      .map((option) => ({
        option,
        aliases: agreed(
          runs.map((c) =>
            (Array.isArray(c["optionAliases"]) ? c["optionAliases"] : [])
              .filter(
                (x) =>
                  typeof (x as { option?: unknown }).option === "string" &&
                  (x as { option: string }).option.trim().toLowerCase() === option.toLowerCase(),
              )
              .flatMap((x) => strs((x as { aliases?: unknown }).aliases, 20)),
          ),
          need,
        ),
      }))
      .filter((x) => x.aliases.length);
    return {
      id,
      target:
        agreedOne(
          runs.map((c) => str(c, "target")),
          need,
        ) ?? "",
      aliases: agreed(
        runs.map((c) => list(c, "aliases")),
        need,
      ),
      roles: agreed(
        runs.map((c) => cleanRoles(c["roles"])),
        need,
      ),
      offOptions: agreed(
        runs.map((c) => list(c, "offOptions")),
        need,
      ),
      optionAliases,
      noun:
        agreedOne(
          runs.map((c) => str(c, "noun")?.toLowerCase()),
          need,
        ) ?? "",
    };
  });
  return {
    programWord:
      agreedOne(
        ok.map((o) => str(o, "programWord")?.toLowerCase()),
        need,
      ) ?? "",
    usualJobs: agreed(
      ok.map((o) => usualJobsOf((o as Raw)["usualJobs"]).kept),
      need,
    ).map((job) => ({ job, kind: "action" })),
    genericGoals: agreed(
      ok.map((o) => list(o, "genericGoals")),
      need,
    ),
    controls,
  };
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
    usualJobs: strs(usualJobsOf(o.usualJobs).kept, 15),
    genericGoals: strs(o.genericGoals, 8),
    semantics: SEMANTICS_VERSION,
  };
}

// ---------- Checked in plain code before saving ----------

const centre = (c: Control) => [c.box.x + c.box.w / 2, c.box.y + c.box.h / 2] as const;
/** A control's own printed or plain words (label, printed text, meaning, icon). */
const ownWords = (c: Control) =>
  new Set(
    [c.label, c.printedText ?? "", c.meaning ?? "", c.icon ?? ""].flatMap((t) => [
      ...contentWords(t.replace(/[[\]]/g, " ")),
    ]),
  );

/** The nearest other control with words of its own (status lights included: they are labels). */
function nearestLabel(map: PanelMap, c: Control): Control | undefined {
  const [x, y] = centre(c);
  let best: Control | undefined;
  let bestD = Infinity;
  for (const o of map.controls) {
    if (o.id === c.id || ownWords(o).size === 0) continue;
    const [ox, oy] = centre(o);
    const d = Math.hypot(ox - x, oy - y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** A dial or selector: turned, or picks a program or option, or steps through printed options. */
const isSelector = (c: Control) =>
  c.kind === "dial" ||
  c.options.length > 0 ||
  Boolean(c.roles?.some((r) => r === "dial" || r === "programSelector" || r === "optionSelector"));

/** The words of a selector's positions, printed and English, off positions left out. */
function positionWords(c: Control): Set<string> {
  const off = offPositions(c);
  return new Set(
    [...c.options, ...(c.printedOptions ?? [])]
      .filter((o) => !off.has(o.trim().toLowerCase()))
      .flatMap((o) => [...contentWords(o)]),
  );
}

/** A selector's off or zero positions (as written, either language), lower case. */
function offPositions(c: Control): Set<string> {
  const out = new Set(["off", "0", "zero"]);
  for (const o of c.offOptions ?? []) {
    out.add(o.trim().toLowerCase());
    const i = c.options.findIndex((x) => x.trim().toLowerCase() === o.trim().toLowerCase());
    const printed = i >= 0 ? c.printedOptions?.[i] : undefined;
    if (printed) out.add(printed.trim().toLowerCase());
  }
  return out;
}

/**
 * Generic checks on learned semantics, before the map is saved (no appliance words):
 * - a control's target shares a word with its own label, its group or its nearest label (for a
 *   dial or selector, also its printed positions), else its meaning is the target;
 * - a dial's or selector's target is never an off or zero position; when neither the learned target
 *   nor its meaning passes, it is "<appliance> program dial";
 * - a control with a printed label keeps it among its aliases.
 * Each change is logged in `problems`.
 */
export function checkSemantics(map: PanelMap): { map: PanelMap; problems: string[] } {
  const problems: string[] = [];
  const controls = map.controls.map((c) => {
    if (c.statusLight) return c;
    let next = c;
    if (c.target) {
      const sel = isSelector(c);
      const near = nearestLabel(map, c);
      const allowed = new Set([
        ...ownWords(c),
        ...contentWords(c.group),
        ...(near ? ownWords(near) : []),
        ...(sel ? positionWords(c) : []),
      ]);
      const off = sel ? offPositions(c) : new Set<string>();
      const ok = (t: string) =>
        [...contentWords(t)].some((w) => allowed.has(w)) && !off.has(t.trim().toLowerCase());
      if (!ok(c.target)) {
        const meaning = meaningOf(c).replace(/[[\]]/g, "").trim();
        const target = !sel
          ? meaning
          : meaning && ok(meaning)
            ? meaning
            : `${map.appliance} program dial`;
        problems.push(
          `${c.id}: target "${c.target}" not kept (not its label, group, nearest label or positions, or an off position); "${target}" used`,
        );
        next = { ...next };
        if (target) next.target = target;
        else delete next.target;
      }
    }
    const printed = (c.printedText ?? "").replace(/\s+/g, " ").trim();
    if (c.aliases && printed && contentWords(printed).size > 0) {
      const has = c.aliases.some((a) => a.toLowerCase() === printed.toLowerCase());
      if (!has) {
        next = { ...next, aliases: [printed, ...c.aliases] };
        problems.push(`${c.id}: printed label "${printed}" added to its aliases`);
      }
    }
    return next;
  });
  return { map: { ...map, controls }, problems };
}

/**
 * The map with its learned semantics: the runs merged (two of three agree), added to the map, then
 * checked. One run is used as it is (still checked).
 */
export function learnedMap(
  map: PanelMap,
  runs: readonly unknown[],
): { map: PanelMap; problems: string[] } {
  const merged = runs.length > 1 ? consensus(runs) : runs[0];
  const added = withSemantics(map, merged);
  if (added === map) return { map, problems: ["no usable semantics"] };
  return checkSemantics(added);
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
