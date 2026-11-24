## Notes on the flipped-hybrid run (2026-11-24)

- **Who judged what.** Box ratings (T1) and the printed/invented checks (T3) were done by Claude, not by Heartlin. Boxes were judged on full-resolution photos with the boxes drawn on top: 8 good, and 1 ok (microwave-glare, whose Reset Filter box sits below the panel). All 45 T3 items were checked word for word against the label photos, including the small active-ingredients block on the Lysol front label. None were invented.
- **T1 "covered as-is" is really 3/9, not 4/9.** For the oven, "Bake at 400 degrees" presses the right buttons but sets the wrong temperature for "bake at 375".
- **T2: the cheap recipe lookup is what fails.** It was confident on 8/9 goals but right on only 1, because word overlap picks the wrong recipe (for example "Go back one screen" for "go back to the home screen"). The on-device model alone got 6/9 on both paths, with 0 invented ids and a 2.3 s median. Its misses: the dryer and the quick wash left out the Temp press for "low heat" and "cold", and 1:30 came out as 1-0-0.
- **Grounding depends on the brand being visible.** Scored photos: manual found 4/9 on the last run. Wide shots with the GE logo: 3/3, where their close-ups got 0/2 plus one found (washer close-up, "VIBRATION CONTROL"). Grounding results vary between runs: the washer close-up found nothing on the earlier run.
- **T3 latency** was a median of 41.8 s at 2048 px. There was no bar for it, but it is slow.
- **Mix check.** Only rule R5 ("the label says don't mix") fired, on every pair. The bleach pair was skipped because there's no bleach photo; that rule is covered by unit tests only.

## Recommendation

**Build Under the Sink (flipped).** It is the only idea that cleared all its bars: 0 invented items, 100% warning recall, signal word 4/4 and active ingredients 4/4, after the on-device-only version invented ingredients. Safety comes from deterministic rules, not model judgement, and the cloud read happens once per product. Caveats: only 4 photos of 3 products, the bleach rule is untested on a real photo, and each cloud read takes about 40 s.

**Panel (flipped) is close but not ready.** The vision is excellent (9/9 right controls, 0 invented, good boxes), but T1 latency (31.6 s against a 20 s bar) and T2 accuracy (6/9 model-only against a 7/9 bar) fail. Next iteration: drop the word-overlap lookup, tell the model to include setting buttons (Temp, Level, digits), and feed it the grounded manual's steps when the brand is visible.

**Second Look** wasn't measured by these tests. Its Phase 1 is still paused mid-way.
