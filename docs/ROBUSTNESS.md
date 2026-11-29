# Robustness

How often Panel's answers are right across appliance types, languages, photo angles and control
types, measured on the shipped code with the harness in
[tools/robustness](../tools/robustness/README.md). Nothing in the harness is tuned to a photo: it
runs the app's own Scan and Ask code and scores each answer against the expected buttons.

**Every appliance is learned from its photo. A small safety net checks every answer against the
buttons in the photo and blocks invented buttons, wrong press/hold and stand-ins; it stepped in on
62 of 837 answers in testing.** After the Scan, Panel learns that
appliance's own words once (what each button is called in everyday words, what it acts on, the jobs
that kind of appliance has a button for), as text only, never the photo. It asks three times and
keeps only what at least two answers agree on, then checks the result in plain code before saving.
Learned words can only add matches: a small built-in list of functions (keep warm, defrost,
popcorn…) still says "I couldn't find a … button" when nothing on the panel is that function, and is
never weaker than before.

## Headline

| Set                                                                                                                                                  | Averaged over 3 independent Scans | Lowest run     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------- |
| **27 real appliance photos** (US and EU; English, Dutch and icon-only labels; straight, angled, wide and sideways shots)                             | **74.3%**                         | **71.4–73.0%** |
| **Works on appliance types it was never tuned on** (6 invented panels: coffee maker, kettle, AC remote, rice cooker, garage keypad, car seat heater) | **76.3–77.4%**                    | **70.0–73.3%** |

Ranges cover the builds measured on the same 3 saved Scans: the learned-words build (`24194da`),
main with answers in 8 languages, and main with the keypad-code check (below). The model's answers
vary from run to run, so the same code scores a little differently each time; the ranges say so
rather than quote the best run.

A goal passes when the steps reach the expected buttons in the order a person would press them, or
when the answer correctly says the appliance can't do it, asks the one right question, or reports a
missing button, as the answer key says.

## Method

- **33 photos, 93 goals:** 27 real appliance photos (20 English labels, 3 Dutch, 4 icon-only) and
  6 invented panels, rendered images of appliance types Panel was never tuned on.
- **3 independent Scans:** every photo was scanned three times (sets A, B and C), fresh each time,
  Quick check skipped and no tasks typed: the worst case for a new user. Each saved map's words were
  then learned once with the app's own code.
- **3 runs per goal on each Scan:** each goal was asked 3 times on each saved map, on-device first
  (Gemini Nano in desktop Chrome), the cloud fallback recorded as the answer path. That is 279
  answers per Scan set and 837 in all.
- **Lowest run:** the worst single run of the 9 (3 runs × 3 Scans).

## Learned words against the previous build

Both versions answered on the same saved Scans (paired), so the difference is the answering code,
not the Scan.

| Build                                        | 27 photos: average | Lowest run | Never-seen 6: average | Lowest run |
| -------------------------------------------- | ------------------ | ---------- | --------------------- | ---------- |
| Previous (fixed word lists, `bfa400a`)       | 73.9%              | 71.4%      | 75.6%                 | 73.3%      |
| This build (learned words with a safety net) | **74.3%**          | **71.4%**  | **77.4%**             | **73.3%**  |

**How often the safety net stepped in** (latest runs, 837 answers: the 27 photos on main with 8
languages, the never-seen 6 on main with the keypad-code check): **62 of 837 (7.4%)**. In those
answers it said "I couldn't find a … button" rather than use a stand-in (45, of which 9 were "make
popcorn" on the US oven), kept a named function on its own button rather than a substitute (7),
turned a hold into a press where the hold is a different function (4), or flagged an answer that
used only generic buttons for a goal the panel doesn't mention (15); one answer can count in more
than one. It doesn't make every answer right: the misses in the tables above are real.

## Main with answers in 8 languages, and the keypad-code check (2026-11-28)

The same 3 saved Scans (no new Scans), answered by main after the languages merge. The model-input
code is the same as the learned-words build.

| Scan set | 27 photos: pass | 27 photos: runs    | Never-seen 6: pass | Never-seen 6: runs | Never-seen 6 with keypad check | Runs               |
| -------- | --------------- | ------------------ | ------------------ | ------------------ | ------------------------------ | ------------------ |
| A        | 74.1%           | 73.0 / 76.2 / 73.0 | 76.7%              | 76.7 / 76.7 / 76.7 | 77.8%                          | 76.7 / 80.0 / 76.7 |
| B        | 74.1%           | 74.6 / 74.6 / 73.0 | 72.2%              | 73.3 / 73.3 / 70.0 | 73.3%                          | 73.3 / 73.3 / 73.3 |
| C        | 74.6%           | 74.6 / 73.0 / 76.2 | 80.0%              | 80.0 / 80.0 / 80.0 | 78.9%                          | 80.0 / 80.0 / 76.7 |
| Average  | **74.3%**       | lowest **73.0%**   | **76.3%**          | lowest **70.0%**   | **76.7%**                      | lowest **73.3%**   |

- **27 photos:** the same average (74.3%), with a higher lowest run (73.0%, was 71.4%).
- **Never-seen 6:** 76.3% before the keypad check. The drop is model variance, not the code: the
  AC remote's "set it to 21 degrees" failed 1 of 6 times on both the old and the new main (A/B on
  the same Scan), set C went up, and set A's first run stalled while the browser tab was in the
  background.
