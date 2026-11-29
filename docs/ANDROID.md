# Panel for Android

`apps/android`: Kotlin, Jetpack Compose, package **`com.heartlinmachado.panel`**, minSdk 26 (the ML
Kit GenAI Prompt API minimum, also required by `firebase-ai-ondevice`). No Firebase Analytics.

## Versions (checked 2026-11-25 on Google Maven and Maven Central, not guessed)

| What                               | Version                          | Note                                                                                   |
| ---------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| Android Gradle Plugin              | 9.5.2                            | Built-in Kotlin, as in `tools/nano-check`                                              |
| Kotlin (+ Compose compiler plugin) | 2.4.0                            | ML Kit `genai-prompt` beta5 is compiled with Kotlin 2.4                                |
| Gradle / JDK                       | 9.9.2 / 21 (Homebrew openjdk@21) | Wrapper copied from nano-check                                                         |
| compileSdk / targetSdk / minSdk    | 37.1 / 36 / 26                   | Current AndroidX and Compose need compileSdk 37.1                                      |
| `firebase-ai`                      | 18.2.0                           | Latest (2026-11-11); same as BoM 35.2.0                                                |
| `firebase-ai-ondevice`             | 16.0.0-beta08                    | Latest (2026-11-11); **not in the BoM**, pinned; depends on `genai-prompt` 1.0.0-beta5 |
| `com.google.mlkit:genai-prompt`    | 1.0.0-beta5                      | Latest; the version `firebase-ai-ondevice` beta08 itself depends on                    |
| `firebase-appcheck-debug`          | 20.1.0                           | Debug provider (below)                                                                 |
| Compose BoM                        | 2026.11.01                       |                                                                                        |
| google-services plugin             | 4.6.0                            |                                                                                        |

Firebase's Android hybrid docs mark on-device inference **Experimental** (`@OptIn(PublicPreviewAPI::class)`);
the SDK never starts the model download itself (`FirebaseAIOnDevice.checkStatus()` / `download()`),
and the on-device request limit is 4,000 tokens.

## Firebase app

Registered with the CLI on 2026-11-25 (owner's OK): **Panel Android**, app ID
`1:470074965309:android:4b18acce8a25cf4c181954`, in project `second-look-3ed8c`.
`apps/android/app/google-services.json` was fetched with `firebase apps:sdkconfig` and is
**git-ignored**. Run Firebase CLI commands with `env -u GOOGLE_APPLICATION_CREDENTIALS` (that variable
points at an unrelated project).

## App Check: the debug provider

The demo APK is **sideloaded** (GitHub Releases, `adb install`), not installed from Google Play, so
**Play Integrity can't attest it**. The demo build uses the App Check **debug provider**: on first
launch the SDK makes a debug token and writes it to logcat; that token is added once in the Firebase
console, and the app's cloud calls (Scan, recipes, the online fallback) then pass App Check.

- Panel never logs, stores or commits the token itself; only the SDK prints it, once, to logcat.
- **Production** would ship through Google Play and use the **Play Integrity** provider instead.
- Each install makes its own token, so a judge's fresh install needs its token added too (open:
  see the console checklist).

## Compatibility spike (6a): it works, so Ask uses Firebase AI Logic hybrid

