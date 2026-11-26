# Demo notes (checkpoints 5d–5g, 2026-11-25)

Measured in Chrome 157 on a Mac (on-device Gemini Nano, `nano-v4-full`), dev server, the app's own
pipeline (`apps/web/eval/run-photos.ts`), scored by the spike's unchanged scorer plus a hand check.
**Where runs differ, the lowest run is the one to quote.**

## 1. All 17 photos, end to end

For each photo: cloud map → recipes written with **no usual tasks** (so they don't know the test
goal) → the goal asked twice on device (the app's real path, with the stall fallback) and once
online on purpose.

### Accuracy (lowest run first)

| Set (photos)        | On device, 1st ask | On device, 2nd ask | Online on purpose | Spike scorer, strict (1st ask) |
| ------------------- | ------------------ | ------------------ | ----------------- | ------------------------------ |
| Dev (9), 5d         | 7/9                | **6/9**            | 6/9               | 7/9                            |
| Holdout (8), 5d     | **5/8**            | 5/8                | 5/8               | **2/8**                        |
| Holdout (8), 5e run | 6/8                | 6/8                | **4/8**           | 3/8 (icon-name scorer, 5e)     |

**Quote these (lowest runs): on device, dev 6/9 and holdout 5/8 by hand; spike scorer holdout 2/8
(5d, before the icon-name rule) and 3/8 (5e, with it).**

- **Hand check** = the steps reach the expected controls in order, as a person would press them. It is
  higher than the scorer on the holdout set because the new map names icon buttons by their icon
  ("[power icon]", "[gear icon]", "Options") where the answer key uses words ("Power", "Settings",
  "High Temp"). Three holdout answers are right by hand and wrong by the scorer for that reason.
- For the scorer, a dial turn is scored as the position it turns to (the spike's maps listed each
  dial position as its own control). That conversion is in the eval file; the scorer is unchanged.
- **5e icon-name rule:** the scorer now reads an icon label "[power icon]" as "power", so it can
  match the key's "Power" (`iconName` in the eval file; the spike's scorer is still unchanged). In
  the 5e holdout run it **didn't flip any photo**: the washer now matches "Power" but still fails on
  its last step ("[play pause icon]" vs the key's "Start"). The other scorer misses that are right by
  hand: the remote ("[gear icon]" → "[left arrow icon]" vs "Settings" → "Back") and the dryer (the
  dial turns are scored as positions "Normal"/"Medium", the key names the dials). 2/8 → 3/8 is
  run-to-run change, not the rule.
- 5e holdout run, by hand: wrong on the thermostat (down arrow ×2, no system switch, both asks) and the
  angled fridge (no answer, both asks). Online on purpose: 4/8 (dryer and dishwasher "That took too
  long" past the 20 s online limit, plus the same two). In that run, recipes **hit the new limit**
  for 2 photos (washer, dryer: 60 s twice), so they were asked on the map with no recipes, as the app
  now does; both were re-run (recipes 13 s, and 72 s after one retry) to get the asks above. The angled fridge's
  recipes took 107.7 s: the first try hit 60 s, the retry worked.
- Holdout 5/8 counts the dryer-dials photo as a fail: its recipe call got a 503 ("deadline expired")
  in run 1. Re-run, it answered right on device both times (would be 6/8).

What is still wrong (all runs):

| Photo                    | Goal                              | What Panel did                                                             |
| ------------------------ | --------------------------------- | -------------------------------------------------------------------------- |
| Oven (dev)               | bake at 375 degrees               | Bake, then a combined "+ -" control and no Start; the online ask timed out |
| Thermostat (dev)         | turn the heat on and set it to 72 | On device: up arrow ×2, no switch to Heat (online got it right)            |
| Thermostat (holdout)     | switch to heat and set it to 68   | Down arrow ×2, never the system switch                                     |
| Fridge, angled (holdout) | turn on fast freeze               | No answer: the map has no "hold for fast freeze"                           |
| Dryer (dev), 2nd ask     | dry delicates on low heat         | 1st ask right; 2nd ask and the online ask: "That took too long"            |

### Latency

| Step                              | Dev: median / worst | Holdout: median / worst |
| --------------------------------- | ------------------- | ----------------------- |
| Cloud map (highlights)            | 9.8 s / 22.1 s      | 11.4 s / 21.8 s         |
| Recipes (background)              | 26.8 s / 84.7 s     | 20.9 s / 39.5 s         |
| Ask, 1st on a new map (all paths) | 6.9 s / 20.3 s      | 12.7 s / 23.2 s         |
| Ask, 2nd (all paths)              | 7.1 s / 25.4 s      | 18.2 s / 20.7 s         |
| Ask online on purpose             | 9.7 s / 28.2 s      | 5.5 s / 14.0 s          |

- Answers that ran entirely on device in run 1: median **3.3 s**, best 1.1 s, worst 8.9 s (17 asks).
  Re-running the 5 photos that had stalled or errored, every ask ran on device: median **1.3 s**,
  worst 6.8 s.
- One recipe call took **158.6 s** (dryer dials, re-run). **Fixed in 5e:** recipe writing now has a
  60 s limit per call and one retry. If both fail, the panel is saved without recipes ("Panel saved.
  Some answers will be slower until setup finishes"; Ask uses the compose path) and the recipes are
  retried in the background the next time the app opens (`apps/web/test/timeouts.test.ts`,
  `teach.test.tsx`).

### Answer paths (every Ask in 5d and 5e)

| Run                                      | Asks | On device | Online after an on-device stall | Online because on-device wasn't ready | No answer ("That took too long")                                             |
| ---------------------------------------- | ---- | --------- | ------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| 17 photos, run 1 (device path)           | 32   | 17        | 14                              | 0                                     | 1                                                                            |
| 5-photo re-run (device path)             | 10   | 10        | 0                               | 0                                     | 0                                                                            |
| Demo flows, first try (before the fix)   | 15   | 11        | 3                               | 0                                     | 1                                                                            |
| Demo flows after the fix (incl. fridge)  | 34   | 34        | 0                               | 0                                     | 0                                                                            |
| Honesty-beat checks                      | 15   | 15        | 0                               | 0                                     | 0                                                                            |
| 5e fridge checks (fast cool, Fahrenheit) | 10   | 10        | 0                               | 0                                     | 0                                                                            |
| 5e soak test                             | 100  | 98        | 2                               | 0                                     | 0                                                                            |
| 5e holdout run + re-run (device path)    | 16   | 15        | 1                               | 0                                     | 0                                                                            |
| 5e cold starts (first Ask)               | 2    | 1         | 1                               | 0                                     | 0                                                                            |
| Online on purpose (comparison only)      | 21   | —         | —                               | —                                     | 3 (4 online calls ran past 10 s; 1 was then answered by the on-device retry) |

"Online because on-device wasn't ready" was 0 everywhere: Nano was available on this machine the
whole time.

### The on-device stalls

In run 1, 14 of 32 on-device asks stalled past the 10 s limit and were answered online (12–25 s in
total). They came in clusters and stopped after a page reload. What I checked:

- **The abort never reached the device.** The SDK doesn't pass a request's signal to Chrome's
  session, so a timed-out prompt kept generating. Fixed: Panel now puts the signal in the on-device
  create and prompt options (test: `apps/web/test/abort.test.ts`). In Chrome, an aborted prompt
  now rejects in about 300 ms.
- **But neither theory for the clusters held up when tested:** a second prompt answered in 178 ms
  while another was still generating, and 53 sessions left open didn't slow prompts down (0.4–0.9 s).
- **Unknown cause.** Since the fix and a reload: 0 stalls in 49 on-device asks. That is not proof the
  stalls are gone; if they come back, the online fallback answers (labelled), as it did in run 1.
- The online fallback had a 10 s per-call limit in 5d. 4 of 21 online asks ran past it, which is how
  2 stalled Asks ended in "That took too long". **Changed in 5e:** online calls (the fallback, or when
  on-device AI isn't ready) get **20 s per call** (45 s per attempt); on-device calls keep 10 s.

## 2. The three demo flows (saved maps only, 5 runs each, on device)

The dishwasher, microwave and fridge answers use the maps **already saved** on the device. The
fridge had no saved panel, so it was scanned once (front photo, 8.9 s map + 21.5 s recipes) and saved;
all its runs use that saved map.

| Flow                                                               | First try (before fixes)                                                                        | After the fixes                                           |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Microwave: "heat for 1 minute 30 seconds"                          | 5/5, all on device, 1.0–1.5 s                                                                   | **5/5**, all on device, 1.0–1.2 s                         |
| Dishwasher: "run a quick cycle with heat dry"                      | 4/5 right, **1/5 on device**; 3 answered online after a stall (24–28 s), 1 "That took too long" | **5/5**, all on device, 1.4–3.0 s                         |
| Fridge: "fast cool"                                                | **0/5**: showed a raw "{temperature}"                                                           | 5d: **0/5**. 5e, after the hold question: **5/5** (below) |
| Fridge replacement: "switch the temperature display to Fahrenheit" | —                                                                                               | **5/5**, all on device, 0.8–1.2 s (hold °C/°F 3 s)        |
| (also tried) "turn off the fridge sounds"                          | —                                                                                               | 5/5, all on device, 0.8 s (hold the speaker button 3 s)   |

- **5d: fast cool failed because of the map, not the Ask.** Nothing printed says holding the fridge
  button means fast cool, so Panel couldn't know it.
- **5e: the confirm step now asks about hold functions.** For a control with printed hold text, or an
  icon button on a panel that prints a hold time, it asks "What does holding <name> do?" with the
  printed choices plus "Nothing / not sure", and saves the answer. The fridge was re-scanned from the
  front photo through the confirm step with the owner's facts (hold fridge = fast cool, hold freezer =
  fast freeze, hold °C/°F = lock, speaker unknown). **"turn on fast cool": 5/5, all on device,
  0.8–1.3 s** (hold the fridge button 3 s), and 9/9 more in the soak test. **Fast cool is back in the
  demo.**
- Fahrenheit after the re-scan: 5/5 on device, 1.0–1.1 s, now **"press °C/°F"** (5d said "hold
  °C/°F 3 s"; the owner's facts make the hold "lock", so a press switches the units).
- **Bug fixed:** a recipe step "press until {temperature}" with no temperature in the goal showed the
  placeholder to the user. Any unfilled slot now counts as a missing value (the recipe is skipped),
  and never reaches the screen. Unit test + 2 vectors.
- **Dishwasher:** the demo uses the saved map, **not a fresh read**. Across 9 fresh reads of the same
  photo, **2 of 9 merged the two Options buttons** into one (and the merged read wasn't flagged).
  The confirm step ("I found N buttons. Did I miss any?") and the saved corrections cover it, but a
  fresh read on camera could show the merge.
- **The dryer isn't a demo flow:** its answers take **5–9 s** on device (the dial question and the
  timed-dry steps take more calls). Its cycle question is still a good honesty beat.

Honesty beat checks (3 runs each, saved microwave): "make toast" and "wash my dishes" → "This panel
can't do that." 3/3. I could not find a goal that reliably gives "I couldn't work that out"; vague
goals ("cook it for a while") get a reasonable answer instead ("Enter the time… Press Start").

## 3. Why the pipeline, not a raw prompt (the nano-check)

Raw on-device prompt, microwave, "heat for 1 minute 30 seconds": **wrong answer**, 224 ms to first
token, 379 ms total. Nano replied "Start, +30 Sec" three times over, with no Cook Time and Start in
the wrong place.

Panel's pipeline on the same goal and the saved map: **right 5/5** (Cook Time → 1 → 3 → 0 →
Start/Pause), one on-device call each, **1.0–1.2 s warm**. The extra ~0.7 s buys a checked answer:
a saved recipe, the strict JSON schema, numbers only from the goal, and the rules.

## 4. Cold and warm first Ask

| Measure                                                      | Result                                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Warm (model loaded, repeat asks)                             | 0.8–1.2 s                                                               |
| First Ask after a page reload (browser already running)      | 1.2 s and 0.9 s (2 reloads)                                             |
| True cold start: page load → "Ready on this device"          | **26.4 s** (load event 0.34 s; the rest is the model loading)           |
| True cold start: page load → first answer (asked once Ready) | **33.4 s** (Ask clicked 5.4 s after Ready; answered on device in 1.6 s) |
| True cold start, asked before Ready (7.5 s after load)       | **Answered online after a stall, 13.5 s** (21.0 s after load)           |

Cold start = quit Chrome fully, reopen, load the page (no Panel tab restored). Three cold starts were
run; the first two exposed a timing bug (the "ready" mark fired when the model was reported
available, ~0.5–1 s, not when the chip says "Ready on this device"). Fixed; the third run gives the
numbers above. In run 1 the chip turned "Ready on this device" about **29 s** after load. **Quote
26–29 s to Ready.** For the video: open the app and wait for "Ready on this device" before the first
Ask, or the first answer goes online.

## 5. Soak test (5e): 100 on-device asks in a row

Saved maps only, one page, no reloads: the 3 demo flows (microwave 1:30, fridge fast cool, dishwasher
quick + heat dry) and the 8 microwave goals (cook 1:30, cook 30 s, half power 2 min, lock, display
off, reset filter, defrost chicken, make toast), in turn, 100 asks.

| Answer path                           | Count  |
| ------------------------------------- | ------ |
| On device                             | **98** |
| Online after an on-device stall       | 2      |
| Online because on-device wasn't ready | 0      |
| No answer ("That took too long")      | 0      |

- **Stalls: 2**, both the dishwasher (asks #35 and #57), answered online in **33.1 s and 39.5 s**, both
  right.
- **Latency, all 100: p50 2.1 s, p95 8.2 s, worst 39.5 s.** On device only (98): p50 2.0 s, p95
  7.9 s, worst 9.1 s.
- Slower than the 5-run demo checks (1.0–1.2 s): per goal, p50 0.8 s (lock) to 3.2 s (make toast);
  the dishwasher's p50 was **6.1 s**.
- **Every goal gave the same answer every time** (one answer per goal across all its runs; "make
  toast" was "can't do that" 9/9).

## 6. Checkpoint 5f

**Before "Ready on this device", Ask goes straight online.** While on-device AI is loading,
downloadable or missing, Ask uses the online call at once (labelled "Answered online"), with no 10 s
stall first. With "Only answer on this device" on, it shows "Getting ready… about 30 s" instead and
sends nothing. (5e cold start, before this change: an Ask 7.5 s after load took 13.5 s.)

**No on-device AI: a calm note on Home** ("This browser can't run Panel's on-device AI, so answers come
from the cloud. Everything else works the same.") with a short help sheet (Chrome on a computer, the
hardware, the two flags, `chrome://on-device-internals`, "Get on-device AI"). Dismissible; remembered
on the device. On this Mac, Chrome 157 runs on-device AI with **no flags set**; the sheet lists the
flags only as a fallback.

**Recipes in 3 parallel parts** (main programs, settings, extras/hold functions; about 5 each). Each
part has its own 60 s limit and retry, and is **saved as it lands**, so Ask can use it at once. The
panel counts as failed only if all 3 parts fail. Re-run of the 2 holdout photos that hit the limit
in 5e (both had failed 60 s + 60 s):

| Photo  | 5e (one call)     | 5f run 1                         | 5f run 2 (part times)                                |
| ------ | ----------------- | -------------------------------- | ---------------------------------------------------- |
| Washer | Failed (2 × 60 s) | 37.7 s, 10 recipes               | First 5 at **20.8 s**, 7 at 26.7 s, all 10 at 27.7 s |
| Dryer  | Failed (2 × 60 s) | 120.0 s, 5 recipes (1 part hung) | First 5 at **6.4 s**, 6 at 19.6 s; 1 part hung 120 s |

- **The dryer has one part that hangs on both tries, in both runs.** Its other parts' recipes were
  usable from 6.4 s, but the panel stays "writing how-tos" until the hung part times out (120 s).
  Which part hangs isn't recorded yet.
- The answers after recipes: dryer right on device (1.5 s; its online ask hit the 20 s limit). The
  washer answered "**hold** Extra Rinse" in run 2 (run 1 and 5e: "press"); not checked against the
  panel, so not counted either way.

### Live site (deployed 2026-11-25): https://second-look-3ed8c.web.app

| Check                              | Main Chrome (on-device AI)        | Fresh Chrome profile, no flags, no model                                  |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| Status chip / note                 | "Ready on this device"; no note   | "On-device AI is not set up yet"; the "isn't set up yet" note; help opens |
| App Check (reCAPTCHA Enterprise)   | Token exchange 200; map call 200  | Scan and Ask worked (cloud calls need the token)                          |
| CSP errors                         | None from Panel                   | None                                                                      |
| Scan: photo → highlights           | 17.5 s (map call 20.1 s)          | 30.3 s                                                                    |
| Recipes after saving (3 parts)     | 37.6 s                            | 21.1 s                                                                    |
| Ask "cook for 1 minute 30 seconds" | **On device**, 3.5 s then 1.2 s   | **Answered online**, 2.5 s then 4.7 s, right (5 steps)                    |
| Ask "make toast"                   | "can't do that", on device, 1.9 s | "can't do that", online, 5.5 s                                            |

- The fresh profile is on this Mac, whose Chrome can run on-device AI, so it shows the "isn't set up
  yet" note, not "This browser can't run…" (that one is for unsupported browsers; covered by tests).
- **Answer quality, main Chrome:** the live microwave was scanned fresh with the confirm questions
  skipped, and its "cook for 1:30" answer added "Power Level → enter the power level" (7 steps). The
  fresh profile's read of the same photo gave the right 5 steps. The demo uses the saved,
  confirmed map (5 steps, section 2).
- Chrome updated to 158 after the restarts (5d/5e measurements were on 157).

## 7. Checkpoint 5g: unasked setting steps

**Bug (seen live in 5f):** a fresh read with every confirm question skipped answered "cook for 1 minute
30 seconds" with 7 steps: Cook Time → 1 → 3 → 0 → **Power Level → "Enter the power level"** →
Start. The model picked its "cook … at power {power}" recipe, and R2 kept Power Level because the
read gave it no printed options (R2 only counted buttons with options, steppers and mode buttons as
settings).

**Fix (R2):** a plain button in the option, mode or temperature group is a setting too. A setting step
the goal didn't ask for is dropped even when a recipe includes it, together with the "Enter …" step
that belongs to it. It is kept when the goal names it (or one of its options, or a word of its label:
"half **power**" keeps Power Level). A recipe's `required` keeps it only when a person confirmed that
control in the confirm step. Tests: `packages/panel-core/test/fiveg.test.ts`; vectors:
`unaskedSettings`. One older vector changed on purpose ("R2 required setting kept" now uses a
confirmed Level button; unconfirmed, the setting is dropped).

The 8 microwave goals, 2 runs each, on device, on the **same** fresh read (questions skipped), in
main Chrome on the live site:

| Goal                             | Before (5f code)                                                              | After (5g)                                               |
| -------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| cook for 1 minute 30 seconds     | **Wrong 2/2**: 7 steps with Power Level + "Enter the power level" (2.3–3.6 s) | **Right 2/2**: Cook Time → 1 → 3 → 0 → Start (2.5–3.1 s) |
| cook for 30 seconds              | Add 30 Sec, 2/2 (1.3–2.2 s)                                                   | Same, 2/2 (1.3–2.2 s)                                    |
| heat at half power for 2 minutes | Cook Time 2 0 0 → Power Level → 5 → Start, 2/2 (1.5 s)                        | Same (Power Level kept: the goal asks), 2/2 (1.3 s)      |
| lock the controls                | Hold Set Clock 3 s, 2/2 (0.8 s)                                               | Same, 2/2 (0.8 s)                                        |
| turn the display off             | Hold Display On/Off 3 s, 2/2 (2.5 s)                                          | Same, 2/2 (2.5–3.2 s)                                    |
| reset the filter reminder        | Hold Reset Filter 3 s, 2/2 (0.8–1.9 s)                                        | Same, 2/2 (1.8 s)                                        |
| defrost chicken                  | Defrost → "Enter the time" → Start, 2/2 (1.2–1.5 s)                           | Same, 2/2 (1.5 s)                                        |
| make toast                       | "This panel can't do that." 2/2 (1.9 s)                                       | Same, 2/2 (1.8–1.9 s)                                    |

**Not now (owner, 5g):** the dryer's recipe part that hangs on both tries (sections 6 and 8). Left as
is; its other recipes are usable from 6.4 s.

## 8. Foreign-language panels (2026-11-26; NOT part of the holdout numbers above)

Separate from the 17-photo holdout set and never added to it. Goals and expected answers were written
before any run (`tools/foreign-panels/goals.json`).

**The map prompt changed for this** (`label` became `printedText` + `language` + `meaning` + `icon`,
plus `printedOptions` and the display's `text`). The holdout numbers in section 1 were measured with
the old prompt; the 17 holdout photos have **not** been re-read with the new one. The cached holdout
outputs replay unchanged through the new code (`REPLAY=1`, 3/3), and every existing vector is
unchanged, so English panels parse and answer as before, but a fresh read of those photos is still to
be measured.

### Synthetic panels (rendered, no brands)

Two made-up panels drawn by `tools/foreign-panels/render.py` (the images stay git-ignored): a
microwave labelled in Chinese and a top-load washer labelled in Japanese. Each was scanned once on
the web app (local dev server, cloud map), **the Quick check skipped**, recipes written in the
background, then 5 goals asked once each in Chrome. Every answer came from the on-device model.

**Accuracy: 7/10** (microwave 4/5, washer 3/5).

| Panel          | Goal                                 | Right? | Answer (as shown)                                                                                            | Time   |
| -------------- | ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------ | ------ |
| Microwave (zh) | "heat for 1:30"                      | yes    | Press 加热 (Heat) · 1 · 3 · 0 · 开始 (Start)                                                                 | 1.1 s  |
| Microwave (zh) | "defrost"                            | yes    | Press 解冻 (Defrost) · Enter the time on the number pad · 开始 (Start)                                       | 1.2 s  |
| Microwave (zh) | "heat on medium power for 2 minutes" | **no** | 火力 (Power Level) until 中 (Medium) · 开始 (Start): the 2 minutes are missing; composed ("Suggested steps") | 5.8 s  |
| Microwave (zh) | "add 30 seconds"                     | yes    | Press 快速30秒 (Quick 30 Sec)                                                                                | 2.2 s  |
| Microwave (zh) | "make toast"                         | yes    | "This panel can't do that."                                                                                  | 3.7 s  |
| Washer (ja)    | "start a quick wash"                 | yes    | コース (Cycle) until お急ぎ (Speedy) · スタート/一時停止 (Start / Pause)                                     | 1.4 s  |
| Washer (ja)    | "normal wash with 2 rinses"          | **no** | No answer: "That took too long. Try again." (on-device stall, 36.7 s)                                        | 36.7 s |
| Washer (ja)    | "wash a blanket"                     | yes    | コース (Cycle) until 毛布 (Blanket) · スタート/一時停止 (Start / Pause)                                      | 1.1 s  |
| Washer (ja)    | "turn it on"                         | yes    | Press 電源 (Power)                                                                                           | 1.0 s  |
| Washer (ja)    | "spin only for 5 minutes"            | **no** | コース (Cycle) · 脱水 (Spin) until the display shows 3 minutes; composed                                     | 4.1 s  |

What the Scan read (printedText → meaning; options as printed → English). Every control on both
panels was found, one entry per button; the language was detected for each.

| Panel     | printedText         | language | meaning       | Options (printed → English)                                             |
| --------- | ------------------- | -------- | ------------- | ----------------------------------------------------------------------- |
| Microwave | 加热                | Chinese  | Heat          |                                                                         |
| Microwave | 解冻                | Chinese  | Defrost       |                                                                         |
| Microwave | 火力                | Chinese  | Power Level   | 高 / 中 / 低 → High / Medium / Low                                      |
| Microwave | 快速30秒            | Chinese  | Quick 30 Sec  |                                                                         |
| Microwave | 时钟                | Chinese  | Clock         |                                                                         |
| Microwave | 0–9                 | English  | 0–9           | keypad digits                                                           |
| Microwave | 开始                | Chinese  | Start         |                                                                         |
| Microwave | 停止/取消           | Chinese  | Stop/Cancel   |                                                                         |
| Washer    | 電源                | Japanese | Power         |                                                                         |
| Washer    | 予約                | Japanese | Delay Start   |                                                                         |
| Washer    | コース              | Japanese | Cycle         | 標準 / お急ぎ / 毛布 / 手洗い → Standard / Speedy / Blanket / Hand Wash |
| Washer    | すすぎ              | Japanese | Rinse         | 1回 / 2回 → 1 time / 2 times                                            |
| Washer    | 脱水                | Japanese | Spin          | 1分 / 3分 / 5分 → 1 minute / 3 minutes / 5 minutes                      |
| Washer    | スタート / 一時停止 | Japanese | Start / Pause |                                                                         |

Display text: microwave "0:00" (read as 0), washer "35分" (35, unit 分). Map time: 15.5 s
(microwave) and 10.5 s (washer) to the Quick check.

### Microwave (simulated Chinese labels): Simulated foreign-language panel (labels added digitally)

Every place this panel appears (app name and note, video, README, these notes) says
**"Simulated foreign-language panel (labels added digitally)"**. Not a real Chinese appliance, and
not taped: the labels were drawn onto the owner's own Pixel photo
of their microwave (no logo in frame) as printed stickers, one per button, with
`tools/foreign-panels/label_photo.py` (output git-ignored). Digits were left as printed. Scanned on
the Pixel through "Choose a photo instead", Quick check skipped: **29 controls in 25.8 s**, 13
recipes in 34 s. Every labelled button came back with its Chinese printed text, language "Chinese"
and an English meaning (加热 时间 → cook time, 开始 暂停 → start pause, 解冻 重量/时间 → defrost
weight/time, 火力 → power level, 排风扇 → exhaust fan). 2 runs per goal, all on device:

First runs, straight after the scan (2 per goal, all on device):

| Goal          | Path                | Latency     | Answer                                                                                         | Right?                                           |
| ------------- | ------------------- | ----------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| heat for 1:30 | fallback (composed) | 2.77–2.79 s | Press 加热 时间 (cook time) → Enter the time on the number pad → Press 开始 暂停 (start pause) | 0/2 fully: right buttons, digits not spelled out |
| defrost       | fallback (composed) | 0.84–0.87 s | Press 解冻 重量/时间 (defrost weight/time)                                                     | 2/2                                              |
| make toast    | none                | 0.51–0.53 s | "This panel can't do that."                                                                    | 2/2                                              |

Lowest count: **4/6**. Cause (Android only): after a Scan the app kept the panel as it was when
saved, before its recipes were written in the background, so every Ask on that screen composed from
the buttons until the panel was reopened. The web app already used the newest saved copy. Fixed on
Android (unit test). After the fix, a fresh scan of the same photo, asked straight away without
leaving the panel: "heat for 1:30" **3/3** right, "Press 加热 时间 (Cook Time) → 1 → 3 → 0 → Press 开始
暂停 (Start Pause)", saved recipe, on device, 1.99–2.10 s (2 calls: one re-ask). On the saved panel
after reopening: 9/9 right, 0.61–0.66 s. Not part of the holdout set; separate from the synthetic
results above.

#### Hook run (2026-11-26, after the fixes): the panel as it appears in the demo

Named **"Microwave (simulated Chinese labels)"** with the note "Simulated foreign-language panel
(labels added digitally)" under its name (a new optional note field at Save, web and Android).
The image is in the Pixel's gallery (`Pictures/microwave-simulated-chinese-labels.jpg`); Scan →
**Choose photo** (the system photo picker, next to Take photo) → Quick check skipped.

What the scan read (Pixel; the web read matched on the buttons asked about):

| printedText    | meaning             | printedText | meaning          |
| -------------- | ------------------- | ----------- | ---------------- |
| 爆米花         | popcorn             | 显示 开/关  | display on/off   |
| 饮料           | beverage            | 时钟        | clock            |
| 土豆           | potato              | 转盘 开/关  | turntable on/off |
| 再加热         | reheat              | 静音 开/关  | mute on/off      |
| 解冻 重量/时间 | defrost weight/time | 设置        | settings         |
| 取消 关闭      | cancel off          | 滤网复位    | filter reset     |
| 开始 暂停      | start pause         | 照明灯      | light            |
| 加热 时间      | cook time           | 排风扇      | exhaust fan      |
| 定时 开/关     | timer on/off        | 1–9, 0      | digits (English) |
| 加30秒         | add 30 sec          |             |                  |
| 火力           | power level         |             |                  |

All 19 labelled buttons read as language "Chinese". Map: 26.5 s (Pixel), 25.6 s (web); recipes
18.5 s (Pixel, 15).

| Goal          | Pixel (2 runs, all on device)                                                                             | Web, Chrome (1 run, on device)                               |
| ------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| heat for 1:30 | 2/2, saved recipe, 0.97–1.00 s: Press 加热 时间 (cook time) → 1 → 3 → 0 → Press 开始 暂停 (start pause)   | 1/1, saved recipe, 1.0 s, same steps                         |
| defrost       | 2/2, saved recipe, 0.97–0.99 s: Press 解冻 重量/时间 → Enter the time on the number pad → Press 开始 暂停 | 1/1, suggested steps (composed), 2.9 s: Press 解冻 重量/时间 |
| make toast    | 2/2, 1.65–1.73 s (2 calls): "This panel can't do that."                                                   | 1/1, 2.0 s: "This panel can't do that."                      |

**9/9** (Pixel 6/6, web 3/3). "Defrost" gives no amount because the goal gives none; the person
enters the weight or time.

## 9. Europe (real appliances, Dutch labels) (2026-11-26; NOT part of the holdout numbers)

Six real European appliances (dryer, washer, dishwasher, oven, air fryer, thermostat): Dutch labels,
°C, 24-hour clocks. Separate from the holdout set and never added to it. Photos and anything read from
them stay git-ignored; the dryer and dishwasher photos bundled in the judge APK have the badges,
stickers and series names blurred. Each was scanned once on web and once on a Pixel with the Quick
check skipped. Goals and expected answers were set before the runs. No fix was tuned to these photos;
the fixes are general, each with a synthetic test and a shared vector (section "What we fixed").

### Scan

| Appliance  | Controls (web / Pixel) | Pixel scan | What the scan got wrong                                                                                     |
| ---------- | ---------------------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| Dryer      | 3 / 3                  | 8.1 s      | Dial named after its Off position ("Uit"); a group header merged into one printed option; lights not mapped |
| Washer     | 8 / 8                  | 13.9 s     | Dial named "Uit"; the printed "3 sec" spans two buttons but went to one                                     |
| Dishwasher | 14 / 14                | 13.8 s     | "Snel 45°" read as "Snel" (the 45° missed)                                                                  |
| Oven       | 15 / 15                | 19.7 s     | Icon-only buttons tagged "English" with nothing printed (fixed: no language)                                |
| Air fryer  | 6 / 6                  | 10.9 s     | The 8 food-preset icons (keep warm among them) were not mapped; the second look (re-scan) added 0           |
| Thermostat | 3 / 3                  | 13.8 s     | The two blank buttons got guessed meanings ("select left/right option"); flagged as guesses                 |

### Goals, 3 runs each (lowest numbers; Pixel = judge build, web = Chrome with on-device AI)

Second round (same scans; the air fryer re-scanned with the second look). The washer's expected
answer was too narrow: "quick wash at 30 degrees" may use Snel + Mix or Extra snel 15'/30'; both
count. "The 15 minute wash" was added. Before → after is the lowest of the two platforms.

| Goal                                    | Expected                                                 | Before | Pixel (own scan) | Web     | Path, latency                             |
| --------------------------------------- | -------------------------------------------------------- | ------ | ---------------- | ------- | ----------------------------------------- |
| Dryer: "quick dry, 40 minutes"          | Dial to Extra Snel 40' → Start/Stop                      | 3/3    | **3/3**          | **3/3** | On device; Pixel 0.9 s, web 1.7–2.1 s     |
| Dryer: "make toast"                     | "This panel can't do that."                              | 3/3    | **3/3**          | **3/3** | On device; Pixel 0.8 s, web 1.6 s         |
| Washer: "quick wash at 30 degrees"      | Dial to Snel + Mix or Extra snel → °C Temp to 30 → Start | 0/3¹   | **3/3**          | **3/3** | On device; Pixel 0.4–0.5 s, web 1.2–5.8 s |
| Washer: "the 15 minute wash" (new)      | Dial to Extra snel 15'/30' → Start                       | 0/3²   | **3/3**          | **3/3** | On device; Pixel 0.9 s, web 1.6–2.0 s     |
| Dishwasher: "quick wash with extra dry" | Snel → Extra Droog → start                               | 1/3    | **3/3**          | **3/3** | On device; Pixel 2.6 s, web 3.8–4.0 s     |
| Oven: "set a 10 minute timer"           | Timer, then set 10:00                                    | 0/3    | **3/3**          | **3/3** | On device; Pixel 2.0 s, web 2.2–3.2 s     |
| Air fryer: "keep warm"                  | The keep-warm preset                                     | 0/3    | **0/3**          | **0/3** | On device; Pixel 0.7 s, web 2.0 s         |
| Thermostat: "set it to 20 degrees"      | Turn the dial to 20°C (no blank-button guess)            | 0/3    | **3/3**          | **3/3** | On device; Pixel 0.6 s, web 1.2–3.1 s     |

¹ Under the old, narrower expectation. ² Pixel before the fix: "Which cycle should the dial be on?"

Every answer was on device; none went online. Bundled in the judge APK (its own map, from the web
scan, blurred photo): dryer quick dry **3/3**, 0.8–0.9 s. The same file is the web "Try a sample
panel" Dutch dryer: 1.2 s on device in Chrome.

What the answers look like:

- **Washer:** "Turn the dial to Snel + Mix (Quick/Mix)" → "Press °C Temp. (Temperature) until the
  display shows 30°C" → "Press Start Bijvullen"; and "Turn the dial to Extra snel 15'/30'" → Start.
- **Oven:** Pixel "Press on off" → "Press Hourglass" → "Turn the wheel until the display shows
  10:00"; web the same without power; one web run adds "Press start stop" at the end.
- **Thermostat:** "Turn the dial until the display shows 20°C" on both. The earlier Pixel miss was
  not a port difference: on the same map and model output both cores give the same answer. The
  Pixel's scan had grouped the dial as navigation, not temperature; a temperature now goes to the
  panel's only plain dial when the display shows °C.
- **Air fryer:** still the miss. The second look ran on both (web 16.0 s for the whole scan, Pixel
  13.8 s) and the model returned no extra controls, so the Quick check doesn't say "did I miss
  any?". "Keep warm" presses the play/pause/power icon on every run: a wrong answer.

### What we fixed (general; synthetic fixtures, tests, shared vectors, Kotlin in sync)

1. Printed text broken across lines ("Start⏎Stop") is one name, not a translation of itself.
2. A dial named after one of its own positions ("Uit", the Off position), or with nothing printed on
   it, is "the dial": "Turn the dial to Extra Snel 40' (Super Quick 40')". Before: "Turn Uit (Off) to …".
3. A dial is turned, never pressed.
4. Read-aloud: "Turn the dial to Super Quick 40' (the setting marked Extra Snel 40)".
5. A blank button (nothing printed, no icon, unconfirmed) is pressed only when the goal names it.
   Before: the thermostat answers pressed the blank buttons.
6. A temperature in the goal goes on the one temperature button or dial, "until the display shows
   30°C", in the panel's own unit, before Start; never converted. Before: no temperature step.
7. Android lists icons in words ("Press Hourglass"), not "[hourglass icon]".
8. A stated time picks the dial position printed with it ("the 15 minute wash" → Extra snel 15'/30').
9. Any stated value (temperature, time, amount) goes on the ring, dial or arrows for it, in the
   panel's own units: "Turn the ring until the display shows 10:00".
10. Dense or icon-heavy panels get a second Scan look for missed controls, merged without
    duplicates; when it adds any, the Quick check says "I found N controls; did I miss any?".
11. Programme before options before Start, on both platforms; "run …" / "a … wash" ends with Start.
12. Icon-only controls get no language tag.

## 10. Still unreliable

1. On-device stalls (cause unknown; see above): 2 in 100 in the soak, both the dishwasher, 33–40 s.
   The fallback answers online, labelled.
2. Cold start: 26–29 s before "Ready on this device"; until then answers come from the cloud
   (labelled), or "Getting ready… about 30 s" with "Only answer on this device".
3. In 5e, recipe writing hit the 60 s limit twice in a row on 2 of 8 holdout photos. 5f splits it
   into 3 parts (section 6); the washer now finishes in 28–38 s.
4. One dryer recipe part hangs on both tries (120 s before the panel says setup is done; its
   other recipes work from 6.4 s).
5. Hold functions are only known if the person answers the hold question; a fresh read of the angled
   fridge still can't answer "fast freeze".
6. Thermostats: the system switch is missed on device.
7. The dishwasher Options merge (2 of 9 fresh reads).
8. Voice input: install works; recognition is with the owner to confirm.
