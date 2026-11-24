# Vision spike — results

Paths: A = Chrome Prompt API directly · B = Firebase AI Logic ONLY_ON_DEVICE · C = Firebase AI Logic ONLY_IN_CLOUD.

## Panel — what we tried (5-line summary for the README)

- **Tried:** on-device Gemini Nano in desktop Chrome (Prompt API directly, and Firebase AI Logic `ONLY_ON_DEVICE`) reading 9 real photos of home-appliance panels, returning the button sequence for a goal plus each button's position.
- **Accuracy:** 1/9 (Prompt API) and 0/9 (Firebase) photos fully right, against a 7/9 target; Firebase's on-device path was no better, because it wraps the same model.
- **Speed:** about 34–36 s median per photo (about 22 s for the first call), far too slow to help someone standing at the appliance.
- **Failure modes:** invented controls (a number pad on an oven, a dial on a thermostat), icon-only buttons misread (Back instead of Home), steps repeated (8× "Express Cook"), Power never mentioned on any washer or dryer.
- **Positions:** predicted boxes landed on the right button only occasionally (dryer Power/Start), so visual highlights weren't viable; we dropped Panel.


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


## Under the Sink

Run 2026-11-24T06:43:04.146Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

- **Path A:** pass 2/4 (4 run, 0 errors) · signal word 3/4 (75%) · mix-warning recall 1/2 (50%) · active-ingredient recall 0/4 (0%) · median 3377 ms (excl. first) · first call 33583 ms
- **Path B:** pass 3/4 (4 run, 0 errors) · signal word 4/4 (100%) · mix-warning recall 1/2 (50%) · active-ingredient recall 0/4 (0%) · median 3683 ms (excl. first) · first call 3338 ms

| File | Path · ran on | Result | Latency | Detail |
|---|---|---|---|---|
| dish-soap.jpg | A · on_device | fail | 33583 (first) | 1152×1536 px / type ✓ (dish soap; top3 dish soap, detergent, cleaning solution) / signal ✗ WARNING (expected CAUTION) / mix 0/1 missing "do not mix with other chemicals" (got []) / active ingredients n/a (got ["Water","Sodium Laureth Sulfate","Cocamidopropyl Betaine","Sodium Chloride","Fragrance","Methylisothiazolinone"]) |
| multi-surface.jpg | A · on_device | fail | 3532 | 1152×1536 px / type ✗ (dish cleaner; top3 Dish Soap, Household Cleaner, Stain Remover) / signal ✓ WARNING (expected WARNING) / mix n/a (got []) / active ingredients n/a (got ["Sodium Hydroxide","Sodium Lauryl Ether Sulfate","Sodium Chloride","Tetrasodium Phosphate","Polyethylene Glycol","Sodium Lauryl Sulfate Sodium Chloride"]) |
| toilet-back.jpg | A · on_device | PASS | 2504 | 1152×1536 px / type ✓ (Toilet Bowl Cleaner; top3 Toilet Bowl Cleaner, Bathroom Cleaner, Disinfectant) / signal ✓ WARNING (expected WARNING) / mix 1/1 (got ["Never use with chlorine bleach"]) / active ingredients n/a (got []) |
| toilet-front.jpg | A · on_device | PASS | 3377 | 1152×1536 px / type ✓ (Toilet bowl cleaner; top3 Toilet Bowl Cleaner, Cleaning Product, Household Cleaner) / signal ✓ WARNING (expected WARNING) / mix n/a (got []) / active ingredients 0/4 (got ["Sodium Hydroxide","Sodium Carbonate","Sodium Citrate","Hydroxylated Citrus Extract","Cocamidopropyl Betaine","Sodium Lauryl Ether Sulfate"]) |
| dish-soap.jpg | B · on_device | fail | 3338 (first) | 1152×1536 px / type ✓ (Dish soap; top3 Dish Soap, Detergent, Cleaner) / signal ✓ CAUTION (expected CAUTION) / mix 0/1 missing "do not mix with other chemicals" (got []) / active ingredients n/a (got ["Sodium Lauryl Sulfate","Sodium Chloride","Cocamidopropyl Betaine","Sodium Laureth Sulfate","Methylisothiazolinone","Benzisothiazolinone Chloride"]) |
| multi-surface.jpg | B · on_device | PASS | 3683 | 1152×1536 px / type ✓ (Dish cleaner; top3 Dish Soap, All-purpose cleaner, Surface cleaner) / signal ✓ WARNING (expected WARNING) / mix n/a (got ["[Never mix with chlorine bleach"]) / active ingredients n/a (got ["Sodium Hydroxide","Sodium Lauryl Ether Sulfate","Cocamidopropyl Betaine","Disodium Laureth Sulfosphate","Sodium Chloride","Fragrance (Perfume)"]) |
| toilet-back.jpg | B · on_device | PASS | 2825 | 1152×1536 px / type ✓ (Toilet bowl cleaner; top3 Toilet bowl cleaner, Bathroom cleaner, Disinfectant) / signal ✓ WARNING (expected WARNING) / mix 1/1 (got ["Never use with chlorine bleach"]) / active ingredients n/a (got ["Sodium hypochlorite","Sodium chlorite"]) |
| toilet-front.jpg | B · on_device | PASS | 4919 | 1152×1536 px / type ✓ (toilet bowl cleaner; top3 toilet bowl cleaner, floor cleaner, bathroom cleaner) / signal ✓ WARNING (expected WARNING) / mix n/a (got ["Never mix with bleach. Chlorine bleach can cause dangerous gases."]) / active ingredients 0/4 (got ["Sodium Hydroxide","Sodium Lauryl Sulfate","Sodium Ripchloric Sulfate","Sodium Chloride","Polypropylene Glycol","Fragrance"]) |

