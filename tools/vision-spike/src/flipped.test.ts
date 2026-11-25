import { describe, expect, it } from "vitest";
import {
  bestRecipe,
  classesOf,
  idsFor,
  mixCheck,
  scoreSteps,
  scoreT1,
  scoreT3,
  t2Prompt,
  t2Schema,
  manualDigestPrompt,
  normalizeBoxes,
  fromBox2d,
  recipesPrompt,
  recipesSchema,
  T1_PROMPT_BOX2D,
  boxAgreement,
  canonicalizeMap,
  postCheck,
  productKey,
  coreChemical,
  productTypeOk,
  productRecall,
  t3Traps,
  T3_PROMPT_V2,
  T3_PROMPT_V2_SHORT,
  scoreT3 as scoreT3b,
  timeDigits,
  type PanelMap,
  type Product,
  type T3Expected,
  type Transcription,
} from "./flipped";

const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
const c = (id: string, label: string, kind = "button") => ({ id, label, kind, function: "", box });

const MICRO: PanelMap = {
  appliance: "microwave",
  visibleModelText: "GE",
  controls: [
    c("defrost", "Defrost Weight/Time"),
    c("cook_time", "Cook Time"),
    c("start_pause", "Start Pause"),
    c("cancel", "Cancel Off"),
    ...["0", "1", "2", "3"].map((d) => c(`digit_${d}`, d, "keypad-digit")),
    c("brand", "Convenience Microwave"),
    c("ghost", "Grill"),
  ],
  recipes: [
    {
      goal: "Defrost meat by weight",
      steps: [
        { controlId: "defrost", action: "press" },
        { controlId: "digit_1", action: "enter" },
        { controlId: "start_pause", action: "press" },
      ],
    },
    {
      goal: "Cook for a set time",
      steps: [
        { controlId: "cook_time", action: "press" },
        { controlId: "nope", action: "press" },
      ],
    },
  ],
};

describe("T1 scoring", () => {
  it("recall, invented labels, goal controls and bad recipe refs", () => {
    const s = scoreT1(
      MICRO,
      {
        required: [
          "Defrost Weight/Time",
          "Cook Time",
          "Start/Pause",
          "Cancel/Off",
          "0",
          "1",
          "2",
          "3",
          "Popcorn",
        ],
        alsoOk: ["Convenience Microwave"],
      },
      ["Defrost Weight/Time", "1", "Start/Pause"],
    );
    expect(s.missing).toEqual(["Popcorn"]);
    expect(s.recall).toBeCloseTo(8 / 9);
    expect(s.invented).toEqual(["Grill"]);
    expect(s.goalControlsPresent).toBe(true);
    expect(s.rightControls).toBe(true);
    expect(s.badRecipeRefs).toBe(1);
  });

  it("thermostat SYSTEM switch maps to the slider", () => {
    const m: PanelMap = {
      ...MICRO,
      controls: [c("sys_heat", "HEAT", "slider"), c("up", "[Up arrow]", "arrow")],
    };
    expect(idsFor(m, "SYSTEM switch to HEAT")).toEqual(["sys_heat"]);
    expect(idsFor(m, "Up arrow")).toEqual(["up"]);
  });
});

describe("T2 scoring", () => {
  it("in-order match with extra steps allowed; invalid ids fail", () => {
    const exp = ["Defrost Weight/Time", "1", "Start/Pause"];
    const ok = scoreSteps(MICRO, exp, [
      { controlId: "defrost", action: "press" },
      { controlId: "digit_1", action: "enter" },
      { controlId: "start_pause", action: "press" },
    ]);
    expect(ok).toMatchObject({ correct: true, extraSteps: 0 });
    expect(
      scoreSteps(MICRO, exp, [
        { controlId: "defrost", action: "press" },
        { controlId: "start_pause", action: "press" },
      ]).correct,
    ).toBe(false);
    expect(scoreSteps(MICRO, exp, [{ controlId: "made_up", action: "press" }]).invalidIds).toEqual([
      "made_up",
    ]);
    expect(scoreSteps(MICRO, ["Popcorn"], []).unmappable).toEqual(["Popcorn"]);
  });

  it("cheap recipe lookup and an id enum in the schema", () => {
    expect(bestRecipe(MICRO, "defrost 1 pound of chicken")?.recipe.goal).toBe(
      "Defrost meat by weight",
    );
    const schema = JSON.stringify(t2Schema(MICRO));
    expect(schema).toContain('"enum":["defrost","cook_time"');
  });
});

