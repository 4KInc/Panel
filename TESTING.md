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
can't attest it. Instead, the APK uses Firebase **App Check's debug provider with a dedicated judging
debug token**, which the contest rules accept.

- The token is not in this repository. It is supplied at build time from git-ignored Gradle properties.
- **The judging token will be revoked after judging ends (December 16, 2026).** After that, the
  published APK's online checks stop working; on-device checks keep working.

## Chrome extension

_TBD (Phase 5):_ load unpacked from `apps/extension`.

## Sample data

All sample and evaluation messages are **fictional**. Phone numbers use the 555-01xx fictional range
and websites use the reserved `.test` domain.
