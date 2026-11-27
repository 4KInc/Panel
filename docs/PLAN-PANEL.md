# Panel — build plan (Wed 25 Nov web · Thu 26 Nov Android + draft submission)

Design: [ARCHITECTURE.md](../ARCHITECTURE.md). Rules: [CLAUDE.md](../CLAUDE.md). Evidence:
[tools/vision-spike/RESULTS.md](../tools/vision-spike/RESULTS.md) → "Panel holdout round 2".

**Gate passed (Tue night):** on 8 new goals the strict review was A 6/8, B 6/8, C 7/8, against a bar of 5/8. Invented ids were 0. So we **build as designed**. Answers that come from the compose fallback keep the wording **"Suggested steps — check the display."**

**Deadlines on record:** draft Thu 26 Nov, final Sun 29 Nov 23:59 ET. **No deploys** without the owner's OK.

## The design being built (v2, from `tools/vision-spike/src/panel2.ts`)

1. **Scan 1, fast map** (cloud, photo, thinking LOW, `box_2d`). Each control has kind, group, pressMode, holdSeconds, holdFunction, options, isIconOnly, confidence and mergedOrUncertain. The map also records the display's current value. Highlights show at about 10 s with "Learning your <appliance>…".
2. **Scan 2, confirm step** (UI, below). Corrections are stored in the map.
3. **Scan 3, recipes** (cloud, text, background): 10–15 parameterised recipes, plus one for each task the person says they usually do ("What do you usually do with this?").
4. **Ask** (device):
   1. Match-and-fill: pick a recipe id from an enum and fill its parameters; validated, with one re-ask.
   2. Code expands the recipe into presses.
   3. If no recipe matches, compose from the controls instead. This is validated with one re-ask and labelled as suggested steps.
   4. Rules R0–R7 run.
   5. Ids are validated against the map.
   6. The result: numbered highlights, large-text steps, read-aloud, and "Check the display before pressing Start."
5. **The round-5 lock rule is not ported** (hold → press on "Hold 3 sec" labels); pressMode and holdFunction replace it.

### Confirm step (UI spec)

- **First screen:** "I found N buttons: …. Did I miss any, or count two as one?" It shows the photo with every box numbered and lists all controls, not only the flagged ones. The holdout showed the model can mislabel buttons without flagging anything: on the dishwasher, two buttons were wrongly labelled with no flag.
- **Then each icon-only, merged or low-confidence control:** the model's guess for press and for hold, with "Yes", "Rename" and "Not a button" (status lights such as Clean or Sanitized).
- **Add a missed button:** tap its spot on the photo and name it; the box is drawn around the tap.
- **Split a merged box:** "This is 2 buttons"; the box is divided evenly and each part is named.
- **Corrections** are stored in the map (`confirmed: true`, renamed ids) and sent to the recipes call. A helper can do this step for the person, and "Skip" keeps the model's guesses.
- **Accessibility:** every question can be read aloud, large text, one question per screen.

## Tue night — before bed (≤ 30 min, no new runs needed)

- [ ] Owner reviews `tools/vision-spike/PANEL-HOLDOUT.md` and RESULTS.md → "Panel holdout round 2".
- [ ] Commit the spike, docs and runner (photos, goals and corrections stay git-ignored).

## Wed — web build (judged)

### 0. Archive Second Look (30 min)

1. Create branch `archive/second-look` from `main` and commit the uncommitted Phase 1 files there: `apps/web/**` except `.env*`, plus `eslint.config.js` and `pnpm-lock.yaml`. Push, and tag it `second-look-final`. No history rewrite on `main`.
2. On `main`, remove or replace files as below, then run `pnpm install` and get the tests green.

