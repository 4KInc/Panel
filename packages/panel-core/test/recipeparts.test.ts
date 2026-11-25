// 5f: recipes in 3 parallel parts of about 5.
import { describe, expect, it } from "vitest";
import {
  mergeRecipeParts,
  RECIPE_PARTS,
  recipesPrompt,
  tasksForPart,
  writeRecipes,
  type Recipe,
} from "../src";
import { ctl, map } from "./helpers";

const m = map([
  ctl("start", "Start", { group: "start" }),
  ctl("stop", "Stop"),
  ctl("cycle", "Cycles", { group: "cycle", options: ["Quick", "Heavy"] }),
  ctl("opt", "Options", { group: "option", options: ["Heat Dry", "Extended Dry"] }),
]);
const r = (id: string, goal: string): Recipe => ({
  id,
  goal,
  params: [],
  options: [],
  steps: [{ action: "press", controlId: "start" }],
});

describe("recipe parts", () => {
  it("three parts with different focus", () => {
    expect(RECIPE_PARTS.map((p) => p.id)).toEqual(["programs", "settings", "extras"]);
  });

  it("each part's prompt asks for about 5 on its own focus; no part asks for 10–15", () => {
    for (const p of RECIPE_PARTS) {
      const text = recipesPrompt(m, [], p);
      expect(text).toContain("about 5 common tasks");
      expect(text).toContain(p.focus);
      expect(text).not.toContain("10–15");
    }
    expect(recipesPrompt(m)).toContain("10–15");
  });

  it("deals the owner's tasks across the parts, each exactly once", () => {
    const tasks = ["a", "b", "c", "d", "e"];
    const dealt = RECIPE_PARTS.map((p) => tasksForPart(tasks, p));
    expect(dealt).toEqual([["a", "d"], ["b", "e"], ["c"]]);
    expect(recipesPrompt(m, dealt[2], RECIPE_PARTS[2])).toContain("the owner said they do: c.");
    expect(recipesPrompt(m, [], RECIPE_PARTS[2])).not.toContain("the owner said");
  });

  it("merges: first wins on a repeated id or the same goal words; combos added once", () => {
    const out = mergeRecipeParts(m, [
      [r("start_it", "start it"), r("stop_it", "stop it")],
      [r("start_it", "start it again"), r("go", "Start  It")],
      [r("pause", "pause it")],
      [],
    ]);
    const ids = out.recipes.map((x) => x.id);
    expect(ids.slice(0, 3)).toEqual(["start_it", "stop_it", "pause"]);
    expect(ids.filter((id) => id.startsWith("run_"))).toHaveLength(1);
    // Merging a merged map again adds nothing.
    expect(mergeRecipeParts(m, [out.recipes]).recipes).toHaveLength(out.recipes.length);
  });

  it("writeRecipes sends the part's prompt", async () => {
    const seen: string[] = [];
    await writeRecipes(
      m,
      async (_s, prompt) => {
        seen.push(prompt);
        return JSON.stringify({ recipes: [r("go", "start it")] });
      },
      [],
      RECIPE_PARTS[1],
    );
    expect(seen[0]).toContain(RECIPE_PARTS[1]?.focus);
  });
});
