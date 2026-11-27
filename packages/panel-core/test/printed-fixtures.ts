/**
 * Synthetic foreign-language panels (no brands), as the Scan model writes them: a microwave
 * labelled in Chinese and a washer labelled in Japanese, plus an English panel and an icon-only
 * button in the new schema, and an old-style raw control with `label`.
 */
import { fromRawMap, type PanelMap } from "../src";

type Raw = Parameters<typeof fromRawMap>[0];
type RawC = Raw["controls"][number];

const base = {
  pressMode: "press" as const,
  holdSeconds: null,
  holdFunction: null,
  options: [] as string[],
  printedOptions: [] as string[],
  isIconOnly: false,
  confidence: 0.9,
  mergedOrUncertain: false,
  icon: null,
};

function c(
  id: string,
  printedText: string,
  meaning: string,
  more: Partial<RawC> & { box_2d?: number[] } = {},
): RawC {
  return {
    ...base,
    id,
    printedText,
    language: "Chinese",
    meaning,
    kind: "button",
    group: "other",
    function: meaning.toLowerCase(),
    box_2d: [100, 100, 200, 200],
    ...more,
  } as RawC;
}

const zhDigits = "1234567890".split("").map((d) =>
  c(`digit_${d}`, String.fromCharCode(0xff10 + Number(d)), d, {
    kind: "keypad_digit",
    group: "keypad",
    language: "English",
    function: `digit ${d}`,
  }),
);

export const RAW_ZH_MICROWAVE: Raw = {
  appliance: "microwave",
  display: { currentValue: null, unit: null, text: "０：００" },
  controls: [
    c("heat", "加热", "Heat", { group: "time", function: "set the cooking time and heat" }),
    c("defrost", "解冻", "Defrost", { group: "cycle", function: "defrost food by weight" }),
    c("power", "火力", "Power Level", {
      group: "option",
      function: "select the cooking power",
      options: ["High", "Medium", "Low"],
      printedOptions: ["高", "中", "低"],
    }),
    c("add30", "快速30秒", "+30 Sec", {
      group: "time",
      function: "add 30 seconds of cooking time",
    }),
    ...zhDigits,
    c("start", "开始", "Start", { group: "start", function: "start cooking" }),
    c("stop", "停止/取消", "Stop/Cancel", { group: "cancel", function: "stop or cancel" }),
  ],
};

const ja = (id: string, printedText: string, meaning: string, more: Partial<RawC> = {}) =>
  c(id, printedText, meaning, { language: "Japanese", ...more });

export const RAW_JA_WASHER: Raw = {
  appliance: "top-load washer",
  display: { currentValue: null, unit: null, text: "35分" },
  controls: [
    ja("power", "電源", "Power", { group: "power", function: "turn the washer on or off" }),
    ja("course", "コース", "Course", {
      group: "cycle",
      function: "selects the wash course",
      options: ["Normal", "Quick", "Blanket", "Hand Wash"],
      printedOptions: ["標準", "お急ぎ", "毛布", "手洗い"],
    }),
    ja("rinse", "すすぎ", "Rinse", {
      group: "option",
      function: "selects how many rinses",
      options: ["1 time", "2 times"],
      printedOptions: ["1回", "2回"],
    }),
    ja("start", "スタート/一時停止", "Start/Pause", { group: "start", function: "start or pause" }),
  ],
};

export const RAW_EN_NEW: Raw = {
  appliance: "dishwasher",
  display: { currentValue: null, unit: null, text: null },
  controls: [
    c("cycles", "Cycles", "Cycles", {
      language: "English",
      group: "cycle",
      options: ["Heavy", "Normal", "Quick"],
      printedOptions: ["Heavy", "Normal", "Quick"],
    }),
    c("start", "Start", "Start", { language: "English", group: "start" }),
    c("fastcool", "", "Fast Cool", {
      language: "English",
      icon: "snowflake icon",
      isIconOnly: true,
    }),
    c("auftauen", "Auftauen", "Defrost", { language: "German", group: "cycle" }),
  ],
};

