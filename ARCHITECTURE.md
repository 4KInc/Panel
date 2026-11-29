# Architecture — Panel

> **Panel. Point, ask, press.** The expensive seeing happens once, in the cloud. Every question
> after that is answered on the device, privately, even offline.

Panel is an accessibility-first appliance assistant for low-vision users, older adults and anyone
facing an unfamiliar appliance. You photograph a control panel once ("Scan"); from then on you ask
for a task ("cook for 1 minute 30") and Panel highlights the buttons to press, in order, on your
own photo, with large-text steps you can have read aloud ("Ask").

Evidence for every design choice below is in [`tools/vision-spike/RESULTS.md`](tools/vision-spike/RESULTS.md)
(Panel rounds 1–5 and the holdout). Under the Sink and Second Look were tried and dropped; their
spike results stay there for the README's "what we tried" section.

## Routing table

| Step                            | Input                                                                                                                                    | Runs where                                                              | Firebase AI Logic mode                                                                                                                                                     | Why                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Scan 1** Fast map             | One photo of the panel                                                                                                                   | Cloud, once per appliance                                               | `ONLY_IN_CLOUD`, `gemini-3.8-flash`, thinking LOW, `box_2d`, ~5 tasks                                                                                                      | Reading a whole panel needs a large vision model; ~10 s to highlights              |
| **Scan 2** Tasks                | The fast map's control list (text, no photo)                                                                                             | Cloud, background                                                       | `ONLY_IN_CLOUD`, default thinking, ids constrained to the map                                                                                                              | Careful example tasks make on-device answers right; nobody waits for it            |
| **Scan 3** Clean map            | Map                                                                                                                                      | Device, plain code                                                      | —                                                                                                                                                                          | `canonicalizeMap`: stable ids (`digit_N`, `power`, `start`)                        |
| **Scan 4** Save                 | Map + photo                                                                                                                              | Device only                                                             | —                                                                                                                                                                          | Ask must work offline; the photo never leaves the device after Scan 1              |
| **Ask 1** Compose steps         | Goal (typed/spoken) + saved map                                                                                                          | Device                                                                  | `PREFER_ON_DEVICE`, `responseConstraint` = map ids enum (see privacy note)                                                                                                 | Private, instant, offline                                                          |
| **Ask 1b** Hang fallback        | Same goal + saved map, after an on-device call hangs (10 s), or at once while on-device AI isn't "Ready" (5f); the online call gets 20 s | Cloud if online and the kill switch is on; else one fresh on-device try | `PREFER_IN_CLOUD`, labelled "Answered online"; the hung call is aborted (the signal also goes into Chrome's on-device session and prompt options; the SDK doesn't pass it) | Every Ask produces an answer; offline it says "That took too long" after the retry |
| **Ask 2** Code checks           | Steps + map + goal                                                                                                                       | Device, plain code                                                      | —                                                                                                                                                                          | Round-5 `postCheck` fixes the on-device model's known mistakes                     |
| **Ask 3** Validate ids          | Steps + map                                                                                                                              | Device, plain code                                                      | —                                                                                                                                                                          | A step whose id isn't on the map is dropped; never show a made-up button           |
| **Manual** (stretch, not built) | Appliance name + visible model text                                                                                                      | Cloud, online only, labelled                                            | `ONLY_IN_CLOUD` + Google Search grounding                                                                                                                                  | Reference from the official manual; never feeds the answer (see below)             |

The fixed T1/T2 prompts, schemas, `canonicalizeMap`, `postCheck` and `scoreSteps` move from
`tools/vision-spike/src/flipped.ts` into a shared package (`packages/panel-core`) with their tests.

### Scan (once, online)

1. Take or pick a photo. Rotate upright from EXIF; downscale to 1536 px long side; JPEG.
2. **Fast map** call. When it returns (~10 s median in round 3), show the photo with every control
   highlighted and the line **"Learning your <appliance>…"**. The person can already ask.
