# Robustness

How often Panel's answers are right across appliance types, languages, photo angles and control
types, measured on the shipped code (main, `f3af518`) with the harness in
[tools/robustness](../tools/robustness/README.md). Nothing in the harness is tuned to a photo: it
runs the app's own Scan and Ask code and scores each answer against the expected buttons.

## Headline

| Set                                                                                                                                                  | Averaged over 3 independent Scans | Lowest run |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------- |
| **27 real appliance photos** (US and EU; English, Dutch and icon-only labels; straight, angled, wide and sideways shots)                             | **73.9%**                         | **71.4%**  |
| **Works on appliance types it was never tuned on** (6 invented panels: coffee maker, kettle, AC remote, rice cooker, garage keypad, car seat heater) | **75.6%**                         | **73.3%**  |

A goal passes when the steps reach the expected buttons in the order a person would press them, or
when the answer correctly says the appliance can't do it, asks the one right question, or reports a
missing button, as the answer key says.

## Method

- **33 photos, 93 goals:** 27 real appliance photos (20 English labels, 3 Dutch, 4 icon-only) and
  6 invented panels, rendered images of appliance types Panel was never tuned on.
- **3 independent Scans:** every photo was scanned three times (sets A, B and C), fresh each time,
  Quick check skipped and no tasks typed: the worst case for a new user.
- **3 runs per goal on each Scan:** each goal was asked 3 times on each saved map, on-device first
  (Gemini Nano in desktop Chrome), the cloud fallback recorded as the answer path. That is 279
  answers per Scan set and 837 in all.
- **Lowest run:** the worst single run of the 9 (3 runs × 3 Scans).

## Per Scan set

| Scan set | 27 photos: pass | 27 photos: runs    | Never-seen 6: pass | Never-seen 6: runs |
| -------- | --------------- | ------------------ | ------------------ | ------------------ |
| A        | 71.4%           | 71.4 / 71.4 / 71.4 | 74.4%              | 76.7 / 73.3 / 73.3 |
| B        | 74.1%           | 73.0 / 71.4 / 77.8 | 73.3%              | 73.3 / 73.3 / 73.3 |
| C        | 76.2%           | 76.2 / 77.8 / 74.6 | 78.9%              | 80.0 / 80.0 / 76.7 |
| Average  | **73.9%**       | lowest **71.4%**   | **75.6%**          | lowest **73.3%**   |

## Never-seen appliance types, per panel

| Invented panel  | Goals | Set A | Set B | Set C | Average  | Lowest run |
| --------------- | ----- | ----- | ----- | ----- | -------- | ---------- |
| Rice cooker     | 5     | 100%  | 100%  | 100%  | **100%** | 100%       |
| Garage keypad   | 4     | 100%  | 100%  | 92%   | **97%**  | 75%        |
| Car seat heater | 4     | 75%   | 75%   | 75%   | **75%**  | 75%        |
| AC remote       | 6     | 72%   | 67%   | 83%   | **74%**  | 67%        |
| Kettle          | 5     | 60%   | 60%   | 60%   | **60%**  | 60%        |
| Coffee maker    | 6     | 50%   | 50%   | 67%   | **56%**  | 50%        |

Every Scan named the garage keypad a microwave (or "microwave or keypad panel"); the answers are
still mostly right because they use the buttons on the photo, not the appliance's name.

## Scan variance

The same answering code scored 71.4–76.2% on three fresh Scans of the same photos. The one-time
cloud Scan is the biggest source of error, which is why Panel offers a quick check and tap-to-teach.

On the never-seen panels the same code ranged 73.3–78.9%. Single photos swing much more: the wide
microwave shot scored 0%, 100% and 0% on the three Scans, the front-load washer 0%, 83% and 50%. A
Scan that misses or merges one button changes every answer that needs it; the Quick check after a
Scan and tapping a missed button on the photo fix exactly that, once, for that appliance.

This is also why one Scan can't compare two versions of the answering code: on a single set the
gap between Scans is as large as the gap between versions. The comparisons below ran both versions
on the same saved maps.

## Per photo (27 real photos)

Averaged over the 3 Scans; the three sets in brackets.

