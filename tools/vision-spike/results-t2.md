## T2 — Panel reasoning (on-device, text-only over the T1 map)

Run 2026-11-24T08:17:39.061Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

- **FAIL** — Path A: goals right (recipe-or-model) ≥ 7/9: 2/9
- **PASS** — Path A: 0 invented ids: 0
- **PASS** — Path A: latency < 5 s (median excl. first): 2.3 s
- **FAIL** — Path B: goals right (recipe-or-model) ≥ 7/9: 2/9
- **PASS** — Path B: 0 invented ids: 0
- **PASS** — Path B: latency < 5 s (median excl. first): 2.3 s
- Cheap recipe lookup (no model) was confident for 8/9 goals; correct for 1.
- Path A: model alone right 6/9; first call 26.9 s; errors 0.
- Path B: model alone right 6/9; first call 2.7 s; errors 0.

| Photo | Goal | Recipe lookup | Path A | Path B |
|---|---|---|---|---|
| microwave.jpg | defrost 1 pound of chicken | ✓ Defrost food (sim 0.20) | ✓ 3/3 · 26.9 s (first) · press defrost → press defrost → press digit_1 → press start_pause | ✓ 3/3 · 2.7 s (first) · press defrost → press defrost → press digit_1 → press start_pause |
| microwave-glare.jpg | cook for 1 minute 30 seconds | ✗ Express cook for 1 minute (sim 0.50) | ✗ 2/5 · 2.6 s · press cook_time → press digit_1 → press digit_0 → press digit_0 → press start_pause | ✗ 2/5 · 3.4 s · press cook_time → press digit_1 → press digit_0 → press digit_0 → press start_pause |
| oven.jpg | bake at 375 degrees | ✗ Bake at 350 degrees (sim 0.50) | ✓ 3/3 · 2.7 s · Set oven to bake mode bake → Increase temperature or time setting plus → Increase temperature or time setting plus → Start cooking or confirm settings start | ✓ 3/3 · 2.1 s · Set oven to bake mode bake → Increase temperature plus → Start cooking or confirm settings start |
| thermostat.jpg | turn the heat on and set it to 72 | ✗ Turn on emergency heat (sim 0.50) | ✓ 2/2 · 2.1 s · slide system_switch → slide system_switch → press up_arrow | ✓ 2/2 · 4.3 s · slide system_switch → slide system_switch → press up_arrow → press up_arrow → press up_arrow → press up_arrow → press up_arrow → press up_arrow → press up_arrow → press up_arrow |
| washer.jpg | wash towels in hot water | ✗ Wash white clothes with hot water (sim 0.50) | ✓ 4/4 · 2.8 s · Power power → Normal dial_towels_sheets → Temp temp → Start Pause start_pause | ✓ 4/4 · 4.2 s · Power power → dial_towels_sheets dial_towels_sheets → temp temp → Start Pause / Add a Garment start_pause |
| washer-angle.jpg | quick wash in cold water | ✗ Wash a quick load (sim 0.40) | ✗ 2/4 · 2.2 s · Power power → Turn to dial_quick_wash dial_quick_wash → Start Pause / Add a Garment start_pause | ✗ 2/4 · 2.2 s · Power power → dial_quick_wash dial_quick_wash → Start Pause / Add a Garment start_pause |
| dryer.jpg | dry delicates on low heat | ✗ Dry delicates (sim 0.50) | ✗ 2/4 · 2.3 s · Power power → dial_delicates dial_delicates → Start Pause start_pause | ✗ 2/4 · 2.3 s · Power power → dial_delicates dial_delicates → Start Pause start_pause |
| remote.jpg | go back to the home screen | ✗ Go back one screen (sim 0.60) | ✓ 1/1 · 1.2 s · press home | ✓ 1/1 · 1.0 s · press home |
| dishwasher-sideways.jpg | run a heavy wash with sanitize | ✓ Run Heavy cycle with Sanitize (sim 0.60) | ✓ 3/3 · 1.6 s · press cycle_select → press wash_temp → press start | ✓ 3/3 · 1.5 s · press cycle_select → press wash_temp → press start |
