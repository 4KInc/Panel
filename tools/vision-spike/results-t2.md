## T2 — Panel reasoning (on-device, text-only over the T1 map)

Run 2026-11-24T15:34:57.894Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

- **PASS** — A: goals right ≥ 7/9: 9/9
- **PASS** — A: 0 invented ids: 0
- **PASS** — A: latency < 5 s (median excl. first): 2.5 s
- **PASS** — A+manual: goals right ≥ 7/9: 8/9
- **PASS** — A+manual: 0 invented ids: 0
- **PASS** — A+manual: latency < 5 s (median excl. first): 3.3 s
- **PASS** — B: goals right ≥ 7/9: 8/9
- **PASS** — B: 0 invented ids: 0
- **PASS** — B: latency < 5 s (median excl. first): 2.9 s
- **PASS** — B+manual: goals right ≥ 7/9: 9/9
- **PASS** — B+manual: 0 invented ids: 0
- **PASS** — B+manual: latency < 5 s (median excl. first): 3.2 s
- Round 2: no word-overlap shortcut (the model always answers); prompt requires a press for every named setting and spells out keypad digits.
- Manual digest (fetched once per appliance, goal-agnostic) available for 9/9 goals (via the wide shot for: dryer.jpg). "+manual" uses the plain answer where none was found.
- A: first call 2.1 s; errors 0.
- A+manual: first call —; errors 0.
- B: first call 2.3 s; errors 0.
- B+manual: first call —; errors 0.

