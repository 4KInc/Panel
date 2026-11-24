# Architecture

> **The one rule: the message never leaves the device. Only indicators do.**

Second Look reads a suspicious message on the user's own device (Gemini Nano through Firebase AI
Logic, `ONLY_ON_DEVICE`, plus deterministic regex), reduces it to a small typed `Indicators` object
in a single privacy gate, and only then checks those indicators online (Firebase AI Logic,
`ONLY_IN_CLOUD`, Google Search grounding). The final outcome is decided by plain, tested code.

## Routing table

| Step                                         | Input                                                   | Runs where                 | Firebase AI Logic mode                    | Why                                             |
| -------------------------------------------- | ------------------------------------------------------- | -------------------------- | ----------------------------------------- | ----------------------------------------------- |
| 1. Red-flag checklist + indicator extraction | Full message                                            | Device                     | `ONLY_ON_DEVICE`                          | Message is private; must never leave the device |
| 1b. Regex backstop                           | Full message                                            | Device, plain code         | —                                         | Small models miss formats; code doesn't         |
| 2. Privacy gate                              | Step 1 output + message                                 | Device, plain code         | —                                         | Emits only allowed indicator fields             |
| 3. Official contact lookup                   | Claimed org (allow-listed key)                          | Firestore read             | —                                         | Curated, never model-generated                  |
| 4. Indicator check                           | `Indicators` only                                       | Cloud                      | `ONLY_IN_CLOUD` + Google Search grounding | Needs fresh public information                  |
| 5. Plain-language verdict wording            | Flags + indicators + step 3/4 results (no message text) | Cloud; device when offline | `PREFER_IN_CLOUD`                         | Best wording online; still works offline        |
| 6. Final outcome                             | All of the above                                        | Device, plain code         | —                                         | Deterministic; the model never decides alone    |

Source of truth in code: [`packages/core/src/routing.ts`](packages/core/src/routing.ts).

## Repository map (Phase 0 state)

| Path                         | What                                                                                   | Status                      |
| ---------------------------- | -------------------------------------------------------------------------------------- | --------------------------- |
| `shared/schemas/*.json`      | JSON Schemas for `RedFlags`, `Indicators`, `CloudCheck` — shared by web and Android    | ✅                          |
| `shared/prompts/*.md`        | Prompt templates (on-device red flags, cloud indicator check)                          | ✅                          |
| `shared/regex/patterns.json` | Phone / link / PII patterns + keyword hints, JS- and Java-compatible                   | ✅                          |
| `shared/orgs.json`           | Organisation allow-list (keys + aliases, no contact details)                           | ✅                          |
| `packages/core`              | Zod schemas, regex backstop, **privacy gate**, cloud payload builder, verdict, routing | ✅ 75 tests, 100% lines     |
| `firebase/`                  | `firebase.json`, Firestore rules, Remote Config template, directory seed + `VERIFY.md` | ✅ (seed all `TODO_VERIFY`) |
| `apps/web`                   | Vite + TS web app (judged)                                                             | Phase 1–2                   |
| `apps/android`               | Kotlin + Compose                                                                       | Phase 3                     |
| `apps/extension`             | Chrome MV3 thin shell                                                                  | Phase 5                     |
| `eval/`                      | 120 fictional messages, results, README table renderer                                 | Phase 2/4                   |

## The privacy gate

[`packages/core/src/privacy/gate.ts`](packages/core/src/privacy/gate.ts) — `runPrivacyGate({ message, device, channel })`.

- Returns a **branded, deep-frozen** `Indicators` object. The brand can only be minted inside the
  module; the cloud payload builder ([`payload.ts`](packages/core/src/privacy/payload.ts)) takes
  `Indicators` only (passing a `string` is a compile error) and re-checks at runtime, via a
  `WeakSet`, that the object really came from the gate.
- **Phones** are E.164 numbers that deterministic code found in the message (regex →
  `libphonenumber-js` validation). A number is rejected when an account/card/code/order word is the
  most recent cue before it in the same sentence; bare digit runs also need an explicit call cue.
- **Websites** are registrable domains (public-suffix list via `tldts`) of links deterministic code
  found. Paths, queries, fragments, subdomains, IPs, email domains and file-like names are dropped.
