# Demo notes (checkpoint 5d, 2026-11-25)

Measured in Chrome 157 on a Mac (on-device Gemini Nano, `nano-v4-full`), dev server, the app's own
pipeline (`apps/web/eval/run-photos.ts`), scored by the spike's unchanged scorer plus a hand check.
**Where runs differ, the lowest run is the one to quote.**

## 1. All 17 photos, end to end

For each photo: cloud map → recipes written with **no usual tasks** (so they don't know the test
goal) → the goal asked twice on device (the app's real path, with the stall fallback) and once
online on purpose.

### Accuracy (lowest run first)

| Set (photos) | On device, 1st ask | On device, 2nd ask | Online on purpose | Spike scorer, strict (1st ask) |
| ------------ | ------------------ | ------------------ | ----------------- | ------------------------------ |
| Dev (9)      | 7/9                | **6/9**            | 6/9               | 7/9                            |
| Holdout (8)  | **5/8**            | 5/8                | 5/8               | **2/8**                        |

- **Hand check** = the steps reach the expected controls in order, as a person would press them. It is
  higher than the scorer on the holdout set because the new map names icon buttons by their icon
  ("[power icon]", "[gear icon]", "Options") where the answer key uses words ("Power", "Settings",
  "High Temp"). Three holdout answers are right by hand and wrong by the scorer for that reason.
- For the scorer, a dial turn is scored as the position it turns to (the spike's maps listed each
  dial position as its own control). That conversion is in the eval file; the scorer is unchanged.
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
- One recipe call took **158.6 s** (dryer dials, re-run). `learnRecipes` has no timeout, so the panel
  shows "writing how-tos" until it returns. Not fixed in 5d.

### Answer paths (every Ask in 5d)

| Run                                     | Asks | On device | Online after an on-device stall | Online because on-device wasn't ready | No answer ("That took too long")                                             |
| --------------------------------------- | ---- | --------- | ------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| 17 photos, run 1 (device path)          | 32   | 17        | 14                              | 0                                     | 1                                                                            |
| 5-photo re-run (device path)            | 10   | 10        | 0                               | 0                                     | 0                                                                            |
| Demo flows, first try (before the fix)  | 15   | 11        | 3                               | 0                                     | 1                                                                            |
| Demo flows after the fix (incl. fridge) | 34   | 34        | 0                               | 0                                     | 0                                                                            |
| Honesty-beat checks                     | 15   | 15        | 0                               | 0                                     | 0                                                                            |
| Online on purpose (comparison only)     | 21   | —         | —                               | —                                     | 3 (4 online calls ran past 10 s; 1 was then answered by the on-device retry) |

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
- The online fallback itself has a 10 s per-call limit. 4 of 21 online asks ran past it, which is how
  2 stalled Asks ended in "That took too long". Possible fix (not done): a longer per-call limit for
  the online fallback only.

## 2. The three demo flows (saved maps only, 5 runs each, on device)

The dishwasher, microwave and fridge answers use the maps **already saved** on the device. The
fridge had no saved panel, so it was taught once (front photo, 8.9 s map + 21.5 s recipes) and saved;
all its runs use that saved map.

| Flow                                                               | First try (before fixes)                                                                        | After the fixes                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Microwave: "heat for 1 minute 30 seconds"                          | 5/5, all on device, 1.0–1.5 s                                                                   | **5/5**, all on device, 1.0–1.2 s                            |
| Dishwasher: "run a quick cycle with heat dry"                      | 4/5 right, **1/5 on device**; 3 answered online after a stall (24–28 s), 1 "That took too long" | **5/5**, all on device, 1.4–3.0 s                            |
| Fridge: "fast cool"                                                | **0/5**: showed a raw "{temperature}"                                                           | **0/5**: says "press" the fridge button (or "can't do that") |
| Fridge replacement: "switch the temperature display to Fahrenheit" | —                                                                                               | **5/5**, all on device, 0.8–1.2 s (hold °C/°F 3 s)           |
| (also tried) "turn off the fridge sounds"                          | —                                                                                               | 5/5, all on device, 0.8 s (hold the speaker button 3 s)      |

- **Fast cool fails because of the map, not the Ask.** The fridge read has five icon buttons and the
  "Hold 3 sec" print, but nothing says holding the fridge button means fast cool, so Panel can't know
  it. **Proposed replacement for the video: "switch the temperature display to Fahrenheit"** (5/5).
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

| Measure                                                            | Result                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------- |
| Warm (model loaded, repeat asks)                                   | 0.8–1.2 s                                             |
| First Ask after a page reload (browser already running)            | 1.2 s and 0.9 s (2 reloads)                           |
| True cold start (quit Chrome → page load → "Ready" → first answer) | **Not measured yet** (on hold at the owner's request) |

## 5. Still unreliable

1. On-device stalls in clusters (cause unknown; see above). The fallback answers online, labelled.
2. The online fallback's 10 s per-call limit (4 of 21 online asks ran past it).
3. Recipes call with no timeout (one took 158.6 s).
4. Hold-only functions (fast cool, fast freeze) aren't in the map, so Panel can't answer them.
5. Thermostats: the system switch is missed on device.
6. The dishwasher Options merge (2 of 9 fresh reads).
7. Voice input: install works; recognition is with the owner to confirm.