| Photo | Goal | Manual digest | A | A + manual | B | B + manual |
|---|---|---|---|---|---|---|
| microwave.jpg | defrost 1 pound of chicken | MANUAL FOUND: GE Appliances JVM6172 Microwave Oven Owner's Manual (Publication No. 49-7000094) | ✓ 3/3 · 2.1 s (first) · select defrost → enter digit_1 → press start_pause | ✗ 3/3 · 3.7 s · press defrost → press defrost → press digit_1 → press digit_0 → press start_pause | ✓ 3/3 · 2.3 s (first) · press defrost → press defrost → press digit_1 → press start_pause | ✓ 3/3 · 2.7 s · Defrost Weight/Time defrost → digit input digit_1 → Start Pause start_pause |
| microwave-glare.jpg | cook for 1 minute 30 seconds | MANUAL FOUND: GE Microwave Oven JVM6172 Owner's Manual | ✓ 5/5 · 2.9 s · cook_time cook_time → digit_1 digit_1 → digit_3 digit_3 → digit_0 digit_0 → start_pause start_pause | ✓ 5/5 · 3.3 s · cook cook_time → digit digit_1 → digit digit_3 → digit digit_0 → start_pause start_pause | ✗ 5/5 · 3.7 s · cook cook_time → Enter digit_1 → Enter digit_3 → Enter digit_0 → Enter digit_0 → Start Pause start_pause | ✓ 5/5 · 3.5 s · Cook Time cook_time → Enter 1 digit_1 → Enter 3 digit_3 → Enter 0 digit_0 → Start Pause start_pause |
| oven.jpg | bake at 375 degrees | MANUAL FOUND: GE Appliances Single Oven Gas Ranges Owner's Manual | ✓ 3/3 · 1.9 s · button bake → button plus → button plus → button start | ✓ 3/3 · 2.5 s · press bake → press plus → press plus → press plus → press start | ✓ 3/3 · 1.9 s · button bake → button plus → button plus → button start | ✓ 3/3 · 3.0 s · Set bake → Increase plus → Increase plus → Increase plus → Start start |
| thermostat.jpg | turn the heat on and set it to 72 | MANUAL FOUND: Braeburn Premier Series Universal Auto Changeover Thermostat User Manual (Models 5300 / 5400) | ✓ 2/2 · 2.5 s · slider system_switch → arrow up_arrow → arrow up_arrow → arrow up_arrow → arrow up_arrow | ✓ 2/2 · 5.4 s · increase system_switch → select system_switch → increase up_arrow → increase up_arrow → increase up_arrow → increase up_arrow → increase up_arrow → increase up_arrow → increase up_arrow → increase up_arrow | ✓ 2/2 · 4.2 s · SELECT_HEAT system_switch → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow → INCREMENT up_arrow | ✓ 2/2 · 5.3 s · HEAT system_switch → v up_arrow → v up_arrow → v up_arrow → v up_arrow → v up_arrow → v up_arrow → v up_arrow → v up_arrow → HEAT system_switch |
| washer.jpg | wash towels in hot water | MANUAL FOUND: GE Appliances Owner's Manual & Installation Instructions (Front Load Washers - GFW400, GFW430, GFW450, GFWH1200, GFWN1100, GFWN1300, GFWN1600, GFWS1700, GFWS1705) | ✓ 4/4 · 2.5 s · Power power → dial_towels_sheets dial_towels_sheets → temp temp → Start Pause / Add a Garment start_pause | ✓ 4/4 · 3.4 s · Power power → dial_towels_sheets dial_towels_sheets → Temp temp → Start Pause / Add a Garment start_pause | ✓ 4/4 · 2.7 s · Power power → dial_towels_sheets dial_towels_sheets → temp temp → Start Pause start_pause | ✓ 4/4 · 3.4 s · Power power → dial_towels_sheets dial_towels_sheets → temp temp → Start Pause / Add a Garment start_pause |
| washer-angle.jpg | quick wash in cold water | MANUAL FOUND: GE Appliances Owner's Manual & Installation Instructions: Washers (Models GFW400, GFW430, GFW450, GFWS1700, GFWS1705, GFWN1600, GFWN1300, GFWH1200, GFWN1100; Publication 49-90583 / 49-90583-2) | ✓ 4/4 · 2.5 s · Power power → dial_quick_wash dial_quick_wash → temp temp → Start Pause / Add a Garment start_pause | ✓ 4/4 · 3.2 s · Power power → dial-quick-wash dial_quick_wash → temp temp → spin spin → Start Pause / Add a Garment start_pause | ✓ 4/4 · 3.3 s · Power power → dial_quick_wash dial_quick_wash → temp temp → spin spin → Start Pause / Add a Garment start_pause | ✓ 4/4 · 3.2 s · Power power → dial_quick_wash dial_quick_wash → temp temp → spin spin → Start Pause / Add a Garment start_pause |
| dryer.jpg | dry delicates on low heat | MANUAL FOUND: GE Dryers Owner's Manual (GFDL110, GFDN110, GFDN120, GFDS140, GFDS150) (via dryer-wide.jpg) | ✓ 4/4 · 2.8 s · Power power → dial dial_delicates → temp temp → Start Pause start_pause | ✓ 4/4 · 3.4 s · Power power → dial_delicates dial_delicates → temp temp → level level → Start Pause start_pause | ✓ 4/4 · 3.1 s · Power power → dial-delicates dial_delicates → temp temp → level level → Start Pause start_pause | ✓ 4/4 · 3.3 s · Power power → dial dial_delicates → temp temp → level level → Start Pause start_pause |
| remote.jpg | go back to the home screen | MANUAL FOUND: Roku TV User Guide | ✓ 1/1 · 1.3 s · select home | ✓ 1/1 · 1.6 s · press home | ✓ 1/1 · 1.4 s · press back → press home | ✓ 1/1 · 1.6 s · press home |
| dishwasher-sideways.jpg | run a heavy wash with sanitize | MANUAL FOUND: GE Appliances Dishwashers Owner's Manual (PDT145 / GDT225–226 / GPT145 / GPT225 Series) | ✓ 3/3 · 1.6 s · press cycle_select → press wash_temp → press start | ✓ 3/3 · 3.1 s · press cycle_select → press cycle_select → hold wash_temp → hold wash_temp → press start | ✓ 3/3 · 2.1 s · press cycle_select → press wash_temp → press start | ✓ 3/3 · 3.1 s · press cycle_select → hold wash_temp → press cycle_select → hold wash_temp → press start |
