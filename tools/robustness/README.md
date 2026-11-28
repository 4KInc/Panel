# Robustness harness

Measures Panel across languages, continents, appliance types and control types on real photos, and
writes [docs/ROBUSTNESS.md](../../docs/ROBUSTNESS.md). Nothing here is tuned to a photo: it runs the
app's own Scan and Ask code.

## Inputs (git-ignored, outside the repo)

Every `~/Documents/pixel-photos*` folder (or the folders you pass to `serve.mjs`). Each holds the
photos and a `goals.json`:

```json
{
  "language": "Dutch",
  "continent": "Europe",
  "photos": [
    {
      "file": "washer.jpg",
      "name": "washer (Dutch labels)",
      "appliance": "front-load washer",
      "unit": "optional: groups photos of the same appliance",
      "goals": [
        {
          "goal": "quick wash",
          "accept": [["Quick|Snel", "Start"]],
          "controls": ["dial", "button"]
        },
        { "goal": "make toast", "accept": ["cant"], "controls": ["button"] }
      ]
    }
  ]
}
```

- `accept`: the answers that pass. A list is the steps in order, one entry per step; `A|B` means
  either word, `A & B` means both in the same step. Words match the step as shown (printed text or
  its English meaning), whole words, ignoring case. `"cant"`, `"question"` and `"missing"` pass when
  the answer says it can't, asks one question, or couldn't find the button.
- `controls`: the control types the goal exercises (button, dial, stepper, press-until-lit, hold,
  two-button hold, icon-only, touch ring).
- A folder whose `goals.json` is `{"skip": "why"}` is listed as not counted.

## Never-seen appliance types

`neverseen/` holds six invented, brand-free panels (coffee maker, kettle, air-conditioner remote,
rice cooker, garage door keypad, car seat heater) drawn by `render.py`, and their `goals.json`.
Nothing in Panel's code names them: they test that every appliance is learned from its photo.

```sh
python3 -I tools/robustness/neverseen/render.py ~/Documents/pixel-photos-neverseen
cp tools/robustness/neverseen/goals.json ~/Documents/pixel-photos-neverseen/
```

## Run

```sh
pnpm --filter web dev                       # http://localhost:5173 (desktop Chrome with on-device AI)
node tools/robustness/serve.mjs             # photos + goals on 127.0.0.1:8766, results to out/
# In a Chrome tab on the dev server, in the console:
#   (await import("/@fs/<repo>/tools/robustness/runner.ts")).run({ reps: 3 })
#   window.__rob                             # progress
#   .run({ reps: 3, reuseMaps: true })       # Ask only, on the maps an earlier run saved
node tools/robustness/report.mjs            # newest finished run → docs/ROBUSTNESS.md
```

For each photo: the photo check, the Scan (cloud, Quick check skipped, no tasks typed), then each
goal asked `reps` times on the same saved map, on-device first with the cloud fallback recorded as
the answer path. Each run writes `out/run-<time>.jsonl` and the maps to `out/maps/` (git-ignored:
they are transcribed from real photos).

## Scoring

A goal passes only on an exact match with an accepted answer. Scores are given per language,
continent, appliance type and control type, with the pass rate, the **lowest run** (the worst of the
repeated runs, the number quoted), latency p50/p95 and the answer path. A failed Scan fails every
goal for that photo.