- **Model-suggested phones/links are never trusted on their own**: if the on-device model reports a
  value the deterministic scan didn't find, it is dropped (and a value-free note is recorded). This
  stops a model from leaking a name or account number by mislabelling it as an indicator.
- **Organisation** is sent only as a key from [`shared/orgs.json`](shared/orgs.json), never as text.
- A final zod check fails closed if the gate ever produces an out-of-shape object.

Tests: [`test/gate.property.test.ts`](packages/core/test/gate.property.test.ts) (fast-check)
plants random fictional names, street addresses, emails, dates of birth, 8–19-digit account and
card numbers and one-time codes, including right after call cues and inside link query strings,
and asserts none of them appears in `JSON.stringify(indicators)` or in the exact cloud request
prompt — also when the on-device model output is adversarial (PII stuffed into
`claimedOrganisation`, `phones`, `links`). The tests were mutation-checked: disabling the
account-context rule or passing raw organisation text makes them fail.

## Verified API surface (docs read 2026-11-23)

The brief asked to verify every API name before coding. The docs win over the brief; differences
are listed in the next section. "UNVERIFIED" means the docs didn't say and we must test it.

### Web — Firebase AI Logic hybrid

Sources: [hybrid/web/get-started](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started),
[configuration-options](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options),
[generate-structured-output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output),
[Chrome: Firebase AI Logic](https://developer.chrome.com/docs/ai/firebase-ai-logic),
[Chrome: Prompt API](https://developer.chrome.com/docs/ai/prompt-api),
[Chrome: get started](https://developer.chrome.com/docs/ai/get-started).

- Package `firebase` (current npm: 13.4.0). Hybrid needs ≥ 12.5.0; default hybrid cloud model from 13.0.0.
- `import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai"`.
- `const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`
  (`useLimitedUseAppCheckTokens` needs ≥ 12.14.0; enables replay protection).
- `getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE | PREFER_ON_DEVICE | ONLY_IN_CLOUD | PREFER_IN_CLOUD, onDeviceParams, inCloudParams })`.
  Config is fixed per model instance → we build three instances (`deviceModel`, `cloudCheckModel`, `wordingModel`).
- `onDeviceParams`: `{ createOptions: { temperature, topK, expectedInputs, expectedOutputs, initialPrompts: [{ role: "system", ... }] }, promptOptions: { responseConstraint } }`.
  `responseConstraint` takes a Firebase `Schema` or plain JSON Schema → our `redflags.schema.json` can be passed directly.
- `inCloudParams`: `{ model, generationConfig: { responseMimeType, responseSchema, maxOutputTokens, ... } }`, `tools: [{ googleSearch: {} }]`.
- Which backend ran: **`result.response.inferenceSource`** = `"ON_DEVICE"` | `"IN_CLOUD"` → `resolveRanOn()` in `routing.ts`.
- Model download: `model.initializeDeviceModel(progress => …)` (progress 0–1). Must be called **on or after a user interaction** and before prompting.
- Availability: no SDK method documented → use Chrome's `LanguageModel.availability()` →
  `"unavailable" | "downloadable" | "downloading" | "available"` for the status chip.
- On-device supports single-turn text (± images), streaming, structured output. **No tools, no multi-turn.** Token budget **9,216**.
- Chrome: Firebase docs say Chrome Desktop 139+ with `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`; Chrome docs say the Prompt API shipped on the web in **Chrome 148** (temperature/topK still in an origin trial). Desktop only (Windows 10/11, macOS 13+, Linux, Chromebook Plus); GPU > 4 GB VRAM **or** 16 GB RAM + 4 cores; ≥ 22 GB free disk; unmetered network for the first download.
- Cross-origin iframes need `allow="language-model"` (relevant for the extension side panel).

### Google Search grounding

Sources: [grounding-google-search](https://firebase.google.com/docs/ai-logic/grounding-google-search),
[search suggestions requirements](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/grounding/grounding-search-suggestions).

- Cloud only (tools are unsupported on-device) → step 4 uses `ONLY_IN_CLOUD`.
- Grounding + `responseSchema` together: Gemini API docs list it as Preview for Gemini 3/4; through the Firebase SDK **UNVERIFIED**, and a community report says grounding metadata can come back empty with structured output. **Plan:** ask for JSON in the prompt (no `responseSchema`), validate with zod (`parseCloudCheck`), re-ask once on failure.
- **Display requirements we must implement:** render `groundingMetadata.searchEntryPoint.renderedContent` exactly as provided (no style changes), visible whenever the grounded answer is shown, same width as the answer; a chip tap goes straight to Google results; no other search results next to it; show sources (`groundingChunks[].web.{uri,title}`) inline and in aggregate; follow Google brand guidelines.

### App Check

Sources: [ai-logic/app-check](https://firebase.google.com/docs/ai-logic/app-check),
[web reCAPTCHA Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider),
[web debug](https://firebase.google.com/docs/app-check/web/debug-provider),
[Android debug](https://firebase.google.com/docs/app-check/android/debug-provider).

- **Firebase enforced App Check for AI Logic in all projects on 2026-11-02; it can't be un-enforced.**
- Web: `initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true })` from `firebase/app-check`, **before** `getAI`.
  Local: set `self.FIREBASE_APPCHECK_DEBUG_TOKEN` (to `true`, or to the registered token from git-ignored `.env.local`) before `initializeAppCheck`. Never add `localhost` to the reCAPTCHA key's domains.
- Android: **no Play Integrity** (the APK ships through GitHub Releases). Debug builds use `DebugAppCheckProviderFactory` (artifact `com.google.firebase:firebase-appcheck-debug`); the provider for the judges' release APK is under review — see [Android App Check](#android-app-check-provider-under-review-settle-in-phase-3).
- Whether on-device calls touch App Check at all: **UNVERIFIED** (App Check is verified server-side, so presumably not). We initialise it regardless because `PREFER_*` modes can reach the cloud.

### Android — Firebase AI Logic hybrid (Experimental)

Sources: [hybrid/android/get-started](https://firebase.google.com/docs/ai-logic/hybrid/android/get-started),
[configuration-options](https://firebase.google.com/docs/ai-logic/hybrid/android/configuration-options),
[generate-structured-output](https://firebase.google.com/docs/ai-logic/hybrid/android/generate-structured-output),
[OnDeviceConfig reference](https://firebase.google.com/docs/reference/kotlin/com/google/firebase/ai/OnDeviceConfig),
[Android release notes](https://firebase.google.com/support/release-notes/android),
[ML Kit Prompt API](https://developers.google.com/ml-kit/genai/prompt/android/get-started),
[ML Kit GenAI overview](https://developers.google.com/ml-kit/genai).

- Gradle: Firebase BoM `35.2.0`; `com.google.firebase:firebase-ai` (18.2.0);
  **`com.google.firebase:firebase-ai-ondevice:16.0.0-beta08` (not in the BoM — pin it)**.
  minSdk: `firebase-ai` 24, `firebase-ai-ondevice` 26 → **minSdk 26**.
- `Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true).generativeModel(modelName = …, generationConfig = …, onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE, maxOutputTokens = …, modelOption = …))`.
  `OnDeviceConfig` is `@PublicPreviewAPI` → `@OptIn(PublicPreviewAPI::class)`. `modelName` is required except for `ONLY_ON_DEVICE`.
- `PREFER_IN_CLOUD` on Android falls back to on-device **only when offline** (fits step 5).
- Status / download: `FirebaseAIOnDevice.checkStatus()` → `OnDeviceModelStatus.UNAVAILABLE | DOWNLOADABLE | DOWNLOADING | AVAILABLE`; `FirebaseAIOnDevice.download().collect { DownloadStarted | DownloadInProgress | DownloadCompleted | DownloadFailed }`. The SDK does **not** auto-download.
- `response.inferenceSource` (`InferenceSource.ON_DEVICE | IN_CLOUD`) is available on Android too.
- Model options: `OnDeviceModelOption.STABLE` (default, nano-v3/v2), `PREVIEW` (`nano-v4-full`), `PREVIEW_FAST` (`nano-v4-fast`). **Nano 4 requires enrolling in the AICore Developer Preview.** Pixel 11 is listed as a Gemini Nano 4 device.
- Limits: < 4,000 input tokens per request, keep output < 256 tokens, single-turn, **foreground only** (`BACKGROUND_USE_BLOCKED`), per-app quotas (`BUSY`, `PER_APP_BATTERY_USE_QUOTA_EXCEEDED`), not supported on unlocked bootloaders.
- Warm-up: `warmUp()` exists on the on-device extension (how to obtain it: UNVERIFIED). `baseModelName`: **not documented in Firebase**; ML Kit `Generation.getClient().getBaseModelName()` has it.

### Remote Config

- Template shape `{ parameters: { name: { defaultValue: { value }, valueType, description } } }` → [`firebase/remoteconfig.template.json`](firebase/remoteconfig.template.json); referenced from `firebase.json` (`"remoteconfig": { "template": … }`).
- Web: `getRemoteConfig`, `fetchAndActivate`, `getValue(rc, key).asBoolean()/asString()`, `rc.settings.minimumFetchIntervalMillis`, `rc.defaultConfig`.
- `firebase deploy --only remoteconfig` — **UNVERIFIED** in current CLI docs; will confirm before the live demo beat.

### Models

[Firebase AI Logic models](https://firebase.google.com/docs/ai-logic/models): `gemini-3.8-flash` (featured, stable) for the grounded check; `gemini-3.5-flash-lite` (hybrid default) for wording. Both support grounding and structured output. Both are Remote Config parameters, so they can change without a release.

## Where the docs changed the brief

1. **Android structured output on device needs `@Generable` Kotlin data classes + the KSP processor** (`com.google.firebase:firebase-ai-ksp-processor`); a raw JSON Schema works only for `ONLY_IN_CLOUD`. The JSON Schemas stay the source of truth; Phase 3 adds a unit test asserting the Kotlin classes mirror them.
2. **"Gemini Nano 4" on the Pixel needs AICore Developer Preview enrollment** (`OnDeviceModelOption.PREVIEW*`). Without it we get the `STABLE` Nano model. Either is fine for the app; the video wording should match whichever runs.
3. **No `baseModelName` in the Firebase Android SDK** — the "About this device" panel will read it from ML Kit's `getBaseModelName()` (small extra dependency, display only; AI calls stay on Firebase AI Logic).
4. **Web: `initializeDeviceModel()` must be triggered by a user gesture**, so the model-status chip has a **"Get on-device AI"** button that starts the download (see [Web on-device model](#web-on-device-model-status-chip)).
5. **Grounding + responseSchema may not combine in the SDK** → prompt-for-JSON + zod validation + one retry (already allowed by the brief).
6. **App Check is already enforced** for AI Logic project-wide; we add **limited-use tokens** for replay protection.
7. Toolchain: TypeScript pinned to **6.0.3** because `typescript-eslint` 8.74 supports `<6.1`.

## Stricter than the brief (approved by the project owner, 2026-11-23)

- **Organisation is sent only as an allow-listed key.** The brief allowed a normalised free-text name for unknown organisations; a model can put a person's name there ("Grandson Michael"), so unknown organisations are dropped instead.
- **Phones and websites must be found by the deterministic regex scan** — values suggested only by the model are dropped.
- Degraded mode never returns `NO_SIGNS_FOUND` when the message has a phone number or website.

## Plan decisions (2026-11-23)

### Identifiers

- Android package name: **`com.heartlinmachado.secondlook`** — used for `applicationId`, `namespace`,
  the Kotlin package root, the Firebase Android app registration and all docs.
- The repository stays **private** under the `4KInc` org (a personal org) until the owner says to make it public.

### Android App Check: provider under review (settle in Phase 3)

The APK is distributed through GitHub Releases, not Google Play, so Play Integrity is not used.
Debug builds on the owner's phone use the debug provider with the owner's personal token (Gradle
property `secondLookAppCheckDebugToken`, git-ignored). For the **release APK that judges install**, the
owner's decision order is:

1. **First choice — reCAPTCHA Enterprise as the Android App Check provider.** The AI Logic App Check
   page lists it as an Android provider. In Phase 3, verify in the current docs that it is supported
   for Android **with Firebase AI Logic** and that it **works for sideloaded APKs** (no Play
   dependency). If both hold, use it and drop the judging-token approach.
2. **Second choice — a custom App Check provider** backed by a small Cloud Function that mints App
   Check tokens. The function sits behind the Remote Config kill switch (`cloud_checks_enabled`) and
   rate-limits per install.
3. **Never write fixed secrets into the debug provider's internal storage** (e.g. its
   SharedPreferences). That is unsupported and is not an option.
4. **Whatever the provider, App Check failure degrades calmly**: if App Check fails on Android, the app
   shows a device-only result with a calm explanation — the same screen as when the kill switch is off.
   A test covers this (see [Cloud failures degrade calmly](#cloud-failures-degrade-calmly)).

The earlier plan — a dedicated **judging debug token** (`secondLookAppCheckJudgingToken`) baked into
the release APK — is **under review** and will be removed from README/TESTING.md once (1) or (2) is
confirmed. Why it is in doubt: the Android docs show the debug provider generating its own random
secret per install and accepting a preset secret only in instrumented tests
(`firebaseAppCheckDebugSecret` / `DebugAppCheckTestHelper`), so a judge's install would get an
unregistered secret; and any token inside a public APK can be extracted.

### Cloud failures degrade calmly

Same rule on web and Android: **if App Check fails, the cloud call fails, the network is offline, or
the kill switch is off, the user still gets a finished result — never a raw error.**

| What failed                                                            | What the user sees                                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Kill switch `cloud_checks_enabled` is off                              | Device-only result (or regex-only result if there's no on-device model) + calm note    |
| App Check token can't be obtained (web or Android)                     | Same as above                                                                          |
| Cloud call errors, times out or returns invalid JSON (after one retry) | Same as above                                                                          |
| Offline                                                                | Same as above, plus "we'll check the number and website when you're back" with a retry |

- The verdict is still computed by `verdict.ts` from the signals available (the cloud result is `null`).
- Error details go to a local diagnostics log only (redacted with `redactForLog`), never to the screen.
- Tests: web — each failure mode (App Check rejection, network error, invalid JSON, kill switch off)
  produces the calm device-only/regex-only screen and shows no error text; Android — App Check failure
  produces the same device-only result.

### Web on-device model: status chip

- `apps/web/src/ai/availability.ts` — one small module that only wraps Chrome's
  `LanguageModel.availability()` and download progress. It contains no Firebase code.
- `apps/web/src/ai/hybrid.ts` — all Firebase AI Logic model construction and calls.
- The chip shows **Ready on this device** · **Downloading (n%)** · **Get on-device AI** (button;
  the click is the user gesture Chrome requires to start the download via `initializeDeviceModel()`) ·
  **Not available on this computer**.

### Fallback path is a first-class screen

Many judges' computers won't meet Chrome's Nano requirements, so this is what most of them will see.
It is a finished screen, not an error:

1. A calm explanation: _"This computer can't run the private on-device check, so we'll check only the
   phone number and website in the message."_
2. The indicators the regex scan found (shown as plain text, never as links).
3. The **What was sent** panel with the exact outbound payload.
4. The online check (step 4) and the verdict (degraded mode caps at `CAUTION` when a number or website is present).

It never sends the message text to the cloud. A dedicated test covers this path: with no device
model, the network payload contains no message text (core unit test + web mock-fetch test).

### Cost control: kill switch before every cloud call

- The project is on Blaze with a $10 budget alert.
- Remote Config `cloud_checks_enabled` is read through one guard function that every cloud AI call
  (step 4 indicator check, step 5 wording) must pass; there is no other path to a cloud model.
- When it is `false`, the app shows a device-only result with a short note, and step-5 wording uses
  the on-device model when available, otherwise fixed copy from `verdict.ts`.
- The Firestore directory read (step 3) is **not** gated (owner-confirmed): it reads curated public data and uses no AI quota.

### Git history

Commits are not rewritten unless the owner asks (the author may be changed before going public).

## Open questions

1. **Android App Check provider for the judges' APK** — decided order above; verify option 1 in Phase 3. Doesn't block web work.
2. **Your desktop** must meet Chrome's Nano hardware/disk requirements for the demo.
3. **Fictional data and real domains:** fictional samples use the reserved `.test` TLD so we never point at someone's real site. The grounded check will (correctly) find nothing for them; for the video we may want one realistic, _publicly reported_ scam domain sourced from an official warning page — your call.
