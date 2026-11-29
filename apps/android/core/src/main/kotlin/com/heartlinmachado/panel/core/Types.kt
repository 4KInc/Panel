// Port of packages/panel-core/src/types.ts: panel map, recipe and step types. Pure data.
// Optional TS fields are nullable with a null default; JSON conversion is in Json.kt.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonObject

val KINDS = listOf("button", "toggle", "arrow_up", "arrow_down", "dial", "dial_position", "keypad_digit", "slider")
val GROUPS = listOf(
    "power", "cycle", "option", "temperature", "time", "keypad", "start", "cancel",
    "navigation", "volume", "channel", "mode", "other",
)
/** What part a control plays, from the Scan (see types.ts ROLES): rules check these, not names. */
val ROLES = listOf(
    "start", "cancel", "off", "setsTime", "setsPower", "setsAmount", "addsTime", "hasHold", "dial",
    "programSelector", "optionSelector",
)
val RECIPE_ACTIONS = listOf("press", "hold", "press_until", "enter_time", "enter_number", "set_number", "choose")
val PARAMS = listOf("minutes", "seconds", "power", "temperature", "count", "option")

data class Box(val x: Double, val y: Double, val w: Double, val h: Double)

data class Control(
    val id: String,
    val label: String,
    /** One of [KINDS]. */
    val kind: String,
    /** One of [GROUPS]. */
    val group: String,
    val function: String,
    val box: Box,
    /** "press" | "hold". */
    val pressMode: String = "press",
    val holdSeconds: Double? = null,
    /** What holding does when it differs from pressing ("control lock", "fast freeze"). */
    val holdFunction: String? = null,
    /** Printed options the control steps through or selects. */
    val options: List<String> = emptyList(),
    val isIconOnly: Boolean = false,
    val confidence: Double = 1.0,
    val mergedOrUncertain: Boolean = false,
    /** dial_position: the id of the dial it belongs to. */
    val dial: String? = null,
    /** Set when a person confirmed or renamed it in the confirm step. */
    val confirmed: Boolean? = null,
    /** The person said what holding it does is unknown. */
    val holdUnknown: Boolean? = null,
    /** A status light, not a button: never pressed. */
    val statusLight: Boolean? = null,
    /** Two-button hold: the id of the other button held together with this one. */
    val holdWith: String? = null,
    /** A button that adds time: seconds added per press; null when unknown. */
    val addsSeconds: Double? = null,
    /** TS `addsSeconds: null` (present but unknown) vs absent. */
    val hasAddsSeconds: Boolean = addsSeconds != null,
    /** From a Scan: the text exactly as printed, in any script ("加热"). `label` is the English name. */
    val printedText: String? = null,
    /** From a Scan: the printed text's language, in English words ("Chinese"). */
    val language: String? = null,
    /** From a Scan: a short English meaning ("Heat"). Older maps: the label (see meaningOf). */
    val meaning: String? = null,
    /** From a Scan, icon-only controls: the icon ("snowflake icon"). */
    val icon: String? = null,
    /** From a Scan: `options` exactly as printed, same order, when printed in another language. */
    val printedOptions: List<String>? = null,
    /** From a Scan: the part it plays (see [ROLES]). Null on old maps: a logged word fallback. */
    val roles: List<String>? = null,
    /** From a Scan: what it acts on ("left zone temperature"). */
    val target: String? = null,
    /** From a Scan: 5–10 everyday phrasings a person might use for it. */
    val aliases: List<String>? = null,
    /** From a Scan: the options that mean off, in any language. */
    val offOptions: List<String>? = null,
    /** From a Scan: everyday words for each option. */
    val optionAliases: List<OptionAliases>? = null,
    /** From a Scan: what a person calls it (button, knob, ring, wheel, dial, slider, switch). */
    val noun: String? = null,
)

data class OptionAliases(val option: String, val aliases: List<String>)

