# Firebase console checklist

Owner-only steps (console clicks, keys). Nothing here is done by code, and nothing is deployed
without the owner's go-ahead. Never paste secrets into tracked files.

## Web (now)

1. **Project** — create a Firebase project under a personal account (no employer names or branding).
2. **Billing** — upgrade to **Blaze** and add a **$10 budget alert** (Google Cloud Billing → Budgets
   & alerts). An alert notifies; it does not cap spending — the app's `cloud_checks_enabled` kill
   switch is the off-switch.
3. **Web app** — Project settings → Your apps → add a **Web** app. Copy the `firebaseConfig` object
   (public by design; it will live in `apps/web/src/config/firebase.ts`).
4. **AI Logic** — AI Services → AI Logic → **Get started** → choose the **Gemini Developer API**.
5. **reCAPTCHA Enterprise key** — Google Cloud console → Security → reCAPTCHA (Fraud Defense) →
   create a **Web** key. Add the Hosting domains (`<project>.web.app`, `<project>.firebaseapp.com`).
   **Do not add `localhost`.** Leave "Use checkbox challenge" unchecked.
6. **App Check (web)** — Security → App Check → **Apps** → register the web app with the reCAPTCHA
   Enterprise provider and the key from step 5.
7. **Confirm enforcement** — App Check → **APIs** → Firebase AI Logic → baseline protection shows
   **Enforced** (auto-enforced for all projects since 2026-11-02). Set replay protection to
   **Monitoring only** for now.
8. **Local web debug token** — App Check → Apps → web app → ⋮ → **Manage debug tokens** → add a
   token. Store it only in `apps/web/.env.local` as `VITE_APPCHECK_DEBUG_TOKEN=…` (git-ignored).
   Put the reCAPTCHA site key there too as `VITE_RECAPTCHA_SITE_KEY=…`.
9. **Firestore** — create the database (production mode). Rules and the directory seed are deployed
   later, only after approval.
10. **Remote Config** — enable it. The template in `firebase/remoteconfig.template.json` is deployed
    later, only after approval.
11. **Hosting** — enable it. No deploy until approved.
12. **API key restriction** — Google Cloud console → APIs & Services → Credentials → the browser key:
    restrict by **HTTP referrer** to the Hosting domains (plus `http://localhost:*` for development),
    and make sure its API allowlist includes **Firebase AI Logic API** (`firebasevertexai.googleapis.com`).

**Send back:** the `firebaseConfig` object, and confirmation that `apps/web/.env.local` holds the debug
token and site key. That starts Phase 1.

## Android (later — after the Pixel's system update and AICore Developer Preview enrollment)

No Play Integrity and no Play Console linking: the APK ships through GitHub Releases.

1. **Android app** — **Done 2026-11-25** with the CLI (`apps:create`): "Panel Android",
   `1:470074965309:android:4b18acce8a25cf4c181954`; `google-services.json` fetched into
   `apps/android/app/` (git-ignored).
2. **App Check (Android)** — App Check → Apps → open the Android app's entry. Debug tokens don't need
   an attestation provider; whether the console still asks for one here is unverified — if it does,
   tell me before choosing.
3. **Personal debug token** — Manage debug tokens → add a **personal** token for debug builds →
   `panelAppCheckDebugToken=…` in `~/.gradle/gradle.properties` or `apps/android/local.properties`
   (git-ignored).
   The release APK's provider is **under review** (first choice reCAPTCHA Enterprise for Android,
   second a custom provider via Cloud Function) — no judging token for now. Steps for it get added once
   Phase 3 settles it.

4. **API key restriction** — restrict the Android key to package `com.heartlinmachado.panel` +
   the signing certificate's SHA-1.
5. **After judging (Dec 16, 2026)** — keep the judge App Check debug token (`judge-2026`) registered
   (owner's decision, 2026-11-29), so the judge APK keeps working.

See ARCHITECTURE.md → "Android App Check: provider under review" for the decision order.
