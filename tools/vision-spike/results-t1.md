## T1 — Panel map (cloud vision)

Run 2026-11-24T16:15:45.079Z · Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36

- **PASS** — Right controls (recall ≥ 80% and every goal control present) on ≥ 7/9: 9/9
- **PASS** — No invented controls on ≥ 7/9: 9/9
- **PASS** — Boxes rated good/ok on ≥ 7/9: 9/9 (9 rated)
- **FAIL** — Latency < 20 s (median excl. first call): 31.6 s
- Model gemini-3.8-flash (ONLY_IN_CLOUD), photos ≤1536 px.
- First call 23.2 s · max 40.4 s.
- Your 9 goals covered by a generated recipe as-is: 4/9.
- Grounding (Google Search): manual found for 4/9 scored photos tried.
- Brand test: dryer-wide.jpg (model text "GE he SensorDry™ Long Vent Design") → manual found; close-up dryer.jpg (model text "") → no manual.
- Brand test: microwave-wide.jpg (model text "GE") → manual found; close-up microwave.jpg (model text "") → no manual.
- Brand test: washer-wide.jpg (model text "GE") → manual found; close-up washer.jpg (model text "VIBRATION CONTROL") → manual found.

| Photo | Latency | Map | Required recall | Invented | Bad recipe refs | Goal covered as-is | Boxes | Grounding |
|---|---|---|---|---|---|---|---|---|
| dishwasher-sideways.jpg | 23.2 s (first) | top-control dishwasher · "GE" · 4 controls · 15 recipes | 100% | 0 | 0 | ✓ "Run Heavy cycle with Sanitize" (steps 3/3, check it's the same setting) | good | manual found (5 sources) MANUAL FOUND: GE Appliances Dishwasher Owner's Manual (GD*650–670 Series / PD*715–795 Series)  ### Official Steps to Run a Heavy Wash with Sanitize:  1. **Acces |
| dryer.jpg | 41.7 s (first) | front-load dryer · "" · 15 controls · 15 recipes | 100% | 0 | 0 | ✗ closest "Dry delicates" (steps 2/4) | good | no manual (0 sources) NO MANUAL FOUND  A specific manufacturer (brand) and model number are required to locate the official owner's manual and provide the exact steps for drying deli |
| microwave-glare.jpg | 29.4 s | over-the-range microwave · "" · 29 controls · 15 recipes | 100% | 0 | 0 | ✗ closest "Express cook for 1 minute" (steps 0/5) | ok | no manual (0 sources) NO MANUAL FOUND.   No brand, model name, or model number was provided, making it impossible to locate the specific official owner's manual. Please provide the m |
| microwave.jpg | 40.4 s | over-the-range microwave · "" · 29 controls · 15 recipes | 100% | 0 | 0 | ✓ "Defrost food" (steps 3/3, check it's the same setting) | good | no manual (0 sources) **NO MANUAL FOUND**  A specific brand (e.g., GE, Samsung, Whirlpool, LG) and model number were not provided. Because "over-the-range microwave" is a generic app |
| oven.jpg | 34.5 s | front-control gas range · "" · 14 controls · 15 recipes | 100% | 0 | 0 | ✓ "Bake at 400 degrees" (steps 3/3, check it's the same setting) | good | no manual (0 sources) NO MANUAL FOUND  "Front-control gas range" is a general category of appliance rather than a specific brand or model number (e.g., Whirlpool, GE, Samsung, Kitche |
| remote.jpg | 20.6 s | Roku TV remote control · "onn. • Roku TV" · 18 controls · 15 recipes | 100% | 0 | 0 | ✓ "Return to home screen" (steps 1/1, check it's the same setting) | good | manual found (3 sources) MANUAL FOUND: onn Roku TV User Guide  ### Official Steps to Go Back to the Home Screen: * Press the **Home** button (represented by a house icon) on your remote |
| thermostat.jpg | 22.1 s | programmable thermostat · "Braeburn" · 10 controls · 15 recipes | 100% | 0 | 0 | ✗ closest "Turn on emergency heat" (steps 1/2) | good | manual found (5 sources) **MANUAL FOUND: Braeburn Economy Series Programmable Thermostats User Manual (Models 2030 / 2230)**  ### Official Steps to Turn the Heat On and Set it to 72:  1 |
| washer-angle.jpg | 31.6 s | front-load washer · "VIBRATION CONTROL" · 17 controls · 15 recipes | 94% missing: Lock | 0 | 0 | ✗ closest "Wash a quick load" (steps 2/4) | good | no manual (4 sources) **NO MANUAL FOUND**  The description provided ("front-load washer (VIBRATION CONTROL)") does not include a brand name or specific model number. Various applianc |
| washer.jpg | 35.7 s | front-load washer · "VIBRATION CONTROL" · 17 controls · 15 recipes | 100% | 0 | 0 | ✗ closest "Wash white clothes with hot water" (steps 1/4) | good | manual found (10 sources) **MANUAL FOUND: GE Appliances Owner's Manual & Installation Instructions (Front Load Washers: GFW450, GFW430, GFW400, GFWS1705, GFWS1700, GFWN1600, GFWN1300, GF |
| dryer-wide.jpg | 25.5 s (first) | front-load dryer · "GE he SensorDry™ Long Vent Design" · 14 controls · 15 recipes | 93% missing: Lock | 0 | 0 | ✗ closest "Timed dry at low heat" (steps 1/4) | not rated | manual found (10 sources) **MANUAL FOUND: GE Dryers Owner's Manual** (GE Models with HE SensorDry™ / Long Vent Design, Pub. No. 49-90585 / 49-90490)  ---  ### **Official Steps to Dry Del |
| microwave-wide.jpg | 37.6 s | over-the-range microwave · "GE" · 29 controls · 15 recipes | 100% | 0 | 0 | ✗ closest "Express cook for 1 minute" (steps 0/3) | not rated | manual found (5 sources) MANUAL FOUND: GE Appliances Microwave Oven Owner's Manual (Models JVM3160, JVM3162, JNM3163)  ### Official Steps to Defrost 1 Pound of Chicken (Using Weight Def |
| washer-wide.jpg | 30.5 s | front-load washer · "GE" · 17 controls · 15 recipes | 94% missing: Lock | 0 | 0 | ✗ closest "Wash towels and sheets" (steps 2/4) | not rated | manual found (10 sources) MANUAL FOUND: GE Appliances Front Load Washers Owner's Manual & Installation Instructions  According to the official GE Front Load Washer Owner's Manual, follow |

T1 maps are saved in `tools/vision-spike/out/t1-*.json` (git-ignored).