- **Set A rerun with the tab in front:** 77.8% (runs 76.7 / 80.0 / 76.7).
- **Keypad-code check:** "enter the code 1234" on the garage keypad was answered "Hold Lock for 3
  seconds" on 6 of 51 answers across all earlier runs, old builds included: the model picked the
  "lock" how-to. An answer to a goal that gives a code (a code word, or 4+ digits that are all keys
  on the pad) must now type it on the keypad, or the rules fall back. With the check: 9 of 9 answers
  "Press 1, 2, 3, 4, Enter".

## Per Scan set

| Scan set | 27 photos: pass | 27 photos: runs    | Never-seen 6: pass | Never-seen 6: runs |
| -------- | --------------- | ------------------ | ------------------ | ------------------ |
| A        | 73.5%           | 73.0 / 73.0 / 74.6 | 78.9%              | 80.0 / 76.7 / 80.0 |
| B        | 73.5%           | 74.6 / 74.6 / 71.4 | 75.6%              | 76.7 / 76.7 / 73.3 |
| C        | 75.7%           | 76.2 / 73.0 / 77.8 | 77.8%              | 76.7 / 76.7 / 80.0 |
| Average  | **74.3%**       | lowest **71.4%**   | **77.4%**          | lowest **73.3%**   |

## Never-seen appliance types, per panel

| Invented panel  | Goals | Set A | Set B | Set C | Average  | Lowest run |
| --------------- | ----- | ----- | ----- | ----- | -------- | ---------- |
| Rice cooker     | 5     | 100%  | 100%  | 100%  | **100%** | 100%       |
| Garage keypad   | 4     | 100%  | 100%  | 100%  | **100%** | 100%       |
| AC remote       | 6     | 78%   | 78%   | 72%   | **76%**  | 67%        |
| Car seat heater | 4     | 75%   | 75%   | 75%   | **75%**  | 75%        |
| Kettle          | 5     | 80%   | 60%   | 60%   | **67%**  | 60%        |
| Coffee maker    | 6     | 50%   | 50%   | 67%   | **56%**  | 50%        |

Every Scan named the garage keypad a microwave (or "microwave or keypad panel"); the answers are
still right because they use the buttons on the photo, not the appliance's name.

## Scan variance

The same answering code scored 73.5–75.7% on three fresh Scans of the same photos, and 75.6–78.9% on
the never-seen panels. Single photos swing much more: the wide microwave shot scored 0%, 100% and 0%
on the three Scans, the front-load washer 0%, 83% and 50%. A Scan that misses or merges one button
changes every answer that needs it; the Quick check after a Scan and tapping a missed button on the
photo fix exactly that, once, for that appliance. The one-time cloud Scan is still the biggest
source of error.

This is also why one Scan can't compare two versions of the answering code: on a single set the
gap between Scans is as large as the gap between versions. The comparison above ran both versions
on the same saved maps.

## Per photo (27 real photos)

Averaged over the 3 Scans; the three sets in brackets; "Before" is the previous build on the same
Scans.