3. **Tasks** run in the background (~15 s more; full map ~26 s median in round 4) as 3 parallel
   parts of about 5 recipes (main programs, settings, extras), each with a 60 s limit and one retry,
   each saved as it lands (5f). Until they land, Ask composes from the map's controls.
4. The confirm step checks the map: buttons found, options, added buttons and **hold functions**.
   For a control with printed hold text ("Hold 3 Sec", "3 s", "lock"), or an icon button on a panel
   that prints a hold time, it asks "What does holding <name> do?" with the printed choices plus
   "Nothing / not sure". The answer is saved as that control's hold function, so a goal like
   "fast cool" becomes "hold the fridge button 3 s".
5. The person confirms the appliance name ("Kitchen microwave"), editable.
6. Save. Web: IndexedDB (map JSON + photo blob). Android: Room for maps, files dir for photos,
   DataStore for settings. Maps stay on the device: no Firestore sync, no sign-in, Firestore
   rules deny all (owner decision, 2026-11-24).

### Ask (anytime, offline)

1. Goal typed or spoken (on-device speech only — see privacy note).
2. On-device Nano composes steps; the response constraint limits `controlId` to the saved map's ids.
3. Round-5 code checks (each switchable from Remote Config): power first when the panel's tasks start
   with it; drop timed controls the goal didn't ask for; drop Reset/Cancel/Clear unless asked;
   "hold" → "press" on lock buttons; keypad time digits computed from the goal.
4. Ids validated against the map; unknown ids dropped. Nothing left → "I couldn't work that out for
   this panel. Try saying it another way." Never a guessed button.
5. Show numbered highlights on the saved photo, large-text steps ("1. Press **Cook Time**"), and a
   **Read aloud** button. End steps with the safety line (below); a question or a can't-do has none.

### Privacy promises (and where the request had conflicts)

- **The photo goes to the cloud once, at Scan.** Voice stays on the device.
- **Questions:** Questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled. You can turn this off. The stall fallback (Ask 1b) sends the goal text and the saved map as
  text (control names, kinds, recipes), never the photo or its bytes (pinned by
  `apps/web/test/privacy.test.tsx`). "Only answer on this device" (Ask screen → Answer settings,
  off by default, stored on the device) turns every cloud answer off.
- **Conflict 1 — `PREFER_ON_DEVICE` sends the question to the cloud when Nano is missing.** Most
  judges' computers can't run Nano. Decision needed (see `docs/PLAN-PANEL.md`, open question 1):
  recommended — keep `PREFER_ON_DEVICE` so everyone gets an answer, label it on screen
  ("Answered online: this computer can't run the private on-device model"), and word the promise
  as "on devices that support on-device AI". The spike also found the SDK silently goes to the cloud
  even in `ONLY_ON_DEVICE` if `window.LanguageModel` is missing when the model is constructed
  (`apps/web/src/ai/hybrid.ts` comment, pinned by `test/noCloud.test.ts`) — the same guard applies.
- **Conflict 2 — Chrome's Web Speech recognition sends audio to Google by default.** Spoken goals
  must use on-device recognition only (Chrome: local processing option — **UNVERIFIED**, check the
  current API; Android: `SpeechRecognizer.createOnDeviceSpeechRecognizer`, API 31+). If it can't be
  guaranteed on a device, the mic button is hidden there. Read-aloud uses only voices with
  `localService === true` on web.
- **Conflict 3 — a manual check "against the official manual" needs the question to check the
  steps.** Recommended: fetch the manual digest **goal-agnostically at Scan time** (appliance name
  - model text only), show it as labelled reference ("From the manual, found online"), and never
    feed it into the answer — the spike's round 2 showed it made answers worse (A+manual 7/9 vs 9/9),
    and grounding found a manual only when the brand was visible.