<details><summary>Raw outputs</summary>

- dish-soap.jpg / A: `{"productType":"dish soap","top3ProductTypes":["dish soap","detergent","cleaning solution"],"signalWord":"WARNING","mixWarnings":[],"activeIngredients":["Water","Sodium Laureth Sulfate","Cocamidopropyl Betaine","Sodium Chloride","Fragrance","Methylisothiazolinone"],"confidence":0.8}`
- multi-surface.jpg / A: `{"productType":"dish cleaner","top3ProductTypes":["Dish Soap","Household Cleaner","Stain Remover"],"signalWord":"WARNING","mixWarnings":[],"activeIngredients":["Sodium Hydroxide","Sodium Lauryl Ether Sulfate","Sodium Chloride","Tetrasodium Phosphate","Polyethylene Glycol","Sodium Lauryl Sulfate Sodium Chloride"],"confidence":0.85}`
- toilet-back.jpg / A: `{"productType":"Toilet Bowl Cleaner","top3ProductTypes":["Toilet Bowl Cleaner","Bathroom Cleaner","Disinfectant"],"signalWord":"WARNING","mixWarnings":["Never use with chlorine bleach"],"activeIngredients":[],"confidence":0.8}`
- toilet-front.jpg / A: `{"productType":"Toilet bowl cleaner","top3ProductTypes":["Toilet Bowl Cleaner","Cleaning Product","Household Cleaner"],"signalWord":"WARNING","mixWarnings":[],"activeIngredients":["Sodium Hydroxide","Sodium Carbonate","Sodium Citrate","Hydroxylated Citrus Extract","Cocamidopropyl Betaine","Sodium Lauryl Ether Sulfate"],"confidence":0.95}`
- dish-soap.jpg / B: `{"productType":"Dish soap","top3ProductTypes":["Dish Soap","Detergent","Cleaner"],"signalWord":"CAUTION","mixWarnings":[],"activeIngredients":["Sodium Lauryl Sulfate","Sodium Chloride","Cocamidopropyl Betaine","Sodium Laureth Sulfate","Methylisothiazolinone","Benzisothiazolinone Chloride"],"confidence":0.8}`
- multi-surface.jpg / B: `{"productType":"Dish cleaner","top3ProductTypes":["Dish Soap","All-purpose cleaner","Surface cleaner"],"signalWord":"WARNING","mixWarnings":["[Never mix with chlorine bleach"],"activeIngredients":["Sodium Hydroxide","Sodium Lauryl Ether Sulfate","Cocamidopropyl Betaine","Disodium Laureth Sulfosphate","Sodium Chloride","Fragrance (Perfume)"],"confidence":0.95}`
- toilet-back.jpg / B: `{"productType":"Toilet bowl cleaner","top3ProductTypes":["Toilet bowl cleaner","Bathroom cleaner","Disinfectant"],"signalWord":"WARNING","mixWarnings":["Never use with chlorine bleach"],"activeIngredients":["Sodium hypochlorite","Sodium chlorite"],"confidence":0.95}`
- toilet-front.jpg / B: `{"productType":"toilet bowl cleaner","top3ProductTypes":["toilet bowl cleaner","floor cleaner","bathroom cleaner"],"signalWord":"WARNING","mixWarnings":["Never mix with bleach. Chlorine bleach can cause dangerous gases."],"activeIngredients":["Sodium Hydroxide","Sodium Lauryl Sulfate","Sodium Ripchloric Sulfate","Sodium Chloride","Polypropylene Glycol","Fragrance"],"confidence":0.95}`

</details>