Pixel 11, Android 17 (API 37), AICore model **`nano-v4-full`** (ML Kit `getBaseModelName()`), status
AVAILABLE through both `FirebaseAIOnDevice.checkStatus()` and ML Kit. One prompt ("list the buttons to
press to cook for 1 minute 30 seconds"), `Spike.kt`, logged under `PANEL`:

| Mode             | `inferenceSource` | Time   | Answer                    |
| ---------------- | ----------------- | ------ | ------------------------- |
| PREFER_ON_DEVICE | **On Device**     | 259 ms | Cook Time, 1, 3, 0, Start |
| ONLY_ON_DEVICE   | On Device         | 218 ms | same                      |
| ONLY_IN_CLOUD    | In Cloud          | 4.2 s  | same                      |

So `firebase-ai-ondevice` 16.0.0-beta08 works with ML Kit `genai-prompt` 1.0.0-beta5 and nano-v4 on
this phone. **Decision: Ask uses Firebase AI Logic hybrid (PREFER_ON_DEVICE)**, the same routing as
the web app; Scan and the stall fallback use the same SDK in the cloud.

Things learned on the way:

- **On-device only works in the foreground.** With the phone locked or dozing, AICore refused with
  "[ErrorCode 30] Background usage is blocked", and PREFER_ON_DEVICE fell back to the cloud. Keep the
  screen on and Panel in front for measurements.
- **The debug token is logged at debug level** as "Firebase App Check debug token: …" (all buffers:
  `adb logcat -b all -d | grep "App Check debug token"`), together with a ready-made
  `firebase appcheck:debugtokens:create` command. Clearing the app's data makes a new token.
- Before the token was registered, cloud calls failed with "Firebase App Check token is invalid"
  (a clear error, no hang).

## Ask on device (6c)

- **Panels** live in Room (`panels.db`: map, tasks, recipes status, corrections as panel-core JSON)
  with the photo as a JPEG file in app storage. On this phone only: no sync, no sign-in.
- **Import:** the web app's **Export panel** button (on a panel's Ask screen) saves
  `<name>.panel.json`: format `panel.export` v1, the map, tasks, recipes status, corrections and the
  photo as base64. Android's **Import a panel file** opens the system file picker. The export file
  holds the photo, so like photos it never goes in git.
- **Routing** is the web's (`ask/AskPipeline.kt` ports `apps/web/src/ask/pipeline.ts`): on device
  when nano is ready; straight to the cloud (labelled) while it's checking, downloading or warming;
  an on-device call that stalls past 10 s is thrown away and the goal is answered in the cloud
  (20 s per call), unless "Only answer on this device" is on. Cloud calls check the Remote Config
  `cloud_checks_enabled` kill switch first.
- **The label comes from the response**, never from the requested mode: every call records
  `response.inferenceSource`, and one call that ran `IN_CLOUD` makes the answer "Answered online",
  even when it was asked PREFER_ON_DEVICE (`AskRoutingTest`).
- **The screen stays on while the Ask screen is open** (`FLAG_KEEP_SCREEN_ON`, Ask screen only):
  with the screen off, AICore blocks on-device calls as background use and the SDK quietly answers in
  the cloud.
- **Pre-warm:** opening a panel loads nano (`onDeviceExtension.warmUp()`); until it's loaded, Ask
  goes online and says so.
- **JSON on device:** ML Kit can only constrain output to compile-time `@Generable` classes, and
  panel-core's schemas are built per panel (the recipe-id enum). So on device the system text and the
  schema are written into the prompt; panel-core then validates in code and re-asks once, as it
  always does. Cloud calls send panel-core's system text and prompt unchanged with the schema
  enforced (`responseJsonSchema`).

### Pixel runs (2026-11-25, Pixel 11, nano-v4-full, panels imported from the web)

5 runs per flow. "Cold" = app force-stopped, then asked through the adb hook the moment the panel
opened (before nano had loaded), so it went online, labelled; "cold +3 s" = asked 3 s after opening.
Latency is the model time shown under the answer.

| Goal                                         | Right | Cold (asked at once)          | Cold +3 s        | Warm (4 runs)                                 |
| -------------------------------------------- | ----- | ----------------------------- | ---------------- | --------------------------------------------- |
| Microwave "cook for 1 minute 30 seconds"     | 5/5   | online, 4.0 s                 | on device, 1.0 s | on device, 0.91–0.96 s                        |
| Fridge "turn on fast cool"                   | 5/5   | online, 4.5 s                 | on device, 0.8 s | on device, 0.77–0.82 s                        |
| Dishwasher "run a quick cycle with heat dry" | 5/5   | online, **16.0 s**, fallback¹ | on device, 1.4 s | on device, 1.40–1.49 s                        |
| Microwave "make toast"                       | 1/1   |                               |                  | on device, 1.4 s: "This panel can't do that." |

¹ Same three steps, but the cloud model didn't pick the saved recipe, so the answer was composed
from the buttons and labelled "Suggested steps — check the display." Slowest run quoted.

Warm-up (`warmUp()`) took 22–53 ms when the panel opened. Every on-device answer was labelled "On
this device"; every online one "Answered online". `AnsweredWhereUiTest` (instrumented, on the Pixel,
2/2) shows "Answered online" when a PREFER_ON_DEVICE call reports `IN_CLOUD`.