- **Conflict 4 — Android on-device structured output can't take a per-map enum.** It needs static
  `@Generable` classes, so on Android `controlId` is a free string, validated against the map in
  code (step Ask 3) with one re-ask. Android T2 quality is **untested** in the spike.

### Safety and limits (always shown)

- Every answer ends with **"Check the display before pressing Start."**
- Panel never invents controls: every highlighted id exists in the saved map.
- No temperatures, times or settings beyond what the person asked; no advice on food safety, gas or
  electrical repairs. Panel guides button presses only.
- When the map is unsure (blurry, glare, cut-off), Scan says so and asks for another photo.

## Accessibility (requirements, not nice-to-haves)

- Text ≥ 18 px everywhere, three text sizes (reuse `ui/settings.ts`), high contrast (WCAG AA minimum,
  AAA for steps), never colour alone: highlights have numbers and a thick outline.
- Read-aloud for every step list; one tap to repeat.
- Tap targets ≥ 48 × 48 px; reachable one-handed (primary actions at the bottom on phones).
- Plain words, no appliance jargon ("the button that says Cook Time", not "the timer function").
- Screen readers: steps are a real ordered list; the photo has a text alternative listing the steps.
- Works with reduced motion; no time limits.

## Remote Config

| Parameter              | Type    | Default            | What                                                                                   |
| ---------------------- | ------- | ------------------ | -------------------------------------------------------------------------------------- |
| `cloud_checks_enabled` | BOOLEAN | `true`             | **Kill switch** for every cloud call (Scan, Tasks, Manual). Key kept.                  |
| `map_model`            | STRING  | `gemini-3.8-flash` | Scan 1 model                                                                           |
| `map_thinking_level`   | STRING  | `LOW`              | Scan 1 thinking level (the speed lever)                                                |
| `map_task_count`       | NUMBER  | `5`                | Example tasks in the fast map                                                          |
| `tasks_model`          | STRING  | `gemini-3.8-flash` | Scan 2 model                                                                           |
| `tasks_enabled`        | BOOLEAN | `true`             | Background tasks call on/off                                                           |
| `manual_enabled`       | BOOLEAN | `false`            | Grounded manual reference on/off                                                       |
| `code_checks`          | JSON    | all `true`         | `{canonicalIds, powerFirst, dropUnaskedTimed, dropReset, lockHoldToPress, timeDigits}` |

Kill switch off → Scan shows "Scanning new appliances is paused right now"; Ask on saved panels
keeps working. Second Look's `scam_pattern_hints`, `warning_banner`, `cloud_check_model` and
`wording_model` are removed.

## App Check (as configured)

- Web: `initializeAppCheck` before `getAI`; localhost uses the debug provider with the token from
  git-ignored `apps/web/.env.local`; elsewhere reCAPTCHA Enterprise. Limited-use tokens on AI Logic.
- Firebase enforced App Check for AI Logic in all projects on 2026-11-02; it can't be turned off.
- Android: no Play Integrity (APK via GitHub Releases). Provider order for the judges' APK:
  1. reCAPTCHA Enterprise for Android, if verified to work with AI Logic and sideloaded APKs;
  2. a custom provider backed by a small rate-limited Cloud Function behind the kill switch;
  3. never fixed secrets in the debug provider's storage.
