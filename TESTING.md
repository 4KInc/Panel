# Testing Panel

To try the web app and the Android APK, follow [Setup for judges](README.md#setup-for-judges) in the
README.

## Automated tests

```sh
pnpm install
pnpm -r test        # web app, panel-core, vision spike
pnpm -r typecheck
```

Tests use made-up appliance maps only; no photos or brand names.
