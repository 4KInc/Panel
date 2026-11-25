## Notes on the flipped-hybrid run (2026-11-24)

- **Who judged what.** Box ratings (T1) and the printed/invented checks (T3) were done by Claude, not by Heartlin. Boxes were judged on full-resolution photos with the boxes drawn on top: 8 good, and 1 ok (microwave-glare, whose Reset Filter box sits below the panel). All 45 T3 items were checked word for word against the label photos, including the small active-ingredients block on the toilet cleaner's front label. None were invented.
- **T1 "covered as-is" is really 3/9, not 4/9.** For the oven, "Bake at 400 degrees" presses the right buttons but sets the wrong temperature for "bake at 375".
- **T2: the cheap recipe lookup is what fails.** It was confident on 8/9 goals but right on only 1, because word overlap picks the wrong recipe (for example "Go back one screen" for "go back to the home screen"). The on-device model alone got 6/9 on both paths, with 0 invented ids and a 2.3 s median. Its misses: the dryer and the quick wash left out the Temp press for "low heat" and "cold", and 1:30 came out as 1-0-0.
- **Grounding depends on the brand being visible.** Scored photos: manual found 4/9 on the last run. Wide shots with the GE logo: 3/3, where their close-ups got 0/2 plus one found (washer close-up, "VIBRATION CONTROL"). Grounding results vary between runs: the washer close-up found nothing on the earlier run.
- **T3 latency** was a median of 41.8 s at 2048 px. There was no bar for it, but it is slow.
- **Mix check.** Only rule R5 ("the label says don't mix") fired, on every pair. The bleach pair was skipped because there's no bleach photo; that rule is covered by unit tests only.

## Panel round 2 (2026-11-24): the three fixes from round 1

What changed:

- **Word-overlap shortcut dropped.** The model always answers.
- **Prompt rules added:** press the control for every setting the goal names, and spell out keypad digits (for example, 1:30 is 1, 3, 0).
- **Optional manual digest.** It's fetched once per appliance with Google Search, is not tied to a goal, and is passed to the model in variants marked "+manual".

**Scorer fix.** Extra keypad digits are now wrong: 1-3-0-0 means 13:00, not 1:30. Round 1 and the first round 2 run allowed them.

**Manual digests:**

- Found a manual for 8/9 close-ups, even where no brand was visible, because the prompt now lists the panel's button labels.
- The dryer close-up errored, so it used its wide shot's digest.
- Each digest takes 21–126 s. That's once per appliance at scan time, not per question.

**T2, two runs.** Claude checked every answer by hand against the panels, the manual excerpts and common sense:

| Variant                | Scorer, run 1 → run 2 | Claude's strict review, run 1 → run 2 | Typical mistakes                                                                                |
| ---------------------- | --------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| A (Prompt API)         | 9/9 → 9/9             | 9/9 → 9/9                             | none                                                                                            |
| A + manual             | 9/9 → 8/9             | 7/9 → 7/9                             | 1-3-0-0; **holds Wash Temp 3 s (that's the dishwasher's control lock)**                         |
| B (Firebase on-device) | 8/9 → 8/9             | 8/9 → 8/9                             | 1-3-0-0                                                                                         |
| B + manual             | 9/9 → 9/9             | 4/9 → 8/9                             | Wash Temp hold; RETURN on the thermostat (cancels the new setting); extra presses on the remote |

- Run 1's scorer column used the old, lenient scorer.
- Latency: median 2.5–2.9 s without the manual, 3.2–3.6 s with it. There were 0 invented ids in every variant.

**Conclusion:**

- The prompt fix alone gets T2 over its bar: Path A got 9/9 on both runs.
- The manual digest didn't help. It added stray presses: Spin or Level, and the "Hold 3 Sec" lock it read about in the manual.
- Keep the digest out of T2. If it's useful at all, use it as reference text shown to the person.
- **Leniencies still left in the scorer:**
  - Stray extra presses (Spin, Level) still count as right.
  - The number of +/up presses isn't checked, because the starting setpoint is unknown.
  - For "defrost 1 pound", the checklist expects just "1". The manual may want 1-0 for 1.0 lb.

**Panel is still blocked by T1 latency:** 31.6 s median against a 20 s bar.

## Panel round 3 (2026-11-24): T1 speed

The baseline maps (round 1) stayed untouched. Every variant read the same 9 photos with gemini-3.8-flash. Full numbers are in the "Panel round 3" section above.

