## Panel

Run 2026-11-24 ~00:20 local, Chrome on the Mac, photos ≤1024 px (dishwasher rotated 270°). **Transcribed from screenshots — this run was not saved from the page, so raw JSON outputs aren't available.**

- **Path A:** strict 1/9, loose 1/9 (9 run, 0 errors, 7 hallucinated steps) · median 35733 ms (excl. first) · first call 23147 ms
- **Path B:** strict 0/9, loose 0/9 (9 run, 0 errors, 11 hallucinated steps) · median 33987 ms (excl. first) · first call 21581 ms
- All calls ran `on_device`. Path C was not run (no App Check debug token).

| File | Path | Strict / loose | Hallucinated (flagged) | Steps | Latency | Model's steps (expected) |
|---|---|---|---|---|---|---|
| dishwasher-sideways | A | fail / fail | 1: Sanitized | 4 | 23147 (first) | Sanitized → Heavy → Wash Temp → Boost (Cycle Select → Wash Temp → Start) |
| dryer | A | fail / fail | 0 | 6 | 35635 | Delicates → Dial → Temp → Dial → Dial → Start (Power → Delicates → Temp → Start) |
| microwave-glare | A | fail / fail | 0 | 8 | 38058 | Express Cook ×8 (Cook Time → 1 → 3 → 0 → Start/Pause) |
| microwave | A | **PASS / PASS** | 0 | 4 | 39028 | Defrost Weight/Time → 1 → Defrost → Start (Defrost Weight/Time → 1 → Start/Pause) |
| oven | A | fail / fail | 1: Temp | 3 | 30052 | Temp → Bake → Start (Bake → + → Start) |
| remote | A | fail / fail | 1: Navigation Button | 2 | 35830 | Back → Navigation Button (Home) |
| thermostat | A | fail / fail | 4: PROGRAM*, temperature dial ×3 | 6 | 7715 | SYSTEM COOL/HEAT ER → PROGRAM → ON/OFF → temperature dial ×3 (SYSTEM switch to HEAT → Up arrow) |
| washer-angle | A | fail / fail | 0 | 3 | 38778 | Quick Wash → Cold → Start (Power → Quick Wash → Temp → Start) |
| washer | A | fail / fail | 0 | 4 | 33279 | Normal → Temp → Soil → Start (Power → Towels/Sheets → Temp → Start) |
| dishwasher-sideways | B | fail / fail | 1: Sanitized | 3 | 21581 (first) | Sanitized → Heavy → Start |
| dryer | B | fail / fail | 2: button, button | 8 | 27286 | dial ×6 → button ×2 |
| microwave-glare | B | fail / fail | 0 | 5 | 34381 | Express Cook → Cook Time → Timer → Enter Number → Start/Pause |
| microwave | B | fail / fail | 0 | 4 | 40140 | Defrost Weight/Time → Express Cook → 0 → Start |
| oven | B | fail / fail | 3: Enter number ×3 | 7 | 28581 | Bake → Start → Oven Settings → Set Clock → Enter number ×3 |
| remote | B | fail / fail | 0 | 2 | 33592 | Back → OK |
| thermostat | B | fail / fail | 5: PROGRAM* ×5 | 6 | 9720 | SYSTEM COOL OFF HEATER → PROGRAM ×5 |
| washer-angle | B | fail / fail | 0 | 3 | 37930 | Quick Wash → Temp → Cold |
| washer | B | fail / fail | 0 | 5 | 39920 | Delay Wash → Temp → Temp → Spin → Start |

\* "PROGRAM" is a scorer false positive (the button is labelled "PROG"); real hallucinations are A 5, B 6 (plus 2 vague "button" labels).

**Positioning:** boxes roughly on the right button only for dryer Power/Start (both paths), washer-angle Power (B), oven Bake (B) and microwave Defrost (A, approximate). Elsewhere they were offset or scattered (dishwasher boxes over the dish rack, thermostat box on the wall, microwave B digit grid over the clock).

**Decision:** neither "Panel with visual highlights" nor "Panel with a numbered list" is viable on-device.

