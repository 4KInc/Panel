# Panel for Android (checkpoint 6a)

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
console, and the app's cloud calls (Teach, recipes, the online fallback) then pass App Check.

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
the web app; Teach and the stall fallback use the same SDK in the cloud.

Things learned on the way:

- **On-device only works in the foreground.** With the phone locked or dozing, AICore refused with
  "[ErrorCode 30] Background usage is blocked", and PREFER_ON_DEVICE fell back to the cloud. Keep the
  screen on and Panel in front for measurements.
- **The debug token is logged at debug level** as "Firebase App Check debug token: …" (all buffers:
  `adb logcat -b all -d | grep "App Check debug token"`), together with a ready-made
  `firebase appcheck:debugtokens:create` command. Clearing the app's data makes a new token.
- Before the token was registered, cloud calls failed with "Firebase App Check token is invalid"
  (a clear error, no hang).

## Open

- **Judges' installs:** every install makes its own debug token, so a judge's sideloaded APK fails
  App Check on cloud calls (Teach, the online fallback) until its token is added. On-device Ask on
  imported panels doesn't need App Check. Options are the ones in the console checklist (reCAPTCHA
  Enterprise for Android, or a custom provider); not decided.