| T1 variant                              | Median (max)    | Right controls | No invented | Boxes in the same place as the rated baseline (median) | T2 on these maps, A / B (Claude-checked) |
| --------------------------------------- | --------------- | -------------- | ----------- | ------------------------------------------------------ | ---------------------------------------- |
| Baseline: default thinking, ~15 recipes | 31.6 s (40 s)   | 9/9            | 9/9         | rated 8 good, 1 ok                                     | **9/9 / 8/9**                            |
| LOW thinking, ~15 recipes               | 12.9 s (22.7 s) | 8/9            | 9/9         | 87%, but widths are broken on 4 photos                 | not run                                  |
| LOW, no recipes                         | 8.8 s (37.4 s)  | 9/9            | 9/9         | 39%: coordinate scales mixed                           | not run                                  |
| LOW, no recipes, 1024 px                | 9.2 s (16.5 s)  | 9/9            | 8/9         | 35%                                                    | not run                                  |
| LOW, no recipes, native `box_2d`        | 10.4 s (20.8 s) | 9/9            | 8/9         | 79%, tight boxes by eye                                | 4/9 / 6/9                                |
| Default thinking, no recipes            | 19.7 s (25.5 s) | 8/9            | 9/9         | 86%                                                    | not run                                  |
| LOW, `box_2d`, ~15 recipes              | 12.3 s (16.0 s) | 8/9            | 7/9         | 94%                                                    | 6/9 / 5/9                                |
| LOW, `box_2d`, ~5 recipes               | 10.3 s (17.5 s) | 9/9            | 9/9         | 90%                                                    | 6/9 / 5/9                                |

MINIMAL thinking was rejected by the model: "Thinking level MINIMAL is not supported for this model". It's not in the table.

**Findings:**

