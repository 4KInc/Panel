import type { Control, PanelMap, Recipe } from "../src";

export function firstStep<T>(steps: readonly T[]): T {
  const s = steps[0];
  if (s === undefined) throw new Error("expected at least one step");
  return s;
}

// ---------- synthetic maps (no holdout photos) ----------
export const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
export function ctl(id: string, label: string, extra: Partial<Control> = {}): Control {
  return {
    id,
    label,
    kind: "button",
    group: "other",
    function: label.toLowerCase(),
    box,
    pressMode: "press",
    holdSeconds: null,
    holdFunction: null,
    options: [],
    isIconOnly: false,
    confidence: 0.9,
    mergedOrUncertain: false,
    ...extra,
  };
}
export function map(controls: Control[], extra: Partial<PanelMap> = {}): PanelMap {
  return {
    appliance: "test appliance",
    display: { currentValue: null, unit: null },
    controls,
    recipes: [],
    ...extra,
  };
}

const digits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) =>
  ctl(`digit_${d}`, d, { kind: "keypad_digit", group: "keypad" }),
);
const R = (id: string, steps: Recipe["steps"], params: Recipe["params"] = []): Recipe => ({
  id,
  goal: id,
  params,
  options: [],
  steps,
});
/** A made-up keypad microwave shaped like the 2026-11-25 try-out map (generic words only). */
export const microwave: PanelMap = map(
  [
    ...digits,
    ctl("defrost", "Defrost Weight/Time", {
      group: "cycle",
      function: "defrost food by weight or time",
    }),
    ctl("start_pause", "Start Pause", { group: "start", function: "start or pause cooking" }),
    ctl("cook_time", "Cook Time", { group: "time", function: "set cooking duration" }),
    ctl("add_30", "Add 30 Sec", { group: "time", function: "add 30 seconds of cooking time" }),
    ctl("power_level", "Power Level", { group: "cycle", function: "set microwave power level" }),
    ctl("display", "Display On/Off Hold 3 Sec", {
      kind: "toggle",
      function: "turn display on or off",
      holdSeconds: 3,
      holdFunction: "turn display on or off",
    }),
    // As taught: the second printed name and the hold text ended up in the label.
    ctl("set_clock", "Set Clock Lock Control Hold 3 Sec", {
      group: "time",
      function: "set the clock",
      holdSeconds: 3,
      holdFunction: "lock control panel",
    }),
    ctl("mute", "Mute On/Off", {
      kind: "toggle",
      group: "volume",
      function: "mute or unmute beeps",
    }),
    ctl("reset_filter", "Reset Filter", {
      function: "reset filter indicator",
      pressMode: "hold",
      holdSeconds: 3,
      holdFunction: "reset filter",
    }),
  ],
  {
    appliance: "over-the-range microwave",
    display: { currentValue: 12.33, unit: null },
    recipes: [
      R(
        "cook_timed",
        [
          { action: "press", controlId: "cook_time" },
          { action: "enter_time" },
          { action: "press", controlId: "start_pause" },
        ],
        ["minutes", "seconds"],
      ),
      R(
        "cook_with_power",
        [
          { action: "press", controlId: "cook_time" },
          { action: "enter_time" },
          { action: "press", controlId: "power_level" },
          { action: "enter_number", param: "power" },
          { action: "press", controlId: "start_pause" },
        ],
        ["minutes", "seconds", "power"],
      ),
      R("quick_30", [{ action: "press", controlId: "add_30" }]),
      R("toggle_mute", [{ action: "press", controlId: "mute" }]),
      R("lock_controls", [{ action: "hold", controlId: "set_clock", seconds: 3 }]),
      R(
        "defrost_timed",
        [
          { action: "press", controlId: "defrost" },
          { action: "enter_time" },
          { action: "press", controlId: "start_pause" },
        ],
        ["minutes", "seconds"],
      ),
    ],
  },
);

/** A button-panel dryer shaped like the live one: a cycle dial, Level/Temp steppers, Time Dry. */
export const buttonDryer: PanelMap = map(
  [
    ctl("power", "Power", { group: "power", function: "turn the dryer on or off" }),
    ctl("cycle_dial", "Cycle", {
      kind: "dial",
      group: "cycle",
      function: "select the drying cycle",
      options: ["Normal", "Cottons", "Delicates", "Speed Dry"],
    }),
    ctl("time_dry", "Time Dry Press To Add More Time", {
      group: "time",
      function: "adds drying time",
    }),
    ctl("level", "Level", {
      group: "option",
      function: "selects dryness level",
      options: ["Damp", "Less Dry", "Dry", "More Dry"],
    }),
    ctl("temp", "Temp", {
      group: "temperature",
      function: "selects drying temperature",
      options: ["Extra Low", "Low", "Medium", "High"],
    }),
    ctl("start", "Start Pause", { group: "start" }),
  ],
  { appliance: "clothes dryer" },
);