| Path                                                                                                                                                              | Action                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`, `shared/*`, `firebase/seed/`, `eval/`                                                                                                            | **Remove** (archived)                                                                                                                                                                                                   |
| `apps/web/src/pipeline/`, `src/samples/`, `ui/PasteScreen.tsx`, `ui/ResultScreen.tsx`, `ui/copy.ts`, `ui/App.tsx`                                                 | **Replace** with Panel screens                                                                                                                                                                                          |
| `apps/web/src/ai/record.ts`, `validated.ts`                                                                                                                       | **Keep, retarget** (timing and re-ask-once stay; drop the Second Look types)                                                                                                                                            |
| `apps/web/src/firebase/app.ts`, `config.ts`, `ai/availability.ts`, `ui/StatusChip.tsx`, `ui/settings.ts`, `test/noAnalytics.test.ts`, `test/availability.test.ts` | **Reuse as-is**                                                                                                                                                                                                         |
| `apps/web/src/ai/hybrid.ts`                                                                                                                                       | **Rework**: models `mapModel`, `recipesModel` and `askModel` (`PREFER_ON_DEVICE`); `manualModel` is a TODO only (stretch, Fri–Sun); keep the "construct the device model only when `window.LanguageModel` exists" guard |
| `firebase/firestore.rules`                                                                                                                                        | **Replace**: deny all (Panel stores nothing in Firestore)                                                                                                                                                               |
| `firebase/remoteconfig.template.json`                                                                                                                             | **Replace** with the Panel parameters (kill switch key kept; `code_checks` toggles R1–R7)                                                                                                                               |
| `README.md`, `TESTING.md`                                                                                                                                         | **Rewrite** for Panel, including a "What we tried" section (generic names)                                                                                                                                              |

### 1. `packages/panel-core` (1.5 h)

- **Move from `tools/vision-spike/src/panel2.ts`** with its 30 tests: map types, T1 v2 prompt and schema, `fromRawMap2`, `canonicalize2`, corrections, `confirmQuestions`, recipes prompt and schema, `cleanRecipes`, match and compose prompts and schemas, `validateFill`, `validateCompose`, `expandRecipe`, `applyRules`, `stepWords` and `SAFETY_LINE`.
- **Fold in the four fixes the holdout found.** Each one is general and needs a synthetic-map test:
  1. A dial's printed positions become its `options`, and a `turn_to <position>` step is added.
  2. Recipe-mismatch guard: if expansion drops a cycle the goal didn't name, or misses one it did, fall back to compose.
  3. Reject a `set_number` recipe without arrow ids at Scan time and re-ask once.
  4. `validateFill` rejects unknown keys.
- **Export JSON test vectors** (map, goal, steps → expected steps) to `shared/panel-vectors/` for the Kotlin port.

### 2. Scan flow (3 h)

- **Photo input:** camera or file, EXIF-upright, 1536 px.
- **Fast map:** kill-switch guard, then `mapModel`. Show highlights and "Learning your <appliance>…".
- **Confirm step:** the spec above.
- **Recipes:** `recipesModel` in the background, with the optional "What do you usually do with this?" field. Name the appliance, then save.
- **Storage:** IndexedDB only (map JSON plus photo blob). Maps stay on the device: no Firestore sync, no sign-in.
- **Failures:** degrade calmly (ARCHITECTURE.md table); 45 s timeout plus one retry; a cancel button; progress text, never a spinner alone.

### 3. Ask flow (2.5 h)

- **Input:** panel picker, then a goal box. The mic uses on-device speech only and is hidden where that can't be guaranteed.
- **Answer pipeline:** match-and-fill, then expand, or the compose fallback; then rules and validation.
- **Result screen:**
  - numbered, thick-outlined highlights with the rest dimmed;
  - steps as an ordered list in plain words: "Press Cycles until Quick is lit", "Hold Fridge for 3 seconds", "Press ▲ 3 times";
  - a Read aloud button using local voices only;
  - the safety line;
  - the fallback label when the answer came from the fallback;
  - "Answered on this device" or "Answered online", from `inferenceSource`.

### 4. Accessibility pass and tests (1.5 h)

- **Accessibility:** axe on Scan, Confirm, Ask and Result; keyboard-only; 200 % zoom; three text sizes; screen-reader order.
- **Tests:**
  - kill switch off → Scan paused, Ask works;
  - App Check failure → calm screen;
  - an invented id is never rendered;
  - the safety line is present whenever there are steps (never on a question or a can't-do);
  - the fallback label shows when expected;
  - no network calls during Ask when on-device AI is available (mock fetch);
  - no Analytics.

### 5. Wed evening (1 h)

- **End-to-end run:** the 9 spike photos and 8 holdout photos in desktop Chrome with Nano; record latencies in `docs/DEMO-NOTES.md`.
- **Video takes:** screenshots and video takes with brand badges cropped.
- **Ask the owner before:** the Hosting deploy and the Remote Config publish.

## Thu — Android, then the draft submission

### 1. Android (5 h, time-boxed: cut scope at 2 pm)

- **Setup:** Kotlin + Compose, minSdk 26, BoM 35.2.0, `firebase-ai` plus `firebase-ai-ondevice:16.0.0-beta08` (pinned).
- **Measure Nano first:** before building any UI, run match-and-fill for the 16 holdout goals on the Pixel (8 from the first set, 8 from the second) and record the strict score. Android on-device quality has never been measured.
- **Structured output:** on-device structured output needs `@Generable`, so there's no per-map enum. Instead: JSON in the prompt, then `validateFill` / `validateCompose` in Kotlin, with one re-ask. Inputs must stay under 4,000 tokens, so trim the recipe list to ids plus goals.
- **Port the logic:** `expandRecipe`, `applyRules` and validation go to Kotlin, checked against the same JSON vectors.
- **Storage and flows:** Room for maps, files for photos, DataStore for settings. Scan and Confirm reuse the cloud prompts.
- **App Check:** try reCAPTCHA Enterprise for Android on a sideloaded APK. Otherwise, a custom provider, which needs a Function deploy and the owner's OK. Otherwise, ship Android as "Ask on saved panels + Scan on the web" and say so.
- **Accessibility:** TalkBack, 200 % font scale, one-handed reach.

### 2. Draft submission (3 h)

- **README:**
  - what Panel is, the hybrid story and the routing table;
  - privacy promises in honest wording, including the "Answered online" fallback;
  - accessibility;
  - the evidence table (holdout rounds 1 and 2);
  - "What we tried": Second Look, Under the Sink, on-device vision. Generic names only.
- **Video:**
  1. Scan a microwave: highlights at ~10 s, then the confirm step.
  2. Turn on airplane mode.
  3. Ask "cook for 1 minute 30" and get highlights plus read-aloud.
  4. Ask "fast cool" on the fridge: "Hold Fridge for 3 seconds".
  5. No brand badges in frame.
- **Release:** a GitHub release with the APK if App Check is settled. **Repo visibility changes only when the owner says so.**
- **Fri–Sun:** buffer before the final deadline, for Android polish and the video.

## Owner answers (2026-11-24)

1. **Ask fallback:** keep `PREFER_ON_DEVICE`; when the answer came from the cloud, label it "Answered online".
2. **Manual reference:** skipped for now; stretch goal Fri–Sun. No `manualModel` yet, only a TODO.
3. **Firebase Android app:** none registered yet. The owner registers `com.heartlinmachado.panel` on Thursday morning; Android Firebase work waits for its `google-services.json`.
4. **Firestore sync:** cut. Maps stay on the device (IndexedDB); no Anonymous Auth; Firestore rules deny all.
5. **Confirm-step answers:** the owner adds the dishwasher's stepping order and the speaker's hold function on Wednesday; "press until <light> is lit" stays.