### Fixes after the 6c runs (2026-11-26, web and Android)

- **Cold start waits for a loading model.** When on-device AI is loading (checking, downloading,
  warming; not missing or downloadable), Ask waits up to 3 s for it, showing "Getting ready…", before
  going online. Cold dishwasher on the Pixel, asked the moment the app opened: 3/3 on device, 1.54 s
  each (was online, 16.0 s, fallback).
- **Why the cloud didn't use the saved recipe:** the cloud call does run match-and-fill. For "run a
  quick cycle with heat dry" the cloud model answered `{"recipeId":"none"}`: the only task that fits
  is the code-written combo recipe ("run a {option} cycle with Heat Dry or Extended Dry"), and the
  model read its single `{option}` slot as unable to hold both choices. Nano picked it; panel-core
  fills each button's choice from the goal. **Fix (panel-core, both platforms):** `comboPick` — when
  the model picks no task, the one combo recipe whose cycle button and option button each have
  exactly one choice named in the goal is used, before composing. It is code, so device and cloud
  answer alike. Vectors: new `comboPick` section (7 cases). Forced online, 3 runs each: web 3/3
  recipe (7.4–22.8 s), Android 3/3 recipe (7.3–9.0 s, one call instead of two). The cloud model
  still says "none"; the code pick supplies the recipe.

## Scan with the camera (6d)

- **Photo:** CameraX (`LifecycleCameraController`, image capture only), or "Choose a photo instead".
  The JPEG is turned upright from its EXIF orientation, scaled to at most 1536 px and saved at
  quality 85, as on web.
- **Map:** one cloud call (ONLY_IN_CLOUD) with panel-core's `MAP_PROMPT` and `MAP_SCHEMA`, thinking
  LOW, temperature 0, kill switch first, 45 s limit, one retry; failures show the web's calm messages
  and photo tips (`teach/Learn.kt`). The schema converter handles nullable fields
  (`["number", "null"]`); a unit test converts every core schema.
- **Confirm step:** numbered boxes on the photo, "Add a missed button" (tap the spot, type its name),
  then one question per screen (`confirmQuestions`: what a button steps through, time per press,
  what holding does, low-confidence guesses), with "Skip the rest and keep my guesses", then the name.
- **Save:** the panel is saved at once (Room + the JPEG), so Ask works straight away; recipes are
  written in the background in 3 parallel parts (60 s each, one retry each), each part saved as it
  lands. Panels left without recipes are retried when the app next opens.

### Live Scan on the Pixel (2026-11-26)

