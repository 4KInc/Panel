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

| Variant | Scorer, run 1 → run 2 | Claude's strict review, run 1 → run 2 | Typical mistakes |
|---|---|---|---|
| A (Prompt API) | 9/9 → 9/9 | 9/9 → 9/9 | none |
| A + manual | 9/9 → 8/9 | 7/9 → 7/9 | 1-3-0-0; **holds Wash Temp 3 s (that's the dishwasher's control lock)** |
| B (Firebase on-device) | 8/9 → 8/9 | 8/9 → 8/9 | 1-3-0-0 |
| B + manual | 9/9 → 9/9 | 4/9 → 8/9 | Wash Temp hold; RETURN on the thermostat (cancels the new setting); extra presses on the remote |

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

## Recommendation

**Build Under the Sink (flipped).** It is the only idea that cleared all its bars: 0 invented items, 100% warning recall, signal word 4/4 and active ingredients 4/4, after the on-device-only version invented ingredients. Safety comes from deterministic rules, not model judgement, and the cloud read happens once per product. Caveats: only 4 photos of 3 products, the bleach rule is untested on a real photo, and each cloud read takes about 40 s.

**Panel (flipped) now fails one bar, T1 latency.** Round 2 fixed reasoning: Path A got 9/9 twice, at about 2.5 s on device, with 0 invented ids. The vision was already excellent. T1 latency is still 31.6 s against a 20 s bar. Feeding the model the grounded manual made answers worse, so leave it out. Ways to cut T1 latency:
- smaller photos;
- fewer recipes in the T1 schema;
- a faster cloud model.

**Second Look** wasn't measured by these tests. Its Phase 1 is still paused mid-way.