/** A raw control as read before printed text existed: only `label`. */
export const RAW_OLD = {
  appliance: "heater",
  display: { currentValue: 20, unit: "°C" },
  controls: [
    {
      ...base,
      icon: undefined,
      printedOptions: undefined,
      id: "power",
      label: "Power",
      kind: "button",
      group: "power",
      function: "turn on or off",
      box_2d: [0, 0, 100, 100],
    },
  ],
} as unknown as Raw;

/** A heater whose display reads "２２℃" (no number from the model): R6 must still count. */
export const RAW_ZH_HEATER: Raw = {
  appliance: "heater",
  display: { currentValue: null, unit: null, text: "温度 ２２℃" },
  controls: [
    c("up", "▲", "Up", { kind: "arrow_up", group: "temperature", language: "English" }),
    c("down", "▼", "Down", { kind: "arrow_down", group: "temperature", language: "English" }),
  ],
};

/**
 * A dryer labelled in Dutch (synthetic): the Scan names the program dial after its Off position
 * ("Uit"), prints settings in Dutch and breaks "Start / Stop" across two lines.
 */
export const RAW_NL_DRYER: Raw = {
  appliance: "dryer",
  display: null,
  controls: [
    c("program", "Uit", "Off", {
      kind: "dial",
      group: "cycle",
      language: "Dutch",
      options: ["Off", "Cupboard Dry", "Extra Fast 40'"],
      printedOptions: ["Uit", "Kastdroog", "Extra Snel 40'"],
    }),
    c("start", "Start\nStop", "Start Stop", { group: "start", language: "English" }),
  ],
};

/** A washer labelled in Dutch with a temperature button and no printed temperatures (synthetic). */
export const RAW_NL_WASHER: Raw = {
  appliance: "washer",
  display: { currentValue: null, unit: null, text: null },
  controls: [
    c("temp", "°C Temp.", "Temperature", { group: "temperature", language: "Dutch" }),
    c("start", "Start", "Start", { group: "start", language: "English" }),
  ],
};

/** A wall thermostat: a dial with nothing printed on it and two blank buttons (synthetic). */
export const RAW_THERMOSTAT: Raw = {
  appliance: "thermostat",
  display: { currentValue: 21, unit: "°C", text: "19:25 21.0°C" },
  controls: [
    c("left", "", "select left option", { group: "navigation", language: "English" }),
    c("right", "", "select right option", { group: "navigation", language: "English" }),
    c("dial", "", "adjust temperature", {
      kind: "dial",
      group: "temperature",
      language: "English",
    }),
  ],
};

/** Synthetic icon-only oven: a timer key, a temperature key, a weight key and one plain ring. */
export const RAW_ICON_OVEN: Raw = {
  appliance: "oven",
  display: { currentValue: null, unit: null, text: "20:27" },
  controls: [
    c("power", "on off", "on off", { group: "power", language: "English" }),
    c("timer", "", "timer", { group: "time", language: "", icon: "hourglass" }),
    c("temp", "", "temperature", { group: "temperature", language: "", icon: "thermometer" }),
    c("weight", "", "weight", { group: "option", language: "", icon: "weight symbol" }),
    c("program", "", "programme", {
      kind: "dial",
      group: "cycle",
      language: "",
      options: ["Off", "Quick 15 min", "Bake"],
      printedOptions: ["Uit", "Snel 15'", "Bakken"],
    }),
    c("ring", "", "navigation ring", { kind: "dial", group: "navigation", language: "" }),
    c("start", "start stop", "start stop", { group: "start", language: "English" }),
  ],
};

/** Synthetic icon-only air fryer: time and temperature arrows. */
export const RAW_ARROW_FRYER: Raw = {
  appliance: "air fryer",
  display: { currentValue: null, unit: null, text: "---" },
  controls: [
    c("t_up", "", "temperature up", {
      kind: "arrow_up",
      group: "temperature",
      language: "",
      icon: "up arrow",
    }),
    c("t_down", "", "temperature down", {
      kind: "arrow_down",
      group: "temperature",
      language: "",
      icon: "down arrow",
    }),
    c("m_up", "", "time up", { kind: "arrow_up", group: "time", language: "", icon: "up arrow" }),
    c("m_down", "", "time down", {
      kind: "arrow_down",
      group: "time",
      language: "",
      icon: "down arrow",
    }),
    c("go", "", "start pause", { group: "start", language: "", icon: "play pause" }),
  ],
};

