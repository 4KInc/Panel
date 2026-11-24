# Testing Second Look

> Work in progress. Step-by-step instructions for each app are added as each phase lands.

## Automated tests

```sh
pnpm install
pnpm check   # format, lint, typecheck, unit + property tests with coverage
```

The privacy tests live in [`packages/core/test`](packages/core/test). They use only fictional data.

## Web app — the three states

_TBD (Phase 1–2):_ how to see the **on-device** path (Chrome with Gemini Nano), the
**fallback** path (any browser or computer without Nano — what most judges will see), and the
**offline** path. Also: how the `cloud_checks_enabled` switch changes the result.

## Android app (Pixel / Android 8.0+)

_TBD (Phase 3):_ install the APK from GitHub Releases, share a message from Messages, model-status panel.

### App Check on Android — please read

The Android APK is distributed through **GitHub Releases, not Google Play**, so Google Play Integrity
can't attest it and isn't used.

> **Under review.** The App Check provider for the published APK is being settled in Phase 3
> (first choice: reCAPTCHA Enterprise for Android). The earlier plan — App Check's debug provider with
> a dedicated judging debug token (accepted by the contest rules), never committed, and revoked after
> judging ends on December 16, 2026 — is on hold until then. This section will state the final setup.

Whatever the provider: if App Check fails, the app still shows a finished on-device result with a
calm note, never an error.

## Chrome extension

_TBD (Phase 5):_ load unpacked from `apps/extension`.

## Sample data

All sample and evaluation messages are **fictional**. Phone numbers use the 555-01xx fictional range
and websites use the reserved `.test` domain.