| Photo                                     | Goals | Average | A / B / C      |
| ----------------------------------------- | ----- | ------- | -------------- |
| Microwave                                 | 5     | 80%     | 80 / 80 / 80   |
| Microwave (glare)                         | 2     | 83%     | 100 / 50 / 100 |
| Microwave (wide)                          | 1     | 33%     | 0 / 100 / 0    |
| Microwave (keypad)                        | 2     | 83%     | 100 / 100 / 50 |
| Oven                                      | 3     | 52%     | 56 / 33 / 67   |
| Built-in oven (icons, touch ring)         | 3     | 70%     | 67 / 67 / 78   |
| Thermostat                                | 3     | 59%     | 67 / 67 / 44   |
| Thermostat with buttons                   | 2     | 44%     | 50 / 50 / 33   |
| Thermostat (dial)                         | 2     | 100%    | 100            |
| Washer                                    | 3     | 85%     | 78 / 100 / 78  |
| Washer (angle)                            | 1     | 67%     | 67 / 33 / 100  |
| Washer (wide)                             | 1     | 67%     | 33 / 100 / 67  |
| Front-load washer                         | 2     | 44%     | 0 / 83 / 50    |
| Washer (Dutch labels)                     | 3     | 89%     | 67 / 100 / 100 |
| Dryer                                     | 3     | 81%     | 89 / 56 / 100  |
| Dryer (wide)                              | 1     | 78%     | 67 / 100 / 67  |
| Dryer with dials                          | 2     | 28%     | 33 / 0 / 50    |
| Dryer (Dutch labels)                      | 3     | 100%    | 100            |
| Dishwasher (sideways photo)               | 2     | 89%     | 100 / 67 / 100 |
| Dishwasher (top controls)                 | 2     | 67%     | 50 / 50 / 100  |
| Dishwasher (Dutch labels, sideways photo) | 2     | 100%    | 100            |
| Fridge (icons, front)                     | 2     | 33%     | 0 / 50 / 50    |
| Fridge (icons, angle)                     | 2     | 50%     | 50             |
| Air fryer (icons)                         | 3     | 63%     | 67 / 56 / 67   |
| TV remote                                 | 3     | 100%    | 100            |
| TV remote (EU)                            | 3     | 100%    | 100            |
| Streaming TV remote                       | 2     | 83%     | 100 / 100 / 50 |

## Demo flows on a Pixel (final build)

The judge APK of this build, on a Pixel, 3 runs each, every answer on device:

| Goal                                               | Result                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Microwave: "heat for 1:30"                         | **3/3**: Cook Time → 1 → 3 → 0 → Start                           |
| Microwave: "make toast"                            | **3/3**: "This microwave can't make toast."                      |
| Fridge: "set the fridge to 36 degrees"             | **3/3**: Refrigerator ▲ or ▼ until the display shows 36°         |
| Fridge: "make the freezer colder"                  | **3/3**: Freezer ▼                                               |
| Dishwasher: "run a heavy wash with sanitize"       | **3/3**: Heavy → Sanitize → Start                                |
| Dutch dryer: "quick dry, 40 minutes"               | **3/3**: the dial to Extra Snel 40' → Start                      |
| Dutch washer: "quick wash at 30 degrees"           | **3/3**: the quick dial position → 30°C → Start                  |
| Dutch dishwasher: "quick wash with extra dry"      | **3/3**: power → Snel → Extra Droog → start                      |
| Dutch oven: "set a 10 minute timer"                | **3/3**: timer → "Turn the ring until the display shows 10:00"   |
| Dutch air fryer: "keep warm"                       | **3/3**: the keep-warm button, taught once by a tap on the photo |
| Dutch thermostat: "set it to 20 degrees"           | **3/3**: "Turn the dial until the display shows 20°C"            |
| Dutch oven: "make popcorn" (it has no such button) | **3/3**: "I couldn't find a popcorn button", never a stand-in    |

## What's next

Learning each appliance's vocabulary from its Scan (prototype on a branch: better on hard panels,
not yet stable enough on device).

The prototype asked the Scan for each button's everyday names and the jobs that kind of appliance
usually has a button for, and used them instead of fixed word lists. On the same saved maps it
scored higher on the 27 photos (77.1% vs 73.9% averaged over the 3 Scans) and level on the
never-seen panels (76.3% vs 75.6%), with clear wins on the dryer with dials and the Dutch washer.
On the Pixel, though, re-learning the bundled samples' vocabulary in the cloud changed two demo
answers (the fridge temperature and keep warm), and on a panel without a popcorn button it sometimes
pressed a stand-in. A learned vocabulary that varies from Scan to Scan isn't stable enough to ship
yet, so it stays on the branch.

## Reproduce

See [tools/robustness/README.md](../tools/robustness/README.md). The photos, answer keys, saved maps
and run logs are git-ignored (they are transcribed from real photos). Note that
`node tools/robustness/report.mjs` writes a single-run report to this path; set `ROBUSTNESS_OUT` to
keep this summary.