| Photo                                     | Goals | Average | A / B / C      | Before |
| ----------------------------------------- | ----- | ------- | -------------- | ------ |
| Microwave                                 | 5     | 78%     | 73 / 80 / 80   | 80%    |
| Microwave (glare)                         | 2     | 83%     | 100 / 50 / 100 | 83%    |
| Microwave (wide)                          | 1     | 33%     | 0 / 100 / 0    | 33%    |
| Microwave (keypad)                        | 2     | 83%     | 100 / 100 / 50 | 83%    |
| Oven                                      | 3     | 44%     | 67 / 33 / 33   | 52%    |
| Built-in oven (icons, touch ring)         | 3     | 81%     | 67 / 78 / 100  | 70%    |
| Thermostat                                | 3     | 63%     | 44 / 67 / 78   | 59%    |
| Thermostat with buttons                   | 2     | 44%     | 50 / 33 / 50   | 44%    |
| Thermostat (dial)                         | 2     | 100%    | 100            | 100%   |
| Washer                                    | 3     | 78%     | 78             | 85%    |
| Washer (angle)                            | 1     | 44%     | 100 / 0 / 33   | 67%    |
| Washer (wide)                             | 1     | 67%     | 67 / 100 / 33  | 67%    |
| Front-load washer                         | 2     | 44%     | 0 / 83 / 50    | 44%    |
| Washer (Dutch labels)                     | 3     | 93%     | 89 / 89 / 100  | 89%    |
| Dryer                                     | 3     | 81%     | 100 / 67 / 78  | 81%    |
| Dryer (wide)                              | 1     | 100%    | 100            | 78%    |
| Dryer with dials                          | 2     | 33%     | 50 / 0 / 50    | 28%    |
| Dryer (Dutch labels)                      | 3     | 100%    | 100            | 100%   |
| Dishwasher (sideways photo)               | 2     | 94%     | 83 / 100 / 100 | 89%    |
| Dishwasher (top controls)                 | 2     | 67%     | 50 / 50 / 100  | 67%    |
| Dishwasher (Dutch labels, sideways photo) | 2     | 89%     | 100 / 100 / 67 | 100%   |
| Fridge (icons, front)                     | 2     | 33%     | 0 / 50 / 50    | 33%    |
| Fridge (icons, angle)                     | 2     | 50%     | 50             | 50%    |
| Air fryer (icons)                         | 3     | 70%     | 67 / 56 / 89   | 63%    |
| TV remote                                 | 3     | 100%    | 100            | 100%   |
| TV remote (EU)                            | 3     | 100%    | 100            | 100%   |
| Streaming TV remote                       | 2     | 83%     | 100 / 100 / 50 | 83%    |

## Demo flows on a Pixel (final build)

The judge APK of this build, on a Pixel, 3 runs each, every answer on device. The steps are word for
word the same as the previous build's:

| Goal                                               | Result                                                         |
| -------------------------------------------------- | -------------------------------------------------------------- |
| Microwave: "heat for 1:30"                         | **3/3**: Cook Time → 1 → 3 → 0 → Start                         |
| Microwave: "make toast"                            | **3/3**: "This microwave can't make toast."                    |
| Fridge: "set the fridge to 36 degrees"             | **3/3**: Refrigerator ▲ or ▼ until the display shows 36°       |
| Fridge: "make the freezer colder"                  | **3/3**: Freezer ▼                                             |
| Dishwasher: "run a heavy wash with sanitize"       | **3/3**: Heavy → Sanitize → Start                              |
| Dutch dryer: "quick dry, 40 minutes"               | **3/3**: the dial to Extra Snel 40' → Start                    |
| Dutch washer: "quick wash at 30 degrees"           | **3/3**: the quick dial position → 30°C → Start                |
| Dutch dishwasher: "quick wash with extra dry"      | **3/3**: power → Snel → Extra Droog → start                    |
| Dutch oven: "set a 10 minute timer"                | **3/3**: timer → "Turn the ring until the display shows 10:00" |
| Dutch air fryer: "keep warm" (button taught once)  | **3/3**: the keep-warm button                                  |
| Dutch thermostat: "set it to 20 degrees"           | **3/3**: "Turn the dial until the display shows 20°C"          |
| Dutch oven: "make popcorn" (it has no such button) | **3/3**: "I couldn't find a popcorn button", never a stand-in  |

Also 3/3: the Dutch air fryer straight after a fresh Scan, before its keep-warm button is taught:
"I couldn't find a keep warm button on this air fryer", never a stand-in.

The sample appliances ship with their learned words, and nothing is learned again when the app
starts; "Re-learn this appliance" in the ⋯ menu is the person's choice.

## What's next

Answers in the person's own language, sharing a scanned appliance with family, and smarter
thermostats (the heat/cool switch).

## Reproduce

See [tools/robustness/README.md](../tools/robustness/README.md). The photos, answer keys, saved maps
and run logs are git-ignored (they are transcribed from real photos). Note that
`node tools/robustness/report.mjs` writes a single-run report to this path; set `ROBUSTNESS_OUT` to
keep this summary.