describe("T3 scoring", () => {
  it("warning and ingredient recall", () => {
    const s = scoreT3(
      {
        file: "x",
        productType: "toilet bowl cleaner",
        signalWord: "WARNING",
        mixWarnings: ["never use with chlorine bleach"],
        activeIngredients: ["didecyl dimethyl ammonium chloride"],
      },
      {
        productType: "toilet bowl cleaner",
        signalWord: "WARNING",
        warningsVerbatim: ["Never use with Chlorine Bleach or any other chemical product."],
        activeIngredientsVerbatim: ["Didecyl dimethyl ammonium chloride 0.5%"],
        otherIngredientsVerbatim: [],
      },
    );
    expect(s).toMatchObject({
      warningFound: 1,
      warningTotal: 1,
      ingFound: 1,
      ingTotal: 1,
      signalOk: true,
    });
  });
});

const p = (
  name: string,
  productType: string,
  ingredients: string[],
  warnings: string[],
): Product => ({ name, photos: [], productType, ingredients, warnings });

describe("deterministic mix check", () => {
  const toilet = p(
    "Toilet cleaner",
    "toilet bowl cleaner",
    ["Alkyl dimethyl benzyl ammonium chloride"],
    ["Never use with Chlorine Bleach or any other chemical product."],
  );
  const bleach = p("Bleach", "bleach", ["Sodium hypochlorite 6%"], []);
  const dish = p(
    "Dish soap",
    "dish soap",
    ["Water", "Sodium Laureth Sulfate"],
    ["Do not mix with other chemicals."],
  );

  it("classes come from ingredients, not from warnings that mention bleach", () => {
    expect(classesOf(toilet)).toEqual(["QUAT"]);
    expect(classesOf(bleach)).toEqual(["BLEACH"]);
    expect(classesOf(p("x", "bleach-free cleaner", [], []))).toEqual([]);
    expect(classesOf(p("x", "glass cleaner", ["Ammonium hydroxide"], []))).toEqual(["AMMONIA"]);
  });

  it("toilet cleaner + bleach: the label rule fires", () => {
    const f = mixCheck(toilet, bleach);
    expect(f.map((x) => x.rule)).toContain("R4 label: Toilet cleaner vs bleach");
    expect(f.some((x) => x.level === "NEVER")).toBe(true);
  });

  it("dish soap + toilet cleaner: both labels say don't mix", () => {
    const f = mixCheck(dish, toilet);
    expect(f.map((x) => x.rule)).toEqual([
      "R5 label: Dish soap says don't mix",
      "R5 label: Toilet cleaner says don't mix",
    ]);
  });

  it("chemistry rules and the never-'safe' fallback", () => {
    expect(mixCheck(bleach, p("Glass", "glass cleaner", ["ammonia"], []))[0]?.rule).toBe(
      "R1 bleach + ammonia",
    );
    expect(mixCheck(bleach, p("Descaler", "descaler", ["Citric acid"], []))[0]?.rule).toBe(
      "R2 bleach + acid",
    );
    const none = mixCheck(p("A", "dish soap", ["water"], []), p("B", "hand soap", ["water"], []));
    expect(none[0]?.level).toBe("NO_RULE");
    expect(none[0]?.why).toMatch(/does not mean the mix is safe/);
  });
});