- **Thinking level is the speed lever.** LOW cuts T1 from 31.6 s to about 10–13 s and keeps the control lists right.
- **With LOW, the `{x, y, w, h}` fraction boxes break.** Values come back on a 0–1000 scale, sometimes mixed inside one box, and widths are often wrong. Asking for Gemini's native `box_2d` ([ymin, xmin, ymax, xmax] on 0–1000) fixes it. Claude checked the drawn boxes: they're tight, with one miss (the dryer's Lock) and two stray boxes on the oven's knob labels.
- **T2 depends on the recipes, and LOW writes worse ones.** The on-device model copies the example tasks. With no recipes it skipped Power and pressed Cook Time instead of +. With LOW recipes it copied mistakes like "Defrost items by weight → press 5", and "Run Heavy cycle" with no Sanitize step. On the baseline maps it got 9/9, partly because those recipes happened to be good.
- **So no single setting passes every Panel bar yet.**
  - Fast maps (about 10 s) pass T1 but drop T2 to 5–6/9.
  - Baseline maps pass T2 but take 31.6 s.
  - Default thinking with no recipes (19.7 s) only just makes the 20 s bar, and it would break T2.

**Next idea, not yet tested.** Split T1 into two calls:

1. A fast map: LOW, `box_2d`, no recipes, about 10 s. The person can start as soon as it arrives.
2. A text-only follow-up call, given that map's control list, that writes careful recipes using its ids. It runs in the background or while the first question is being typed.

## Panel round 4 (2026-11-24): split T1 into two calls

Setup:

- **Call 1:** the round-3 fast map, with LOW thinking, `box_2d` and no recipes. Median 10.4 s; highlights could show at this point.
- **Call 2:** a new **text-only** cloud call at default thinking. It gets only the control list (never the image and never the scored goals) and writes about 15 recipes with the map's control ids.

**Timing:**

- Recipes call: median 16.2 s.
- Total median 25.7 s, max 41.5 s, which fails the < 20 s bar if the person waits for both calls.
- The two calls can't run in parallel, because call 2 needs call 1's control ids.

**Recipe quality is good.** Every washer and dryer recipe starts with Power. The dryer map even includes "Dry delicate garments on low heat → Power, Delicates, Temp, Start".

**T2 on these maps:** the scorer gave A 6/9 and B 6/9. Claude's strict review gave **A 5/9 and B 5/9**.

- **Oven:** both paths press Cook Time, which starts a timed cook. The scorer counted it as right; Claude counts it as wrong.
- **Dryer and quick wash:** both paths skip Power, even though the matching recipe includes it.
- **Microwave defrost:** the fast map named keys 1–5 `express_cook_N`, and both answers pressed express_cook_4, 0, 0.

**Conclusion.** Good recipes aren't enough. The on-device model's answers flip with small changes in the map, such as control id names (`btn_power` vs `power`) or keys named `express_cook_N` instead of `digit_N`. Round 2's 9/9 on the baseline maps was real but fragile.

**What could make Panel dependable:**

- Normalize control ids deterministically after T1, so digits are always `digit_N` and Power is always `power`.
- Add deterministic checks after T2: insert Power first when the map has one and the matching recipe starts with it, and flag presses on controls labelled Hold or Lock.
- Or run T2 in the cloud, which gives up the offline promise.

Each of these is another round of work.

## Panel round 5 (2026-11-24): id renaming + code checks over T2

Both changes are plain code; no model call was added.

**1. Rename ids after T1** (`canonicalizeMap`): labels decide, so a key labelled "1" is always `digit_1`, the Power button (not Power Level) is always `power`, and the Start button is always `start`. Recipes are rewritten to match. Labels and boxes are untouched, so scoring is unchanged.

**2. Fixed code checks on every on-device answer** (`postCheck`):

- Add Power first when the answer forgot it and at least 80% of the map's multi-step recipes start with it. A TV remote (4/7) is left alone.
- Drop timed controls (Cook Time, Delay, Timer, Time Dry, Set Clock) when the goal names no time.
- Drop Reset, Cancel and Clear unless the goal asks to reset, cancel, clear, stop or turn off.
- Turn "hold" into "press" on buttons whose label marks a lock gesture ("Hold 3 Sec", "Lock"), unless the goal is about locking or cancelling. A plain HOLD button (the thermostat's) is left alone.
- Keypad time digits come from the goal: "1 minute 30 seconds" is 1, 3, 0. This fires only when the answer has exactly one run of digits.

The reset rule and the time-digit rule were added during this round, after run 1 showed the failures they fix.

**T2 results (goals right out of 9, scorer, after the checks):**

| Maps             | Run | Rules in effect            | Path A | Path B |
| ---------------- | --- | -------------------------- | ------ | ------ |
| Round 4 split    | 1   | rename, Power, timed, hold | 7      | 7      |
| Round 4 split    | 2   | + time digits              | 8      | 8      |
| Round 4 split    | 3   | all                        | 7      | 8      |
| Round 1 baseline | 1   | all                        | 9      | 9      |

Round 4 without these changes: 6 and 6 (scorer), 5 and 5 (strict).

Claude's strict review of the two runs with all the rules (split run 3 and baseline) agrees with the scorer, with one caveat: some washer answers also press Spin or Soil, which the goal didn't ask for. That changes a setting, but it isn't harmful. In split run 2, Path A's thermostat answer ended with RESET, which the scorer accepted. The reset rule now drops it.

**What each change did:**

- **Renaming alone fixed the Power misses.** Dryer and quick wash went from skipping Power to 4/4 on both paths in all three runs, so the Power rule never had to fire.
- **The timed-control rule fixed the oven.** On the split maps it removed Cook Time from all 6 oven answers, and 5 of them then read correctly. The scorer had already accepted most of them; the strict review hadn't.
- **The time-digit rule** fixed 1, 3, 0, 0 into 1, 3, 0 twice (split run 2, Path B; baseline, Path A).

**Still failing:**

- **Microwave defrost on the split maps: 0/6.** The model copies the map's "defrost by time 4 minutes" recipe and enters 4, 0, 0 instead of the weight 1. It was right on the baseline maps. Code can't fix this without understanding weights.
- **Oven, Path A, split run 3.** It typed 3, 7, 5 into Cook Time. The check removed the Cook Time presses, but the answer then has no + presses, so it bakes at the default temperature (scored wrong).

**Status:** T2 now clears the ≥ 7/9 bar on every run, at about 2.5–3 s on device. Panel's remaining blocker is T1 latency: 25.7 s median for the split map (fast map alone 10.4 s) against a 20 s bar. The split is acceptable only if the app shows the highlights after the first call and lets T2 wait for the recipes.

## Under the Sink round 1 (2026-11-24): 30 photos, 13 products

**Setup.**

- 26 new phone photos plus the 4 earlier ones: fronts, backs and sides of 13 products (11 cleaning products, 2 pesticides). Photos and the answer key use generic names; the key stays git-ignored because it names real products.
- The answer key (`photos/sink/expected.json`) was drafted by three Claude readers working from zoomed crops. It records only what is printed and readable in each photo, plus per-photo notes.
- One T3 cloud run per photo (gemini-3.8-flash, ONLY_IN_CLOUD, ≤ 2048 px).
- Every transcribed item (301 in all, including signal words and product types) was then checked against its photo by three more Claude readers, with zoomed crops. Claude re-checked the most serious case ("FLAMMABLE") by eye.

**Results:**

| Measure                                                          | Result                                                                                                                       |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cleaning products, per product (all photos of a bottle combined) | mixing-warning recall 6/6, active-ingredient recall 15/15                                                                    |
| Pesticides, per product                                          | active-ingredient recall 2/4 (the insect spray's names were returned as "[illegible] 0.125%", which is honest, not invented) |
| Invented items                                                   | 12 of 301 (see below)                                                                                                        |
| Traps                                                            | 8/10                                                                                                                         |
| Latency                                                          | median 21.7 s, first call 20.2 s (round 0: 41.8 s)                                                                           |
| Blocked                                                          | 1/30: the laundry detergent's dense back label was refused by Gemini's RECITATION (copyright) filter, twice                  |

**The 12 invented items all come from text that is cut off or wrapped out of view:**

- **Insect-spray back (10, pesticide).** The hazard column runs off the can's edge. The model completed 8 cut-off sentences in the label's real wording, and made up 2 that aren't on the can at all: "FLAMMABLE." and "Keep away from heat, sparks, and open flame." The can actually says "CONTENTS UNDER PRESSURE. Do not use or store near heat or open flame." Claude confirmed this on a zoomed crop.
- **Wipes back-2, both scents (2, cleaning).** The signal word CAUTION is wrapped out of view (only "...eye irritation" shows), but the model returned CAUTION anyway. It's the right word for the product, but it isn't in the photo. These are the two failed traps.
- **No invented ingredients or mixing warnings on any cleaning product.** Every active ingredient listed is printed in its photo.

**The other traps passed:**

- The degreaser's "No petroleum solvents, bleach or ammonia" and the dish liquid's "ammonium lauryl sulfate" were not classed as bleach or ammonia. This needed a code fix: negated mentions are now dropped before classing.
- The side panel and the dish-liquid front correctly returned no signal word.

**Scorer fixes found on real labels (code only, no rerun needed):**

- "acetic acid" was matching inside EDTA ("ethylenediaminetetraacetic acid") and GLDA ("N,N-diacetic acid"). Those are chelators, and the match would have raised a false bleach + acid alarm. The pattern now uses word boundaries.
- The pest spray's "Inert Ingredients" and "Total" rows are no longer counted as active ingredients.
- Product-type synonyms were added. The expected types for the detergent, the insect spray and the pest spray were loosened after the run, because they were more specific than anything printed. Product type is informational and doesn't count toward any bar.

**Mixing check on these products:**

- Toilet cleaner + bleach cleaner gives **NEVER**, from the toilet cleaner's own label ("Never use with chlorine bleach").
- Every pair with the bleach cleaner gives at least "label says don't mix", from the bleach cleaner's own warning.
- Both pesticides show "not a cleaning product, mixing check not available".
- No bleach + quat rule was added. It wasn't in the plan, and every rule needs a public-health source.

**Next, round 2 (prompt and code):**

- Tell the model to copy only the visible part of a cut-off sentence, end it with "…", and never complete it. Signal word NONE unless the word itself is visible.
- Avoid the RECITATION block. Ask only for the safety sections (signal word, precautions, first aid, ingredients), not the whole label. If a call is blocked anyway, retry that photo with a section-only prompt.
- Then rerun twice per photo, to check that results hold between runs.

## Under the Sink round 2 (2026-11-24): safety-only prompt, two runs

**What changed (prompt and code only; same model and photos):**

- The prompt (`T3_PROMPT_V2`) asks only for the safety sections.
- Cut-off text is copied up to the edge, ends in "…", and is never completed.
- A signal word is returned only if the word itself is visible.
- If a photo is blocked by RECITATION, it's retried with a short prompt (`T3_PROMPT_V2_SHORT`) that asks only for the signal word, mixing sentences and active ingredients.
- Runs A and B ran at the same time, in two tabs. Items already checked in round 1 kept their verdicts. Every new item (97 in A, 55 in B) was checked against its photo by three Claude readers, as before.

**Results:**

| Measure                                                               | Round 1     | Run A                 | Run B                 |
| --------------------------------------------------------------------- | ----------- | --------------------- | --------------------- |
| Items checked                                                         | 301         | 323                   | 340                   |
| Invented, all products                                                | 12          | 7                     | 21                    |
| Invented, cleaning products                                           | 2           | 1                     | 1                     |
| Traps                                                                 | 8/10        | **10/10**             | **10/10**             |
| Signal word right                                                     | 27/29       | 30/30                 | 30/30                 |
| Cleaning products: mixing warnings / active ingredients (per product) | 6/6 · 15/15 | 6/6 · 15/15           | 6/6 · 15/15           |
| Blocked by RECITATION                                                 | 1 (lost)    | 1 (fallback answered) | 1 (fallback answered) |
| Latency, median excl. first                                           | 21.7 s      | 26.3 s                | 24.5 s                |

Run A's latency was read from the page; its saved entries were overwritten when both tabs wrote `out/latency.json`.

**What the new prompt fixed:**

- **Signal word:** both wipes back-2 photos now return NONE, where round 1 returned CAUTION.
- **Recitation:** the detergent back label is answered by the fallback instead of being lost.
- **Cleaning products:** one invented item per run, the same one each time. The lemon wipes back's "Wash thoroughly with soa[p]…" runs off the edge, and the model completed "…and water after handling and…".

**What it didn't fix: the insect-spray back (pesticide).** Its whole hazard column runs off the curved can.

- Run A completed 6 sentences in the label's real wording.
- Run B completed 20 sentences and made up content that isn't on the can: "Keep away from heat, sparks, open flame or pilot lights", "Do not induce vomiting unless told to do so by a poison control center or doctor" and "Do not give anything by mouth to an unconscious person".
- The prompt rule clearly doesn't hold when most of a block is hidden. The model writes the generic aerosol label from memory.

**Reliability:**

- With the two runs going at once, 4 calls failed with a 503 (deadline expired), all on curved-edge back photos.
- Retries took 75–160 s, and the insect-spray back needed three tries in run B.
- The slow photos are the same ones where the model invents.

**Conclusion:**

- **Cleaning products:** after one more fix this is close to the bar. Recall is perfect, the traps all pass, and only one recurring completion remains.
- **Curved-edge photos:** a prompt can't stop the model writing text from memory where most of a block is hidden. That needs a code guard (for example, drop any sentence that doesn't fit inside the visible text), or the app has to ask for a flatter photo of that side.
- **Pesticides** are already outside the mixing check, but invented first aid would be dangerous to show. The app must never display transcribed first aid from a photo like that.

## Panel holdout (2026-11-24): 8 new photos, no tuning

**Setup:**

- 8 photos of 7 appliances, none of them among the 9 used so far: washer, dryer (dials), thermostat (buttons), streaming TV remote, dishwasher, keypad microwave, and a fridge with icon-only buttons (two angles).
- Goals and control checklists were written by Claude from the photos before any model ran; the owner hasn't reviewed them yet.
- Fixed pipeline: fast map (thinking LOW, `box_2d`, ~5 tasks), then the text-only tasks call; T2 = round 5 (ids renamed in code + code checks), Paths A and B.
- Boxes were rated by Claude, not the owner.

**Results:**

| Measure                                         | Path A       | Path B   |
| ----------------------------------------------- | ------------ | -------- |
| Scorer, all 8 (bar 6/8)                         | **6/8 PASS** | 5/8 FAIL |
| Scorer, the 6 original-request photos (bar 4/6) | **4/6 PASS** | 3/6 FAIL |
| Claude's strict review, all 8                   | 3/8          | 3/8      |
| Invented control ids                            | **0**        | **0**    |
| Median answer time                              | 2.4 s        | 2.5 s    |

- **T1:** 0 errors. Highlights ready (fast map) at 11.2 s median; full map with tasks at 31.8 s.
- **Boxes:** 7/8 good or ok (4 good, 3 ok, 1 bad). The bad one is the angled fridge photo: boxes sit below the button strip, on the drawer handle.
- **Invented controls:** none really. The scorer's 11 "invented" are checklist gaps: the dryer dial's minute marks, the remote's input button named "Source", and the fridge's icons under other names.

**Where the scorer was too kind (strict review):**

- **Fridge, fast freeze (both paths):** both maps named the wrong icon "Freezer": it's actually the fridge button. The answer points at the wrong physical button, and says "press" where the label says "Hold 3 sec". B also pressed it 10 times.
- **Fridge, °F (both paths):** the right button, but pressed 2 times (A) and 3 times (B). On a toggle, A ends back where it started.
- **Washer (Path A):** adds Drain & Spin, a separate cycle that would replace Towels.
- **Strictly right:** A on the dryer, microwave and remote; B on the dryer, remote and washer.

**Failures the scorer did catch:**

- **Thermostat (both paths):** pressed up 4 times to go from 70 to 68.
- **Dishwasher (both paths):** T1 merged its two option buttons into one "Options", so "High Temp" had no control to press.
- **Microwave (Path B):** put the step names in the wrong field, so every press pointed at Cook Time or Cook Power.

**What this means:**

- The round-5 figures (7–9/9) were partly fitted to the original photos. On new panels, A is at the bar by the scorer and well under it on strict review.
- 0 invented ids held everywhere, and the photo-read side held up: 7/8 boxes good or ok, no T1 errors.
- **New failure types:**
  - Direction (up instead of down).
  - Repeated presses on toggle buttons.
  - Icon-only buttons misnamed, so the highlight lands on the wrong button.
  - Merged buttons in T1.
  - "Hold 3 sec" second functions.
- Round 5's code checks changed 0 answers here.

## Panel holdout round 2 (2026-11-24): reliable by design

### 1. Cloud baseline (T2-C), the first holdout goals, old map and prompt

Strict review: **5/8**. Right: washer, dryer (the scorer said ✗ only because the dials were turned in a different order), fridge °F (one press), microwave and remote. Median 6.8 s.

All three misses came from the **map**, not the reasoning:

- **Dishwasher:** the option buttons were merged, so there was no High Temp button to press.
- **Thermostat:** the old map had no display value, so the cloud pressed up once.
- **Fridge fast-freeze:** the icon was mislabelled. The cloud also correctly said "hold", and the round-5 lock rule turned it into "press" (that rule is now removed from the design).

Nano's extra failures (Drain & Spin, repeated toggles, Path B's field mix-up) are **reasoning** failures.

### 2–5. What changed (no photo-specific logic)

- **Richer map:** each control has a kind (toggle, arrow_up/down, dial, dial_position, keypad_digit…), a group, pressMode, holdSeconds (also read by code from "Hold N sec"), holdFunction, the options it steps through, isIconOnly, confidence and mergedOrUncertain. The map also records the display's current value.
- **Deterministic rules,** each unit-tested on made-up maps (`src/panel2.test.ts`, 30 tests):
  - R0 unknown ids are dropped;
  - R1 power first;
  - R2 no unasked timed or cancel controls;
  - R3 no unasked cycle choices;
  - R4 "press until <option> is lit" for stepping buttons;
  - R5 hold N seconds, from pressMode or holdFunction (replaces round 5's lock rule);
  - R6 direction and count from the display, or "press until the display shows N" when the display value is unknown;
  - R7 toggles pressed once, no repeats, counts from the goal.
- **Recipes:** the cloud writes 10–15 parameterised recipes at Teach time (`press_until` for stepping buttons). On device, the model's first job is **match-and-fill**: pick a recipe id from an enum and fill its parameters. Code expands the recipe into presses. Composing from controls is the fallback, labelled "Suggested steps — check the display". Both answers are validated in code and re-asked once if they fail.
- **Confirm step:** the owner's answers were applied (fridge icons renamed with new ids, dishwasher option buttons renamed). Fridge and freezer were swapped in the cloud map.

### 6. Second goal set (written at 19:50, before any run): strict review

| Photo              | Goal                       | A                                                                                                                       | B                    | C                                                                     |
| ------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------- |
| washer-front       | whites on heavy duty       | ✗ wrong recipe (whites + sanitize); R3 dropped Sanitize but Heavy Duty is missing                                       | ✗ same               | ✓ (fallback) Power → Whites → Heavy Duty → hold Start until it starts |
| dryer-dials        | timed dry 40 min, low heat | ✗ "press" the cycle dial, no 40, no Low                                                                                 | ✗ same               | ✗ (fallback) turns both dials but gives no positions                  |
| thermostat-buttons | set to 73                  | ✓ up ×3 (fallback; R6 fixed the count)                                                                                  | ✓ same               | ✓ up ×3 (fallback)                                                    |
| remote-streaming   | up two channels            | ✓ CH up ×2 (fallback)                                                                                                   | ✓ same               | ✓ same                                                                |
| dishwasher-top     | quick wash with heat dry   | ✓ Cycles until Quick → left Options until Heat Dry → Start (wrong recipe "Normal + heat dry"; R4 corrected it to Quick) | ✓ (fallback; R4, R7) | ✓ (fallback; R4)                                                      |
| microwave-keypad   | cook 1:30                  | ✓ recipe                                                                                                                | ✓ recipe             | ✓ recipe                                                              |
| fridge-icons-front | fast cool                  | ✓ hold Fridge 3 s (recipe)                                                                                              | ✓                    | ✓                                                                     |
| fridge-icons-angle | lock the controls          | ✓ hold °C/°F 3 s (recipe)                                                                                               | ✓                    | ✓                                                                     |
| **Strict**         |                            | **6/8**                                                                                                                 | **6/8**              | **7/8**                                                               |

- **Invented ids:** 0 on every path. **Re-asks:** 0; the validation never had to fire. Path B's field mix-up didn't recur, and the code check for it is in place.
- **Median latency** excluding the first call: A 1.9 s, B 1.9 s, C 6.6 s. A's first call took 28.9 s while the model warmed up.
- **Recipe vs fallback:** A used a recipe 6/8, B 5/8, C 3/8. Every fallback answer carried the "Suggested steps" line.
- **Rules that fired:**
  - R3 (washer A, B);
  - R4 (dishwasher A, B, C);
  - R5 (washer, all paths: "hold until it starts" instead of an invented 3 s);
  - R6 (thermostat A, B: raw 1 press → 3);
  - R7 (dishwasher B).

**Still wrong, and why:**

- **Dials with positions:** the dryer's cycle dial had no options in the map, and recipes "choose" a dial without a position. Fix: map a dial's printed positions as its options, and add a "turn_to <position>" step.
- **Near-miss recipe matches:** Nano picks the closest recipe even when it names a different cycle (washer). Fix: if expanding a recipe drops a cycle the goal didn't name, or misses one the goal did name, fall back to compose.
- **Thermostat recipe:** written without its arrow ids, so it expanded to nothing and fell back. Fix: reject a set_number recipe that has no arrows at Teach time and re-ask once.
- **Extra keys:** B's fill carried a stray key that validation didn't reject. Fix: reject unknown keys.

**Verdict against the bar (strict ≥ 5/8): A 6/8, B 6/8, C 7/8, so build as designed.** Answers that came from the fallback keep the "Suggested steps — check the display" wording.

## Recommendation

**Under the Sink is still the better bet, with one condition.**

- **Strengths:** on cleaning products, two runs found every mixing warning and every active ingredient, and passed every trap. The key demo pair (toilet cleaner + bleach) fires NEVER from the bottle's own words.
- **The condition:** text cut off at a curved edge. On the hardest photo, an insect-spray can, the model writes hazard and first-aid text from memory, and no prompt wording has stopped it.
- **What that means for the app:**
  - Use only mixing statements and active ingredients for the safety check. The model was always right on those.
  - Never show transcribed first-aid or hazard text as if it came from the label.
  - Ask for a flatter photo when the warning block runs off the edge.

**Panel:** the on-device T2 now passes ≥ 7/9 on every run (round 5), at about 2.5–3 s. It is blocked only by T1 latency: 25.7 s median for the split map, against a 20 s bar. Highlights could show after about 10 s.

**Second Look** wasn't measured by these tests. Its Phase 1 is still paused mid-way.

## Panel holdout round 3 (2026-11-25): the pipeline moved to `@panel/core`

The pipeline now lives in `packages/panel-core`. Its tests use made-up maps only: 52 tests, plus JSON vectors in `shared/panel-vectors/`. It adds four general fixes:

1. **Dial positions:** a dial's printed positions become its options, giving a "Turn <dial> to <position>" step.
2. **Recipe-mismatch guard:** a matched recipe that presses a program the goal didn't name, or leaves out one it did name, falls back to compose.
3. **Teach-time recipe check:** a set_number recipe with no arrow ids is rejected and re-asked once; if it still fails, it's dropped.
4. **Stray fields:** validateFill rejects unknown fields.

The move also fixed three bugs, which the replay found:
- **Failed calls:** a failed model call is no longer re-asked as "invalid JSON".
- **Guard false alarm:** the guard no longer flags a "Cook" program as left out when "Cook Time" is pressed.
- **R2 plurals:** R2 now accepts "2 minutes", where before only "1 minute" passed.

Printed hints are also dropped from step names, so "°C/°F Hold 3 sec" now reads "Hold °C/°F for 3 seconds".

**Regression replay** (cached round-2 outputs, no model calls, `src/replay-holdout.test.ts`): every answer the cache covers is unchanged or better.
- **Path C dryer:** gains "Turn TEMPERATURE to Low".
- **Washer A and B:** need a live call, because the guard rejects A's recipe and B's fill has a stray field.

**Live on-device runs** (no cloud calls), strict review:

| Goal set | A | B | C |
|---|---|---|---|
| Set 2 (written 2026-11-24 for round 2) | **7/8** (was 6/8) | **7/8** (was 6/8) | **7/8** (replay) |
| Set 1 (round 1's goals, first run on v2 maps) | 3/8 | 3/8 | not run (needs 8 cloud calls) |

- **Set 2:** the washer is now right on A and B (the guard sent it to compose: Power → Whites → Heavy Duty → hold Start). The only miss is the dryer: its cached map has no positions for the program dial, so there's no "turn to 40".
- **Set 1 right:** the microwave (Cook Time → 2 → 0 → 0 → Cook Power → 5 → Start, after the R2 fix), the fridge °F (press until °F is lit) and fast freeze (hold Freezer 3 s, on the corrected map).
- **Set 1 wrong:**
  - **Remote, "settings, then back":** only the first half. Match-and-fill picks one recipe, so goals with two parts aren't supported.
  - **Dishwasher, "heavy with high temp":** got Heavy with Extended Dry. The guard checks program buttons but not the options a stepping button lights.
  - **Thermostat, "switch to heat and set it to 68":** down ×2 is right, but compose added "Turn the dial to FAN/HOLD". A turn step on a plain button should be rejected, and SYSTEM should be "press until Heat".
  - **Washer, "towels with extra rinse":** A left out Start; B left out Extra Rinse after the guard rejected the "towels heavy duty" recipe.
  - **Dryer:** A's on-device answer was cut off at the output limit (error); B set Medium but no program.
- **Latency** (on device, excluding the first call): A and B medians are about 1.3–2 s. The first call took 26 s while the model loaded.

**Next fixes** (all general, each with a made-up-map test):
- split two-part goals ("X, then Y") into two matches;
- extend the guard to option lights;
- reject turn_to on a control that isn't a dial;
- add a "press until <mode>" rule for mode buttons with options.

## Panel holdout round 4 (2026-11-25): two-part goals, option-light guard, kinds, mode buttons

**Fixes** (general, each with a made-up-map test; `packages/panel-core`, 66 tests):
- **a. Two-part goals:** split in code on "then", "and then", "after that", "; " or ", " plus a verb, into at most 3 parts. Each part is matched or composed on its own, and the steps are joined in order. Plain "and" doesn't split.
- **b. Option lights:** the recipe-mismatch guard also checks option and stepper lights. A recipe that sets a different option, or doesn't reach one the goal names, falls back to compose.
- **c. Turn only on dials:** a turn step on a button becomes a press, and on a slider a slide; a dial is never invented.
- **d. Mode buttons:** "Press SYSTEM until Heat shows"; sliders slide to a named position. The map prompt now asks for a mode button's modes.
- **Long answers:** composed answers are capped at 8 steps, and a truncated answer is re-asked once for the steps only. In round 4 the dryer on Path A was no longer cut off.

**Strict review, before (round 3) → after (round 4).** Same maps, same corrections, live runs. Set 2 on Path C is a replay of cached answers (no new cloud calls).

| Goal set | A | B | C |
|---|---|---|---|
| Set 1 (round 1's goals) | 3/8 → **7/8** | 3/8 → **5/8** | 7/8 → **7/8** |
| Set 2 (round 2's goals) | 7/8 → **7/8** | 7/8 → **6/8** | 7/8 → **7/8** |
| **Lowest across sets** | **7/8** | **5/8** | **7/8** |

**Set 1, what changed:**
- **Remote, "settings, then back":** fix (a) split it into two parts, both answered by recipe, on all paths.
- **Dishwasher, "heavy with high temp":** fix (b) rejected the "heavy + extended dry" recipe, and compose gave Heavy → High Temp → Start, on all paths.
- **Dryer:** A is no longer cut off. It turns the program dial (no position) and Heat to Medium.

**Set 1, still wrong:**
- **Washer, A and B:** Extra Rinse comes *after* Start.
- **Dryer, B and C:** no program setting.
- **Thermostat, B:** an extra press of FAN.

**Set 2:**
- **Still wrong:** the dryer on every path. The cached map lists no positions for the program dial, so "turn to 40" can't be computed. Heat is now set to Low.
- **Regressed:** B's washer adds "Cycle Signal" after Start. This is run-to-run variance in the on-device compose answer; no rule produced it.

**Rules that fired** (round 4):
- R0 turn → press: none on these maps.
- R2: thermostat, A and B.
- R4: press until lit (dishwasher, all paths); turn to position (dryer, set 2); mode/°F (fridge, "until °F shows").
- R5: washer, all paths.
- R6: thermostat.
- R7: dishwasher and dryer, removing repeats.
- The guard sent these to compose: washer, dryer and dishwasher on set 2 for A and B; dishwasher on set 1 for A and B.

**Latency** (median, excluding the first call):

| | Set 1 | Set 2 |
|---|---|---|
| A | 1.6 s (was 1.2) | 2.3 s (was 1.8) |
| B | 1.6 s (was 1.3) | 2.3 s (was 1.9) |
| C | 9.2 s (was 13.9) | — |

More answers now go through compose, which costs a second call on device.

**Next** (general, not done tonight):
- a "Start last" rule: options before start, nothing after it;
- re-map the dryer with the new prompt so its program dial lists positions (one cloud call);
- ask for a mode button's modes in the confirm step when the map lists none.

**For the README:** report the lower numbers, A 7/8, B 5/8, C 7/8, across both goal sets.

## Round 5 (2026-11-25): R8 Start goes last, steps-through question, dryer re-mapped

- **R8:** Start, Resume and Hold-to-Start always come last. A step the goal named that came after Start moves before it; an unasked step after Start is dropped. Can be switched off with `code_checks.R8_startLast`. Covered by tests on synthetic maps. Its effect on the round-4 washer answers (Extra Rinse or Cycle Signal after Start) follows from those tests; the washer wasn't re-run live.
- **Confirm step:** a mode or stepping button with no options now gets the question "What does <button> step through?", and the answer is stored as its options (confirmed).
- **Dryer re-mapped** with the current map prompt (one cloud call, 8.6 s). The program dial now lists 18 printed positions, including Normal and 40. Recipes were rewritten through panel-core's `writeRecipes`: 11 recipes, no re-asks, none dropped (61.8 s).

| Dryer goal | A | B | C |
|---|---|---|---|
| Set 1: "dry a normal load on medium heat" | ✓ Normal → Medium → Start | ✓ | ✓ |
| Set 2: "timed dry for 40 minutes on low heat" | ✓ 40 → Low → Start | ✓ | ✓ |

On A and B the option guard rejected the `timed_dry` recipe (it doesn't set the temperature), and compose gave the full answer. Latency: A 4.0 / 32.2 s (first call after a reload), B 4.7 / 4.9 s, C 12.2 / 14.9 s.

With the dryer fixed, set 1 becomes A 7/8 (washer), B 6/8 (washer, thermostat), C 8/8; set 2 becomes A 8/8, B 7/8 (washer), C 8/8. These hold only until the next full live run.

## Web app live check (2026-11-25, desktop Chrome with on-device AI)

The panels were taught in the web app itself: microwave and dryer from the practice set, not the holdout. The dryer was re-taught after the steps-through fix. Ask ran through panel-core `answerGoal` with `PREFER_ON_DEVICE`.

| Panel | Goal | Answer | Where | Latency | Strict |
|---|---|---|---|---|---|
| Microwave | cook for 1 minute 30 seconds | Cook Time → 1 → 3 → 0 → Start Pause (recipe) | Answered on this device | 27.1 s first call; 1.1 s warm | ✓ |
| Dryer (button panel) | timed dry for 40 minutes on low heat | Power → "Turn the dial to Cycle" → Level until Dry → Temp until Low → Time Dry once → Start Pause (suggested steps) | Answered on this device | 7.1 s | ✗ |

**Why the dryer is wrong:**
- The dial turn has no position.
- An unasked Level setting was added.
- "40 minutes" isn't turned into presses of Time Dry. The panel shows the time on its display and adds time per press, and the map doesn't record the step size.

Temp → Low and Start last are right.

**Teach timings:**
- Microwave: map 30 s, recipes 26 s, 29 controls.
- Dryer: map about 16 s, recipes about 35 s, 9 controls.