- **Owner's decision (6e, 2026-11-26), replacing the order above for the judging window:** the
  judge APK carries one debug token, registered for the judge build. It stays registered after
  judging (owner's decision, 2026-11-29), so the APK keeps working; the README says so. It comes from a git-ignored file at build time and is never printed or committed
  ([docs/ANDROID.md](docs/ANDROID.md) → Judge build).
- App Check failure degrades calmly: Scan can't run, saved panels still work, no raw errors.

## Cloud failures degrade calmly

| What failed                                            | Scan                                                                                                                                            | Ask on a saved panel                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Kill switch off / App Check / offline                  | Calm note, photo kept to retry later                                                                                                            | Unaffected                                                                              |
| Fast map errors or times out (> 45 s)                  | One retry, then "Let's try another photo" with photo tips                                                                                       | Unaffected                                                                              |
| Tasks call fails (60 s per call, retried once)         | Map saved without them ("Panel saved. Some answers will be slower until setup finishes"); retried in the background next time the app opens     | Works (fewer tasks)                                                                     |
| Ask online fails (no Nano, or fallback; 20 s per call) | —                                                                                                                                               | Calm note; no guess                                                                     |
| On-device Ask call hangs (> 10 s)                      | —                                                                                                                                               | Cloud answer if online (labelled), else one fresh device try, then "That took too long" |
| Re-Scan reads the photo differently                    | Owner corrections re-applied by printed label, then by position on the photo; any that match nothing are asked about ("I couldn't find Sound…") | Unaffected                                                                              |

The spike saw 503 "deadline expired" on slow photos (75–160 s); Scan shows progress text and a
cancel button, never a spinner alone.

## Verified API surface (docs read 2026-11-23, still current for Panel)

### Web — Firebase AI Logic hybrid

- `firebase` 13.4.0; `import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai"`.
- `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`.
- `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })`; config fixed per instance.
- `onDeviceParams.promptOptions.responseConstraint` takes a JSON Schema → per-map `enum` of ids works.
- `inCloudParams.generationConfig`: `responseMimeType`, `responseJsonSchema`, `thinkingConfig.thinkingLevel`
  (`LOW` verified in the spike; `MINIMAL` rejected by `gemini-3.8-flash`).
- `result.response.inferenceSource` = `"ON_DEVICE" | "IN_CLOUD"` → shown on screen.
- `model.initializeDeviceModel(progress)` must start from a user gesture → status chip button.
- Availability: Chrome `LanguageModel.availability()` (`apps/web/src/ai/availability.ts`).
- On-device: single-turn, text ± images, structured output, no tools, ~9,216 tokens.
- Chrome desktop only for Nano (Windows 10/11, macOS 13+, Linux, Chromebook Plus); GPU > 4 GB VRAM
  or 16 GB RAM + 4 cores; ≥ 22 GB free disk.

### Grounding (Manual reference only)

- Cloud only. Display rules: render `searchEntryPoint.renderedContent` as provided, same width as
  the answer, sources inline; no other search results next to it.

### Android — Firebase AI Logic hybrid (Experimental)

- BoM `35.2.0`; `firebase-ai` 18.2.0; **`firebase-ai-ondevice:16.0.0-beta08` pinned** (not in BoM); minSdk 26.
- `OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE, …)` is `@PublicPreviewAPI`.
- On-device structured output needs `@Generable` + KSP (`firebase-ai-ksp-processor`) → see conflict 4.
- `FirebaseAIOnDevice.checkStatus()` / `download()`; the SDK does not auto-download.
- Limits: < 4,000 input tokens, keep output < 256 tokens, single-turn, foreground only, per-app
  quotas, not on unlocked bootloaders. A 30-control map with 15 tasks must be measured against the
  input limit (compact the prompt: ids + labels only, tasks trimmed to the nearest 5).
- `STABLE` Nano by default; Nano 4 (`PREVIEW*`) needs AICore Developer Preview enrollment.

### Models

`gemini-3.8-flash` for Scan and Manual (Remote Config can change it without a release).

## Identifiers and repository

- Repo `4KInc/Panel` (renamed from `4KInc/second-look` on 2026-11-24), **private** until the owner
  says otherwise.
- Android package: `com.heartlinmachado.panel` (renamed from `com.heartlinmachado.secondlook` on
  2026-11-24). Never put the git author's handle in package names, app ids or user-facing text.
- Commits are not rewritten unless the owner asks.

## Open questions

See `docs/PLAN-PANEL.md` → "Open questions for the owner".