The owner scanned their microwave with the Pixel camera, Quick check skipped, named "Microwave":
map **29 controls in 27.9 s**; recipes in the background, **11 recipes in 23.4 s** (3 parts). Then
"heat for 1:30", 3 runs: all on device, saved recipe, one call, 0.92–1.23 s, but **0/3 right**:
"Press 1 → 3 → 0 → Start Pause". The owner checked the real microwave: **Cook Time must be pressed
first.** The saved recipe had Cook Time; rule R2 dropped it, because R2 drops a time-group button
unless the goal has a time word, and its list missed the clock form "1:30" (it knew "1 minute 30
seconds"). Fixed in panel-core (TS and Kotlin): a clock-style time counts as a time word. New unit
tests and 2 vector cases; no existing vector changed. Re-run, 3 runs: **3/3 right**, "Press Cook
Time → 1 → 3 → 0 → Start Pause", on device, 0.96–1.16 s.

## Washer: live Scan on the Pixel (2026-11-26; not part of the holdout set)

The owner scanned their clothes washer with the Pixel camera, Quick check skipped (the old holdout
photo was not used): **9 controls in 13.6 s**, 13 recipes in the background. 2 runs per goal, all on
device:

| Goal                      | Path                         | Latency (total) | Answer                                                                                       |
| ------------------------- | ---------------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| "normal wash, warm water" | fallback (composed), 2 calls | 2.68–2.72 s     | Power → Turn cycle selector to Normal → Temp until Warm is lit → Start Pause / Add a Garment |
| "add an extra rinse"      | recipe, 1 call               | 0.53–0.55 s     | Press Extra Rinse                                                                            |
| "start a quick wash"      | recipe, 1 call               | 0.55–0.56 s     | Power → Turn cycle selector to Quick Wash → Start Pause / Add a Garment                      |

**Extra Rinse is read as a press** (no hold, no hold seconds); the owner confirmed on the real
washer that it is a press, so "add an extra rinse" is 2/2 right.
The scan read Signal as "hold 3 s: Lock/Unlock Controls". Not counted toward the holdout set.

## Dryer on the Pixel (2026-11-26, not a demo flow, no tuning)

Exported from the web app (Export panel), `adb push` to `/sdcard/Download/` and imported through the
debug hook. 2 runs per goal, all on device:

| Goal                                   | Path                                 | Latency (total) | Cycle question                                                             |
| -------------------------------------- | ------------------------------------ | --------------- | -------------------------------------------------------------------------- |
| "dry a normal load on medium heat"     | fallback (composed), 2 calls, 2 runs | 2.53–2.75 s     | none: "Turn Cycle to Normal Mixed Load" is a step                          |
| "timed dry for 40 minutes on low heat" | fallback (composed), 2 calls, 2 runs | 3.24–3.32 s     | asked: "Which cycle should the dial be on?" with the dial's printed cycles |

Both goals missed the saved recipes and were composed from the buttons, labelled "Suggested steps —
check the display". Steps: Power → Cycle to Normal Mixed Load → Temp until Medium → Start Pause; and
Power → Temp until Low → Time Dry until the display shows 40 minutes → Start Pause, with the cycle
asked back instead of guessed (R-rule: a dial step the model left out is asked, not invented).

**adb hooks are debug-only:** every hook (import, open, ask, cloud, spike) and the per-call logs are
behind `BuildConfig.DEV_HOOKS`, true only in a plain debug build. Release builds and the judge build
(built with `-Pjudge`, even as debug) have no hooks.

## Judge build (6e, 2026-11-26)

A separate build type, **`judge`**: release code (not debuggable), signed with a project key, no adb
hooks (`DEV_HOOKS` false), the demo panels bundled, and **one App Check debug token** registered
for the judge build (kept after judging), so every judge's install passes App Check.

```sh
cd apps/android
env -u GOOGLE_APPLICATION_CREDENTIALS ./gradlew :app:assembleJudge
# → app/build/outputs/apk/judge/app-judge.apk (18.8 MB, APK Signature Scheme v2)
```

It needs three **git-ignored** files in `apps/android/` (never committed, never printed):

| File                       | What                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `appcheck-debug-token.txt` | The judge App Check debug token (one UUID). Built into the judge APK only; debug builds don't get it.             |
| `judge.jks`                | The signing key. **Back it up**: an update that installs over the judges' copy must be signed with this same key. |
| `keystore.properties`      | The key's alias and passwords (random, made with `keytool`).                                                      |

Signing key is backed up outside the repo; updates to the judge APK must use the same key.

**How the token gets in:** at start-up the judge build writes the token into the SharedPreferences
entry the App Check debug provider reads (`com.google.firebase.appcheck.debug.store.<key>`,
`firebase-appcheck-debug` 20.1.0), before installing the provider. The provider's other route (a
`firebase_app_check_debug_token` string resource) is ignored in non-debuggable builds. Panel never
logs the token; note the SDK itself prints it to logcat once.

**Bundled panels** (first launch only, so Ask works with no import; deleting one keeps it deleted):
"Microwave (simulated Chinese labels)" (with its note), "Microwave", "Fridge", "Dishwasher". They're
made from a local backup of the Pixel's panels by `tools/judge-panels/bundle.py`, which **blurs the
brand badge and branded magnets** out of the fridge and dishwasher photos (away from every button,
so the boxes still line up). Output: `app/src/judge/assets/panels/` (git-ignored; the files embed
photos).

```sh
python3 -I tools/judge-panels/bundle.py .local-backup/pixel-20261126-0156 apps/android/app/src/judge/assets/panels
```

### Register the judge token (owner, once)