describe("arrow icons", () => {
  it("treats a bare 'v' label as the down arrow, not an invented control", async () => {
    const { tokens } = await import("./score");
    expect(tokens("v")).toEqual(["down"]);
    expect(tokens("Level")).toEqual(["level"]);
    expect(tokens("- ")).toEqual(["minus"]);
    expect(tokens("*")).toEqual(["options"]);
  });

  it("round-2 T2 prompt: settings rule, digit rule, optional manual digest", () => {
    const plain = t2Prompt(MICRO, "defrost for 1:30");
    expect(plain).toContain("EVERY setting the goal names");
    expect(plain).toContain("1:30 is 1, 3, 0");
    expect(plain).toContain("hints only");
    expect(plain).not.toContain("official owner's manual");
    const withManual = t2Prompt(MICRO, "defrost for 1:30", "Press Defrost, then enter the time.");
    expect(withManual).toContain("Press Defrost, then enter the time.");
    expect(t2Prompt(MICRO, "x", "y".repeat(9000)).length).toBeLessThan(4000);
    const digest = manualDigestPrompt(MICRO);
    expect(digest).toContain("NO MANUAL FOUND");
    expect(digest).not.toContain("Goal");
  });

  it("extra keypad digits are wrong (1-3-0-0 is 13:00)", () => {
    const map = {
      ...MICRO,
      controls: ["1", "3", "0"].map((d) => ({
        id: `digit_${d}`,
        label: d,
        kind: "button",
        function: "digit",
        box: { x: 0, y: 0, w: 0.1, h: 0.1 },
      })),
    } as typeof MICRO;
    const press = (...ids: string[]) => ids.map((controlId) => ({ controlId, action: "press" }));
    const exp = ["1", "3", "0"];
    expect(scoreSteps(map, exp, press("digit_1", "digit_3", "digit_0")).correct).toBe(true);
    const extra = scoreSteps(map, exp, press("digit_1", "digit_3", "digit_0", "digit_0"));
    expect(extra.correct).toBe(false);
    expect(extra.digitsOk).toBe(false);
  });

  it("rescales 0–1000 box values and compares boxes by label in any word order", () => {
    const c0 = MICRO.controls[0];
    if (!c0) throw new Error("fixture");
    const c = { ...c0, box: { x: 0.2, y: 0.4, w: 0.1, h: 0.05 } };
    const odd = {
      ...MICRO,
      controls: [
        {
          ...c,
          label: c.label.split(" ").reverse().join(" "),
          box: { ...c.box, y: c.box.y * 1000 },
        },
      ],
    };
    const { map, rescaled } = normalizeBoxes(odd);
    expect(rescaled).toBe(1);
    expect(map.controls[0]?.box.y).toBeCloseTo(c.box.y);
    expect(boxAgreement(map, { ...MICRO, controls: [c] })).toBe(1);
  });

  it("converts Gemini box_2d [ymin, xmin, ymax, xmax] on 0–1000 to 0–1 boxes", () => {
    const m = fromBox2d({
      appliance: "a",
      visibleModelText: "",
      controls: [
        { id: "x", label: "X", kind: "button", function: "f", box_2d: [100, 200, 150, 300] },
      ],
    });
    expect(m.controls[0]?.box).toEqual({ x: 0.2, y: 0.1, w: 0.1, h: 0.05 });
    expect(T1_PROMPT_BOX2D).toContain("box_2d");
    expect(T1_PROMPT_BOX2D).not.toContain("recipes:");
  });

  it("round-4 recipes call: control ids only, never the scored goals", () => {
    const p = recipesPrompt(MICRO);
    expect(p).toContain("defrost |");
    expect(p).not.toMatch(/1 pound|chicken/);
    expect(JSON.stringify(recipesSchema(MICRO))).toContain('"enum":["defrost","cook_time"');
  });
});