data class RecipeStep(
    /** One of [RECIPE_ACTIONS]. */
    val action: String,
    val controlId: String? = null,
    /** set_number: the arrows. */
    val upId: String? = null,
    val downId: String? = null,
    val param: String? = null,
    val seconds: Double? = null,
    /** press_until: the light or word to reach; "{option}" means the filled option. */
    val until: String? = null,
    /** The appliance needs this step even when the person doesn't mention it (kept by R2). */
    val required: Boolean? = null,
)

data class RecipeOption(val label: String, val controlId: String)

data class Recipe(
    val id: String,
    val goal: String,
    val params: List<String>,
    /** For the "option" param: which control each option label means. */
    val options: List<RecipeOption>,
    val steps: List<RecipeStep>,
)

/** `text`: what the display shows, exactly as printed (any script), when the Scan read it. */
data class Display(val currentValue: Double?, val unit: String?, val text: String? = null)

data class PanelMap(
    val appliance: String,
    val display: Display,
    val controls: List<Control>,
    val recipes: List<Recipe>,
    /** From a Scan only, never saved: degrees clockwise the photo must turn to read upright. */
    val upright: Int? = null,
    /** From a Scan only: some controls look cut off at the edge of the photo. */
    val cutOff: Boolean? = null,
    /** From a Scan: the word this appliance uses for its main choices ("program"); "" if none. */
    val programWord: String? = null,
    /** From a Scan: jobs this kind of appliance usually has its own button for. */
    val usualJobs: List<String>? = null,
    /** From a Scan: requests that only say the kind of job, not which program. */
    val genericGoals: List<String>? = null,
    /** Set once the per-control semantics were written for this map. */
    val semantics: Int? = null,
    /** Suggestion chips already in other languages (lang → English chip → text); samples ship them. */
    val chipText: Map<String, Map<String, String>>? = null,
)

/**
 * One step. `action` is press | hold | turn_to | press_until | slide | enter.
 * `seconds` mirrors TS `seconds?: number | null`: [hasSeconds] says whether the field is present
 * (a hold made by code always has it, possibly null).
 */
data class Step(
    val controlId: String,
    val action: String,
    /** press: how many times (default 1). */
    val times: Int? = null,
    val seconds: Double? = null,
    val hasSeconds: Boolean = seconds != null,
    /** press_until: what to reach; turn_to: the position; enter: what to type. */
    val until: String? = null,
    /** press_until with unknown direction: the other arrow. */
    val altId: String? = null,
    /** From a recipe step marked required: R2 never drops it. */
    val required: Boolean? = null,
    /** hold: the other button held together with this one (a two-button hold). */
    val withId: String? = null,
)

/**
 * A partial control (TS `Partial<Control>`) as a JSON object, so present-but-null fields
 * (`holdFunction: null`) and absent ones stay apart exactly as in TS.
 */
typealias ControlPatch = JsonObject

/**
 * Corrections from the confirm step (id-keyed), or saved corrections (label-keyed, with
 * [labels] and [boxes]; TS `SavedCorrections`). Maps keep insertion order.
 */
data class Corrections(
    /** Rename / re-describe a control after a person confirmed what it is. */
    val rename: Map<String, ControlPatch>? = null,
    /** Split one box that covered several buttons into its real buttons. */
    val split: Map<String, List<ControlPatch>>? = null,
    /** Buttons the map missed: each has at least `label` and `box`. */
    val add: List<ControlPatch>? = null,
    /** Not buttons (status lights): left out of the map. */
    val remove: List<String>? = null,
    /** SavedCorrections: the label to show if one goes missing. */
    val labels: Map<String, String>? = null,
    /** SavedCorrections: where each corrected button was on the photo. */
    val boxes: Map<String, Box>? = null,
)
typealias SavedCorrections = Corrections

/** A step the rules dropped instead of guessing, asked back as one short question. */
data class AskQuestion(
    val text: String,
    /** The control the answer sets (a dial). */
    val controlId: String? = null,
    /** The printed positions to offer as tap choices. */
    val choices: List<String>? = null,
    /** A vague goal: tapping a choice asks again with it ([refinedGoal]), instead of adding a step. */
    val refine: Boolean? = null,
)
