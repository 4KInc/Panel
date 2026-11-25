## Panel holdout (new photos, no tuning)

- **PASS** — Path A: goals right after code checks ≥ 6/8: 6/8
- **PASS** — Path A: 0 invented ids: 0
- **FAIL** — Path B: goals right after code checks ≥ 6/8: 5/8
- **PASS** — Path B: 0 invented ids: 0
- **FAIL** — Path C: goals right after code checks ≥ 6/8: 5/8
- **PASS** — Path C: 0 invented ids: 0
- Holdout: 8 new photos, one goal each. Fixed pipeline, nothing tuned on these photos: fast map (thinking LOW, box_2d, ~5 tasks, 1536 px), then a text-only recipes call; T2 = round 5 (ids renamed in code + code checks).
- T1: right controls 5/8 · no invented controls 5/8 (invented: dryer-dials.jpg: 70; dryer-dials.jpg: 60; dryer-dials.jpg: 50; dryer-dials.jpg: 40; dryer-dials.jpg: 20; dryer-dials.jpg: 30; dryer-dials.jpg: 20; dryer-dials.jpg: 10; remote-streaming.jpg: [Source]; fridge-icons-front.jpg: [speaker icon]; fridge-icons-front.jpg: [bottle/cooling icon]) · boxes rated good/ok 7/8 rated (washer-front.jpg good, dryer-dials.jpg ok, thermostat-buttons.jpg good, remote-streaming.jpg good, dishwasher-top.jpg ok, microwave-keypad.jpg good, fridge-icons-front.jpg ok, fridge-icons-angle.jpg bad).
- T1 latency (median excl. first call): highlights ready (fast map) 11.2 s · full map with example tasks 31.8 s. Errors: 0.
- Path A: before checks 6/8; checks changed 0 answers; median 2.4 s; errors 0.
- Path B: before checks 5/8; checks changed 0 answers; median 2.5 s; errors 0.
- Path C: before checks 5/8; checks changed 1 answers; median 6.8 s; errors 0.

| Photo | Goal | T1 | A (after checks) | B (after checks) | C cloud (after checks) |
| --- | --- | --- | --- | --- | --- |
| washer-front.jpg | wash towels with an extra rinse | ✓ recall 100%, invented 0, box good, 14.6 s + 24.5 s | ✓ 4/4 · turn on power → select what_towels → select how_normal → select drain_and_spin → select extra_rinse → hold start_pause | ✓ 4/4 · on power → on what_towels → on how_normal → on extra_rinse → hold start_pause | ✓ 4/4 · press power → press what_towels → press how_normal → press extra_rinse → hold start_pause |
| dryer-dials.jpg | dry a normal load on medium heat | ✓ recall 100%, invented 8, box ok, 20.5 s + 37.1 s | ✓ 3/3 · Select Auto Dry dial_cycle → Select Medium dial_temperature → Push to Start dial_start | ✓ 3/3 · Select Normal dial_cycle → Select Medium dial_temperature → Push to Start dial_start | ✗ 0/3 · turn to temp_medium temp_medium → turn to cycle_normal cycle_normal → press dial_start dial_start |
| thermostat-buttons.jpg | switch to heat and set it to 68 | ✓ recall 100%, invented 0, box good, 6.8 s + 20.1 s | ✗ 1/2 · system system → temp_up temp_up → temp_up temp_up → temp_up temp_up → temp_up temp_up → return return | ✗ 1/2 · system system → temp_up temp_up → temp_up temp_up → temp_up temp_up → temp_up temp_up | ✗ 1/2 · press system → press temp_up |
| remote-streaming.jpg | open the settings menu, then go back | ✓ recall 83%, invented 1, box good, 16.1 s + 17.1 s | ✓ 2/2 · nav_ok settings → nav_ok nav_down → nav_ok back | ✓ 2/2 · press settings → press nav_down → press nav_ok → press back | ✓ 2/2 · press settings settings → press back back |
| dishwasher-top.jpg | run a heavy wash with high temp | ✗ recall 60%, invented 0, box ok, 5.8 s + 21.2 s | ✗ 1/3 · cycles cycles → options options → start start | ✗ 1/3 · Cycles cycles → Options options → START Resume [Play] start | ✗ 1/3 · press cycles → press options → press start |
| microwave-keypad.jpg | cook for 2 minutes at half power | ✓ recall 100%, invented 0, box good, 14.3 s + 18.8 s | ✓ 7/7 · cook_time cook_time → digit_2 digit_2 → digit_0 digit_0 → digit_0 digit_0 → cook_power cook_power → digit_5 digit_5 → start start | ✗ 1/7 · cook_time cook_time → digit_2 cook_time → digit_0 cook_time → digit_0 cook_time → cook_power cook_power → digit_5 cook_power → digit_0 cook_power → start start | ✓ 7/7 · press cook_time → press digit_2 → press digit_0 → press digit_0 → press cook_power → press digit_5 → press start |
| fridge-icons-front.jpg | switch the temperature display to Fahrenheit | ✗ recall 40%, invented 2, box ok, 8.9 s + 10.6 s | ✓ 1/1 · press temp_units → press temp_units | ✓ 1/1 · press temp_units → press temp_units → press temp_units | ✓ 1/1 · press temp_units |
| fridge-icons-angle.jpg | turn on fast freeze | ✗ recall 40%, invented 0, box bad, 8.0 s + 22.5 s | ✓ 1/1 · press convertible_temp → press convertible_temp → press freezer_temp | ✓ 1/1 · press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp → press freezer_temp | ✓ 1/1 · press freezer_temp → press freezer_temp |