/** The same thermostat as a second Scan saw it: the dial called a selection dial (navigation). */
export const RAW_THERMOSTAT_NAV: Raw = {
  ...RAW_THERMOSTAT,
  controls: [
    ...RAW_THERMOSTAT.controls.slice(0, 2),
    c("dial", "", "selection dial and push button", {
      kind: "dial",
      group: "navigation",
      language: "English",
    }),
  ],
};

/** Synthetic Dutch dishwasher: power, two programmes, an option, start. */
export const RAW_NL_DISHWASHER: Raw = {
  appliance: "dishwasher",
  display: { currentValue: null, unit: null, text: "0:45" },
  controls: [
    c("power", "Aan Uit", "On Off", { group: "power", language: "Dutch" }),
    c("eco", "eco 50°", "Eco 50°", { group: "cycle", language: "Dutch" }),
    c("quick", "Snel", "Quick", { group: "cycle", language: "Dutch" }),
    c("dry", "Extra Droog", "Extra Dry", { group: "option", language: "Dutch" }),
    c("start", "start", "start", { group: "start", language: "English" }),
  ],
};

/**
 * A washer labelled in Dutch whose child lock is a two-button hold: a key symbol and "3 sec."
 * printed across Spin and Ready in (synthetic; the model marked only one side).
 */
export const RAW_NL_WASHER_LOCK: Raw = {
  appliance: "front-load washer",
  display: null,
  controls: [
    c("temp", "°C Temp.", "Temperature", {
      language: "Dutch",
      group: "temperature",
      box_2d: [480, 580, 530, 620],
    }),
    c("spin", "Centrifugeren", "Spin", {
      language: "Dutch",
      group: "option",
      function: "adjust spin speed",
      holdSeconds: 3,
      holdFunction: "child lock",
      holdWith: "ready_in",
      box_2d: [480, 620, 530, 655],
    }),
    c("ready_in", "Klaar in", "Ready in", {
      language: "Dutch",
      group: "time",
      function: "delay start timer",
      box_2d: [470, 655, 525, 695],
    }),
    c("start", "Start Bijvullen", "Start Reload", {
      language: "Dutch",
      group: "start",
      box_2d: [470, 810, 520, 850],
    }),
  ],
};

/**
 * A fridge dispenser panel (synthetic, the shape a Scan gives): "Temperature" over Freezer ▲/▼ on
 * the left and Refrigerator ▲/▼ on the right of a two-part display; dispenser buttons; holds.
 */
const arrow = (
  id: string,
  kind: "arrow_up" | "arrow_down",
  target: string,
  box_2d: number[],
): RawC =>
  c(id, "", `${target} temperature ${kind === "arrow_up" ? "up" : "down"}`, {
    language: "",
    kind,
    group: "temperature",
    icon: `${kind === "arrow_up" ? "up" : "down"} arrow`,
    isIconOnly: true,
    function: `${kind === "arrow_up" ? "raise" : "lower"} ${target.toLowerCase()} temperature`,
    box_2d,
    // What the Scan writes (photo: roles, target; text call: everyday words). "Fridge" comes from
    // the model's words for the refrigerator arrows, never from a word list in the code.
    roles: [],
    target: `${target.toLowerCase()} temperature`,
    aliases: (target === "Refrigerator" ? ["fridge", "fresh food section"] : ["freezer"]).flatMap(
      (t) =>
        kind === "arrow_up"
          ? [`${t} warmer`, `raise ${t} temperature`, `less cold in the ${t}`]
          : [`${t} colder`, `lower ${t} temperature`, `make the ${t} cooler`],
    ),
  } as Partial<RawC> & { box_2d: number[] });
const en = (id: string, printed: string, more: Partial<RawC> & { box_2d?: number[] } = {}) =>
  c(id, printed, printed, { language: "English", group: "option", ...more });