**Console:** [Firebase console](https://console.firebase.google.com/) → project **second-look-3ed8c**
→ **Build → App Check** → **Apps** tab → the Android app **Panel Android**
(`com.heartlinmachado.panel`) → its **⋮** (overflow) menu → **Manage debug tokens** → **Add debug
token** → name it `judge-2026` → paste the token → **Save**.

To copy the token without showing it on screen: `tr -d '\n' < apps/android/appcheck-debug-token.txt | pbcopy`

**Or the CLI** (the token is read from the file, never typed; `--no-save-local` keeps it out of the
CLI's local config):

```sh
cd firebase && env -u GOOGLE_APPLICATION_CREDENTIALS npx firebase-tools appcheck:debugtokens:create \
  "$(tr -d '\n' < ../apps/android/appcheck-debug-token.txt)" --display-name judge-2026 --no-save-local \
  --project second-look-3ed8c --app 1:470074965309:android:4b18acce8a25cf4c181954 > /dev/null
```

**Keep it after judging (owner's decision, 2026-11-29):** `judge-2026` stays registered past Dec 16,
2026, so the judge APK keeps working. To stop it later: same menu → Manage debug tokens → delete
`judge-2026`. The README says plainly that the judge APK carries a debug token.

### If the cloud refuses (token not registered, revoked, or App Check down)

- **Ask still works on device** on every saved panel (on-device AI doesn't use App Check).
- **Scan** shows "**Cloud features unavailable right now**": "Scanning a new appliance needs the
  cloud, which isn't available right now. Your saved panels still work, and questions are answered
  on this phone. Your photo is kept, so you can try again later."
- An Ask that had to go online (on-device AI not ready yet, or after a stall) and was refused shows
  the same heading instead of "I couldn't work that out" (unit tests: refused → calm; on device →
  still answers).

### Also in this step (all builds)

- **Delete panel** on the Ask screen, with a confirm ("Delete <name>? This removes its photo and
  saved answers from this phone. It can't be undone." · Delete / Keep it).
- **Read-aloud** with Android TextToSpeech, preferring a voice that needs no network: "Read all
  steps" (or "Read this step" in step mode, "Stop reading" while speaking). It says the English and
  where to look ("the button marked with Chinese characters"), then the safety line. Hidden if the
  phone has no English voice. Took well under the 1-hour budget.
- **Accessibility:** text is 18 sp or larger everywhere (the theme's smallest style is 18 sp); every
  button is at least 48 dp tall (56–64 dp for the main ones); dark and light themes follow the
  system, high contrast both ways; TalkBack: headings marked, answers in a polite live region,
  problems assertive, the photo has a description, "← Your panels" reads "Back to your panels".

### Not yet verified on the phone (morning, with the fresh install)

The judge APK hasn't been installed yet: that needs the debug build uninstalled (it's signed with a
different key), which wipes the Pixel's debug panels. They're backed up (database + photos) in
`.local-backup/pixel-20261126-0156/` (git-ignored). Read-aloud and the delete confirm weren't
checked on the phone either: the Pixel locked (PIN) overnight. Morning run, after registering the
token:

1. `adb uninstall com.heartlinmachado.panel` then `adb install apps/android/app/build/outputs/apk/judge/app-judge.apk`.
2. Open: Home lists the 4 bundled panels, the simulated one with its note.
3. Wait for "Ready on this device"; 2 runs each: Microwave (simulated Chinese labels) "heat for
   1:30"; Microwave "cook for 1 minute 30 seconds"; Fridge "turn on fast cool"; Dishwasher "run a
   quick cycle with heat dry".
4. Scan one photo (Choose photo) to confirm App Check passes with the registered token.
5. Read all steps; Delete panel → Keep it.

## Open

- **Judges' installs:** every install makes its own debug token, so a judge's sideloaded APK fails
  App Check on cloud calls (Scan, the online fallback) until its token is added. On-device Ask on
  imported panels doesn't need App Check. Options are the ones in the console checklist (reCAPTCHA
  Enterprise for Android, or a custom provider); not decided.
- **Plan for 6e (owner, 2026-11-25): a judge build.** One App Check debug token, made and registered
  in the console for judging only, is injected at build time from a git-ignored file (never in git,
  never printed), so every judge's install passes App Check. It stays registered after judging
  (owner, 2026-11-29), and the README says plainly that the judge APK carries a debug token.
  **Fallback** if that doesn't work: Ask works on device with demo panels bundled in the APK, and
  Scan shows a calm "cloud features unavailable" message instead of failing.
