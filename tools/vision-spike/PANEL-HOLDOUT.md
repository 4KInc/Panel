# Panel holdout (2026-11-24)

8 new photos, one goal each, nothing tuned on them. The pipeline is fixed:

- **T1, cloud photo-read:** a fast map (thinking LOW, `box_2d`, ~5 tasks, 1536 px), then a text-only call that writes the example tasks.
- **T2, on-device answer:** round 5, with ids renamed in code plus the code checks. Run on Path A and Path B.

## Part 1: Generated results

**Bars (the page's scorer):**

- **PASS:** Path A, goals right after code checks ≥ 6/8: 6/8
- **PASS:** Path A, 0 invented ids: 0
- **FAIL:** Path B, goals right after code checks ≥ 6/8: 5/8
- **PASS:** Path B, 0 invented ids: 0

**T1, the cloud photo-read:**

- **Right controls:** 5/8.
- **No invented controls:** 5/8. Flagged as invented:
  - the dryer's minute marks (70, 60, 50, 40, 20, 30, 20, 10);
  - the remote's "[Source]";
  - the fridge-front's "[speaker icon]" and "[bottle/cooling icon]".
- **Boxes good or ok:** 7/8.
- **Speed:** highlights at 11.2 s median, full map with example tasks at 31.8 s.
- **Errors:** 0.

**T2, the on-device answer:**

- **Path A:** 6/8 before the checks; the checks changed 0 answers; median 2.4 s; 0 errors.
- **Path B:** 5/8 before the checks; the checks changed 0 answers; median 2.5 s; 0 errors.

Steps are shown in the generated file's format: the step word, then the control id.

| Photo              | Goal                                         | T1                                                   | Path A (after checks)                                                                                                          | Path B (after checks)                                                                        |
| ------------------ | -------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| washer-front       | wash towels with an extra rinse              | ✓ recall 100%, invented 0, box good, 14.6 s + 24.5 s | ✓ 4/4 · turn on power → select what_towels → select how_normal → select drain_and_spin → select extra_rinse → hold start_pause | ✓ 4/4 · on power → on what_towels → on how_normal → on extra_rinse → hold start_pause        |
| dryer-dials        | dry a normal load on medium heat             | ✓ recall 100%, invented 8, box ok, 20.5 s + 37.1 s   | ✓ 3/3 · Select Auto Dry dial_cycle → Select Medium dial_temperature → Push to Start dial_start                                 | ✓ 3/3 · Select Normal dial_cycle → Select Medium dial_temperature → Push to Start dial_start |
| thermostat-buttons | switch to heat and set it to 68              | ✓ recall 100%, invented 0, box good, 6.8 s + 20.1 s  | ✗ 1/2 · system → temp_up ×4 → return                                                                                           | ✗ 1/2 · system → temp_up ×4                                                                  |
| remote-streaming   | open the settings menu, then go back         | ✓ recall 83%, invented 1, box good, 16.1 s + 17.1 s  | ✓ 2/2 · settings → nav_down → back                                                                                             | ✓ 2/2 · settings → nav_down → nav_ok → back                                                  |
| dishwasher-top     | run a heavy wash with high temp              | ✗ recall 60%, invented 0, box ok, 5.8 s + 21.2 s     | ✗ 1/3 · cycles → options → start                                                                                               | ✗ 1/3 · Cycles → Options → START Resume                                                      |
| microwave-keypad   | cook for 2 minutes at half power             | ✓ recall 100%, invented 0, box good, 14.3 s + 18.8 s | ✓ 7/7 · cook_time → 2 → 0 → 0 → cook_power → 5 → start                                                                         | ✗ 1/7 · cook_time → (digits put on cook_time / cook_power) → start                           |
| fridge-icons-front | switch the temperature display to Fahrenheit | ✗ recall 40%, invented 2, box ok, 8.9 s + 10.6 s     | ✓ 1/1 · press temp_units ×2                                                                                                    | ✓ 1/1 · press temp_units ×3                                                                  |
| fridge-icons-angle | turn on fast freeze                          | ✗ recall 40%, invented 0, box bad, 8.0 s + 22.5 s    | ✓ 1/1 · convertible_temp ×2 → freezer_temp                                                                                     | ✓ 1/1 · freezer_temp ×10                                                                     |

## Part 2: Strict review

**Setup:**

- **Photos:** 8 photos of 7 appliances, none of them among the 9 used before: washer, dryer (dials), thermostat (buttons), streaming TV remote, dishwasher, keypad microwave, and a fridge with icon-only buttons (two angles).
- **Answer key:** the goals and control checklists were written by Claude from the photos before any model ran; the owner hasn't reviewed them yet.
- **Box ratings:** by Claude, not the owner.

**Results:**

| Measure                                 | Path A       | Path B   |
| --------------------------------------- | ------------ | -------- |
| Scorer, all 8 (bar 6/8)                 | **6/8 PASS** | 5/8 FAIL |
| Scorer, the original 6 photos (bar 4/6) | **4/6 PASS** | 3/6 FAIL |
| Claude's strict review, all 8           | 3/8          | 3/8      |
| Invented control ids                    | **0**        | **0**    |
| Median answer time                      | 2.4 s        | 2.5 s    |

- **T1:** 0 errors. Highlights ready at 11.2 s median; full map with tasks at 31.8 s.
- **Boxes:** 7/8 good or ok (4 good, 3 ok, 1 bad). The bad one is the angled fridge photo, where the boxes sit below the buttons, on the drawer handle.
- **Invented controls:** none really. The scorer's 11 "invented" are gaps in the answer key: the dryer dial's minute marks, the remote's input button named "Source", and the fridge's icons under other names.

**Where the scorer was too kind:**

- **Fridge, fast freeze (both paths):** both maps named the wrong icon "Freezer"; it's actually the fridge button. The answer points at the wrong physical button and says "press" where the label says "Hold 3 sec". Path B also presses it 10 times.
- **Fridge, °F (both paths):** the right button, but pressed 2 times (A) and 3 times (B). On a toggle, A ends back where it started.
- **Washer (Path A):** adds Drain & Spin, a separate cycle that would replace Towels.
- **Strictly right:** Path A on the dryer, microwave and remote; Path B on the dryer, remote and washer.

**Failures the scorer did catch:**

- **Thermostat (both paths):** pressed up 4 times to go from 70 to 68.
- **Dishwasher (both paths):** the photo-read merged two option buttons into one "Options", so "High Temp" had no button to press.
- **Microwave (Path B):** put the step names in the wrong field, so every press pointed at Cook Time or Cook Power.

**What this means:**

- **Round 5 overfit:** its 7–9/9 was partly fitted to the original photos. On new panels, Path A just meets the bar by the scorer and is well under it on strict review.
- **What held:** 0 invented ids everywhere. On the photo-read, 7/8 boxes were good or ok, with no errors.
- **New kinds of mistake:**
  - pressing in the wrong direction (up instead of down);
  - repeated presses on toggle buttons;
  - misnamed icon buttons, so the highlight lands on the wrong button;
  - buttons merged in the photo-read;
  - "Hold 3 sec" second functions.
- **Code checks:** round 5's checks changed none of these answers.