export const RAW_US_FRIDGE_DISPENSER: Raw = {
  appliance: "refrigerator",
  display: { currentValue: null, unit: null, text: null },
  controls: [
    arrow("freezer_up", "arrow_up", "Freezer", [80, 200, 130, 300]),
    arrow("freezer_down", "arrow_down", "Freezer", [150, 200, 200, 300]),
    arrow("fridge_up", "arrow_up", "Refrigerator", [80, 620, 130, 720]),
    arrow("fridge_down", "arrow_down", "Refrigerator", [150, 620, 200, 720]),
    en("door_alarm", "Door Alarm", { box_2d: [90, 60, 140, 150] }),
    en("water_filter", "Water Filter", {
      holdSeconds: 3,
      holdFunction: "Reset filter",
      function: "shows water filter status",
      box_2d: [250, 80, 300, 160],
    }),
    en("water", "Water", { function: "dispense water", box_2d: [250, 230, 300, 300] }),
    en("crushed", "Crushed", { function: "dispense crushed ice", box_2d: [250, 350, 300, 420] }),
    en("cubed", "Cubed", { function: "dispense cubed ice", box_2d: [250, 470, 300, 540] }),
    en("light", "Light", {
      function: "turn dispenser light on or off",
      box_2d: [250, 590, 300, 660],
    }),
    en("lock", "Lock Controls", {
      pressMode: "hold",
      holdSeconds: 3,
      holdFunction: "Lock controls",
      function: "lock the controls",
      box_2d: [250, 740, 300, 840],
    }),
  ],
};
export const usFridgeDispenser: PanelMap = fromRawMap(RAW_US_FRIDGE_DISPENSER);
/** The same panel saved before roles and everyday words existed (an old map). */
export const RAW_US_FRIDGE_DISPENSER_OLD: Raw = {
  ...RAW_US_FRIDGE_DISPENSER,
  controls: RAW_US_FRIDGE_DISPENSER.controls.map((x) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { roles, target, aliases, ...rest } = x as RawC & {
      roles?: unknown;
      target?: unknown;
      aliases?: unknown;
    };
    return rest as RawC;
  }),
};
export const usFridgeDispenserOld: PanelMap = fromRawMap(RAW_US_FRIDGE_DISPENSER_OLD);
export const usFridgeDispenserF: PanelMap = fromRawMap({
  ...RAW_US_FRIDGE_DISPENSER,
  display: { currentValue: null, unit: "°F", text: null },
});

/**
 * A dishwasher whose Start has "Hold 3 Sec To Cancel" printed over it (synthetic). The Scan called
 * Start hold-to-use and wrote the hold into its function; pressing still starts it.
 */
export const RAW_US_DISHWASHER_CANCEL: Raw = {
  appliance: "dishwasher",
  display: null,
  controls: [
    c("start", "Start", "Start", {
      language: "English",
      group: "start",
      function: "Starts the cycle or hold to cancel",
      pressMode: "hold",
      holdSeconds: 3,
      holdFunction: "Cancel",
      box_2d: [500, 180, 540, 230],
    }),
    c("cycle_select", "Cycle Select", "Cycle Select", {
      language: "English",
      group: "cycle",
      function: "Selects wash cycle",
      options: ["Heavy", "AutoSense", "Light"],
      printedOptions: ["Heavy", "AutoSense", "Light"],
      box_2d: [500, 730, 535, 775],
    }),
  ],
};

export const zhMicrowave: PanelMap = fromRawMap(RAW_ZH_MICROWAVE);
export const nlDryer: PanelMap = fromRawMap(RAW_NL_DRYER);
export const nlWasher: PanelMap = fromRawMap(RAW_NL_WASHER);
export const thermostat: PanelMap = fromRawMap(RAW_THERMOSTAT);
export const nlDishwasher: PanelMap = fromRawMap(RAW_NL_DISHWASHER);
export const thermostatNav: PanelMap = fromRawMap(RAW_THERMOSTAT_NAV);
export const iconOven: PanelMap = fromRawMap(RAW_ICON_OVEN);
export const arrowFryer: PanelMap = fromRawMap(RAW_ARROW_FRYER);
export const jaWasher: PanelMap = fromRawMap(RAW_JA_WASHER);
export const enNew: PanelMap = fromRawMap(RAW_EN_NEW);
export const zhHeater: PanelMap = fromRawMap(RAW_ZH_HEATER);
export const nlWasherLock: PanelMap = fromRawMap(RAW_NL_WASHER_LOCK);
export const usDishwasherCancel: PanelMap = fromRawMap(RAW_US_DISHWASHER_CANCEL);
