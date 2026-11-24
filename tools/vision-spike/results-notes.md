## Notes on the flipped-hybrid run (2026-11-24)

- **Who judged what.** Box ratings (T1) and the printed/invented checks (T3) were done by Claude, not by Heartlin. Boxes were judged on full-resolution photos with the boxes drawn on top: 8 good, and 1 ok (microwave-glare, whose Reset Filter box sits below the panel). All 45 T3 items were checked word for word against the label photos, including the small active-ingredients block on the Lysol front label. None were invented.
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

## Recommendation

**Build Under the Sink (flipped).** It is the only idea that cleared all its bars: 0 invented items, 100% warning recall, signal word 4/4 and active ingredients 4/4, after the on-device-only version invented ingredients. Safety comes from deterministic rules, not model judgement, and the cloud read happens once per product. Caveats: only 4 photos of 3 products, the bleach rule is untested on a real photo, and each cloud read takes about 40 s.

**Panel (flipped): after rounds 3–4, no single setting passes every bar, and T2 is fragile** (see Panel round 3). Earlier status: **it failed one bar, T1 latency.** Round 2 fixed reasoning: Path A got 9/9 twice, at about 2.5 s on device, with 0 invented ids. The vision was already excellent. T1 latency is still 31.6 s against a 20 s bar. Feeding the model the grounded manual made answers worse, so leave it out. Ways to cut T1 latency:

- smaller photos;
- fewer recipes in the T1 schema;
- a faster cloud model.

**Second Look** wasn't measured by these tests. Its Phase 1 is still paused mid-way.