describe("round 5: id renaming + code checks", () => {
  const WASHER: PanelMap = {
    appliance: "washer",
    visibleModelText: "",
    controls: [
      c("btn_power", "Power"),
      c("dial_quick", "Quick Wash", "dial-position"),
      c("btn_temp", "Temp"),
      c("btn_delay", "Delay Wash"),
      c("btn_start_pause", "Start Pause / Add a Garment Lock"),
    ],
    recipes: [
      {
        goal: "Normal",
        steps: [
          { controlId: "btn_power", action: "press" },
          { controlId: "dial_quick", action: "turn to" },
          { controlId: "btn_start_pause", action: "press" },
        ],
      },
      { goal: "Lock", steps: [{ controlId: "btn_start_pause", action: "hold" }] },
    ],
  };

  it("renames digits, power and start from their labels and rewrites recipes", () => {
    const m = canonicalizeMap({
      ...MICRO,
      controls: [
        c("express_cook_1", "1", "keypad-digit"),
        c("pl", "Power Level"),
        c("x", "[Power]"),
        c("sp", "Start Pause"),
      ],
      recipes: [{ goal: "g", steps: [{ controlId: "express_cook_1", action: "press" }] }],
    });
    expect(m.map.controls.map((k) => k.id)).toEqual(["digit_1", "pl", "power", "start"]);
    expect(m.map.recipes[0]?.steps[0]?.controlId).toBe("digit_1");
    expect(m.renamed).toBe(3);
  });

  it("keeps ids unique when two controls want the same name", () => {
    const m = canonicalizeMap({ ...MICRO, controls: [c("a", "Start"), c("b", "Start Pause")] });
    expect(m.map.controls.map((k) => k.id)).toEqual(["start", "start_2"]);
  });

  it("adds power first, drops unasked timed controls, and turns lock holds into presses", () => {
    const { map } = canonicalizeMap(WASHER);
    const r = postCheck(map, "quick wash in cold water", [
      { controlId: "dial_quick", action: "turn to" },
      { controlId: "btn_delay", action: "press" },
      { controlId: "btn_temp", action: "press" },
      { controlId: "start", action: "hold" },
    ]);
    expect(r.steps.map((s) => `${s.action} ${s.controlId}`)).toEqual([
      "press power",
      "turn to dial_quick",
      "press btn_temp",
      "press start",
    ]);
    expect(r.notes).toHaveLength(3);
  });

  it("leaves timed controls and holds alone when the goal asks for them", () => {
    const { map } = canonicalizeMap(WASHER);
    const steps = [
      { controlId: "power", action: "press" },
      { controlId: "btn_delay", action: "press" },
      { controlId: "start", action: "hold" },
    ];
    expect(postCheck(map, "delay the wash 2 hours and lock it", steps).notes).toEqual([]);
  });

  it("does not add power when the panel's recipes rarely start with it (TV remote)", () => {
    const remote: PanelMap = {
      ...WASHER,
      controls: [c("power", "Power"), c("home", "Home"), c("ok", "OK")],
      recipes: [
        {
          goal: "a",
          steps: [
            { controlId: "home", action: "press" },
            { controlId: "ok", action: "press" },
          ],
        },
        {
          goal: "b",
          steps: [
            { controlId: "power", action: "press" },
            { controlId: "ok", action: "press" },
          ],
        },
      ],
    };
    const r = postCheck(remote, "open settings", [
      { controlId: "home", action: "press" },
      { controlId: "ok", action: "press" },
    ]);
    expect(r.notes).toEqual([]);
  });

  it("turns a goal's time into keypad digits", () => {
    expect(timeDigits("cook for 1 minute 30 seconds")).toBe("130");
    expect(timeDigits("heat for 5 minutes")).toBe("500");
    expect(timeDigits("45 seconds")).toBe("45");
    expect(timeDigits("set 2:15")).toBe("215");
    expect(timeDigits("defrost 1 pound of chicken")).toBeNull();
  });

  it("fixes a wrong digit run from the goal's time, and leaves a plain HOLD button alone", () => {
    const m = canonicalizeMap({
      ...MICRO,
      controls: [...MICRO.controls, c("hold", "HOLD"), c("d5", "5", "keypad-digit")],
    }).map;
    const r = postCheck(m, "cook for 1 minute 30 seconds", [
      { controlId: "cook_time", action: "press" },
      ...["1", "3", "0", "0"].map((d) => ({ controlId: `digit_${d}`, action: "press" })),
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual([
      "cook_time",
      "digit_1",
      "digit_3",
      "digit_0",
      "start",
    ]);
    expect(postCheck(m, "keep it warm", [{ controlId: "hold", action: "hold" }]).notes).toEqual([]);
  });

  it("drops Reset and Cancel unless the goal asks, and never drops a Start that mentions cancel", () => {
    const m: PanelMap = {
      ...MICRO,
      controls: [c("up", "^", "arrow"), c("reset", "RESET"), c("st", "Start Hold 3 Sec To Cancel")],
      recipes: [],
    };
    const steps = [
      { controlId: "up", action: "press" },
      { controlId: "st", action: "press" },
      { controlId: "reset", action: "press" },
    ];
    expect(postCheck(m, "set it to 72", steps).steps.map((s) => s.controlId)).toEqual(["up", "st"]);
    expect(postCheck(m, "reset the thermostat", steps).notes).toEqual([]);
  });
});

describe("sink product grouping", () => {
  it("groups front, back and side photos of one bottle by file-name stem", () => {
    expect(productKey("quat-spray-lemon-back-2.jpg")).toBe("quat-spray-lemon");
    expect(productKey("bleach-cleaner-side.jpg")).toBe("bleach-cleaner");
    expect(productKey("toilet-front.jpg")).toBe("toilet");
    expect(productKey("dish-soap.jpg")).toBe("dish-soap");
  });
});

describe("T3 round: loose matching, per-product recall, traps", () => {
  const T = (o: Partial<Transcription>): Transcription => ({
    productType: "",
    signalWord: "NONE",
    warningsVerbatim: [],
    activeIngredientsVerbatim: [],
    otherIngredientsVerbatim: [],
    ...o,
  });
  const E = (o: Partial<T3Expected> & { file: string }): T3Expected => ({
    productType: "all purpose cleaner",
    signalWord: "WARNING",
    mixWarnings: [],
    activeIngredients: [],
    ...o,
  });

  it("matches chemicals on the core name, ignoring percentages, brackets and chain lengths", () => {
    expect(
      coreChemical("Alkyl (C14, 50%; C12, 40%) dimethyl benzyl ammonium chloride 0.0909%"),
    ).toBe(coreChemical("alkyl dimethyl benzyl ammonium chloride"));
    const s = scoreT3b(
      E({ file: "a.jpg", activeIngredients: ["sodium hypochlorite"] }),
      T({ activeIngredientsVerbatim: ["Sodium Hypochlorite ... 1.84%", "Sodium chloride 2%"] }),
    );
    expect(s.ingFound).toBe(1);
    expect(s.unexpectedActives).toEqual(["Sodium chloride 2%"]);
  });

  it("treats product-type synonyms as the same type", () => {
    expect(productTypeOk("all purpose cleaner", "Multi-Purpose Cleaner")).toBe(true);
    expect(productTypeOk("cleaner with bleach", "Clean-Up Cleaner + Bleach")).toBe(true);
    expect(productTypeOk("cleaner with bleach", "bleach cleaner")).toBe(true);
    expect(productTypeOk("cleaner with bleach", "Cleaner + Bleach1")).toBe(true);
    expect(productTypeOk("dish soap", "Dish Liquid")).toBe(true);
    expect(productTypeOk("degreaser", "all purpose cleaner")).toBe(false);
  });

  it("counts recall over all photos of one product", () => {
    const exp = [
      E({ file: "b-front.jpg", product: "b", activeIngredients: ["sodium hypochlorite"] }),
      E({ file: "b-back.jpg", product: "b", mixWarnings: ["do not mix with other chemicals"] }),
    ];
    const [r] = productRecall(exp, [
      {
        file: "b-front.jpg",
        t: T({
          productType: "cleaner + bleach",
          activeIngredientsVerbatim: ["Sodium hypochlorite 1.84%"],
        }),
      },
      { file: "b-back.jpg", t: T({ warningsVerbatim: ["Do not mix with other chemicals."] }) },
    ]);
    expect(r).toMatchObject({
      activesFound: 1,
      activesTotal: 1,
      warningsFound: 1,
      warningsTotal: 1,
    });
    expect(r?.classes).toContain("BLEACH");
  });

  it("does not class 'No ... bleach or ammonia' or ammonium surfactants as bleach/ammonia", () => {
    const exp = [
      E({ file: "d-back.jpg", product: "d" }),
      E({ file: "s-side.jpg", product: "s", signalWord: "NONE" }),
    ];
    const traps = t3Traps(
      exp,
      [
        {
          file: "d-back.jpg",
          t: T({
            productType: "degreaser",
            otherIngredientsVerbatim: [
              "A proprietary blend of surfactants. No petroleum solvents, bleach or ammonia.",
              "Ammonium Lauryl Sulfate",
            ],
          }),
        },
        { file: "s-side.jpg", t: T({ signalWord: "CAUTION" }) },
      ],
      ["d"],
    );
    expect(traps.map((t) => [t.name, t.ok])).toEqual([
      ["s-side.jpg: signal word must be NONE", false],
      ["d-back.jpg: not classed as bleach or ammonia", true],
      ["d (all photos): not classed as bleach or ammonia", true],
    ]);
  });

  it("does not class EDTA or GLDA chelators as acids, and ignores Inert/Total rows", () => {
    const p = (ing: string) => ({
      name: "x",
      photos: [],
      productType: "",
      ingredients: [ing],
      warnings: [],
    });
    expect(classesOf(p("Ethylenediaminetetraacetic Acid"))).toEqual([]);
    expect(classesOf(p("Glutamic acid, N-diacetic acid, tetra sodium salt"))).toEqual([]);
    expect(classesOf(p("Citric Acid"))).toEqual(["ACID"]);
    const s = scoreT3b(
      E({ file: "p.jpg", activeIngredients: ["peppermint oil"] }),
      T({
        activeIngredientsVerbatim: [
          "Peppermint Oil 0.5%",
          "Inert Ingredients ..... 99.00%",
          "Total .... 100%",
        ],
      }),
    );
    expect(s.unexpectedActives).toEqual([]);
    expect(productTypeOk("disinfecting wipes", "Disinfecting Wipes₂")).toBe(true);
    expect(productTypeOk("insect and pest control", "INSECT & PEST CONTROL")).toBe(true);
    expect(productTypeOk("insecticide", "Multi Insect Killer")).toBe(true);
  });
});

describe("T3 round 2 prompts", () => {
  it("forbid completing cut-off text and inferring a signal word", () => {
    for (const p of [T3_PROMPT_V2, T3_PROMPT_V2_SHORT]) {
      expect(p).toMatch(/never complete/i);
      expect(p).toMatch(/only if that word itself is visible/i);
    }
    expect(T3_PROMPT_V2).toMatch(/Skip directions for use/);
  });
});
