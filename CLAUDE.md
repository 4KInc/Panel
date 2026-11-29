# CLAUDE.md — Panel

## Product

**Panel. Point, ask, press.** An accessibility-first appliance assistant for low-vision users,
older adults and anyone facing an unfamiliar appliance.

- **Scan (once, online):** photo → cloud map (controls, labels, kinds, boxes) shown as highlights at
  ~10 s with "Learning your <appliance>…", example tasks written in the background; the person
  confirms the appliance name. The map is saved on the device (IndexedDB on web, Room/DataStore on
  Android) only. No Firestore sync and no sign-in; Firestore rules deny all.
- **Any appliance, any language:** the map keeps, per control, `printedText` (exactly as printed, any
  script), `language`, `meaning` (short English) and `icon` (icon-only). `label` stays the English
  working name the rules use (printed text when English, else the meaning; old maps: meaning = label).
  Answers are English and show both ("Press 加热 (Heat)"); read-aloud says the English plus "the
  button marked with Chinese characters". The Quick check after a Scan is optional (Skip). Demo hook:
  a real Dutch dryer (EU: °C, 24-hour). The panel keeps its own units; a goal in the other unit
  is converted and said ("20 °C (68 °F)"). The simulated
  "Microwave (Chinese labels)" is optional (montage only), always shown as a "Simulated
  foreign-language panel (labels added digitally)".
- **Ask (anytime, offline):** typed or spoken goal → on-device Nano (`PREFER_ON_DEVICE`) picks a saved
  recipe and fills its numbers (compose-from-controls fallback, labelled) → rules R0–R8 → numbered
  highlights on the saved photo, large-text steps and read-aloud. Online answers say "Answered online".
- **Hybrid story:** expensive seeing once in the cloud; instant, private help forever on the device.
  Questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled. You can turn this off.
  The fallback sends the goal and the saved map as text, never the photo; the setting is "Only answer
  on this device" on the Ask screen (off by default). See ARCHITECTURE.md privacy promises.

Design, routing, privacy notes and verified APIs: [ARCHITECTURE.md](ARCHITECTURE.md).
Build plan: `docs/PLAN-PANEL.md` (local only, git-ignored). Evidence: [tools/vision-spike/RESULTS.md](tools/vision-spike/RESULTS.md).

## Hard rules

- **Never invent controls.** Every highlighted or spoken control id must exist in the saved map;
  validate in code, drop unknown ids, and say "I couldn't work that out" rather than guess.
- **Every answer with steps ends with a safety line:** "Check the display before pressing Start."
  when a step presses a Start-type control, else "Check the display shows the change." A question
  ("Which cycle?") or a can't-do shows no safety line: there is nothing to press.
- Accessibility is a requirement: text ≥ 18 px, high contrast, read-aloud, tap targets ≥ 48 px,
  one-handed use, plain words (no appliance jargon), never colour alone.
- **Every cloud AI call goes through the `cloud_checks_enabled` kill switch.** No other path.
- **No Firebase Analytics, anywhere.**
- **Secrets come only from `apps/web/.env.local`** (git-ignored). Never print their values, never
  commit them, never put them in URLs or logs.
- **No deploys** (Hosting, Functions, Remote Config, rules) without the owner's explicit OK.
- **Contest rule: no third-party logos or trademarks** in committed files, screenshots or the video.
  Crop brand badges; use generic names ("microwave", "washer") in code, tests, docs and fixtures.
  Raw photos, answer keys and anything transcribed from them stay git-ignored. **App screenshots**
  that show a logo-free photo are allowed (checked by eye; `docs/screenshots/`, JPEG under 300 KB).
- The repo is **public** (owner made it public on 2026-11-29 for judging); don't change visibility. Don't rewrite git history unless asked.

## Git

- Author: `Heartlin Machado <50643749+karanheart96@users.noreply.github.com>` (repo-local git config,
  from 5f, 2026-11-25). Earlier commits are by `karanheart96`; don't rewrite them.
- No `Co-Authored-By` lines. Never "Claude" or "Nexus Agent" in commit messages.
- Commit only when asked. Never commit `apps/web/.env*`, raw photos, `tools/vision-spike/out/` or
  `tools/vision-spike/photos/holdout/`.

## Layout

| Path                   | What                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `apps/web`             | Vite + Preact + TS web app (judged). Firebase bootstrap, App Check, AI wrapper                 |
| `apps/android`         | Kotlin + Compose (Thursday)                                                                    |
| `packages/panel-core`  | Map schema, confirm step, recipes, match-and-fill, compose fallback, rules R0–R8, `answerGoal` |
| `firebase/`            | `firebase.json`, Firestore rules, Remote Config template                                       |
| `tools/vision-spike`   | The evidence: T1/T2 runs, holdout page, RESULTS.md. Don't change its scored code               |
| `shared/panel-vectors` | JSON test vectors (generated by panel-core) for the Kotlin port                                |

## Commands

```sh
pnpm install
pnpm --filter web dev            # web app, http://localhost:5173
pnpm --filter web test           # vitest
pnpm --filter web typecheck
pnpm --filter @panel/core test   # core rules; WRITE_VECTORS=1 rewrites shared/panel-vectors
cd tools/vision-spike && pnpm dev   # spike, http://localhost:5174 (holdout: /holdout.html)
```

Hosting deploy (only with the owner's OK; Firebase deploys only folders inside `firebase/`, so the
build is copied to the git-ignored `firebase/public`; `GOOGLE_APPLICATION_CREDENTIALS` must be unset,
it belongs to an unrelated project):

The sample panels ("Try a sample panel") are git-ignored and must be in `apps/web/public/samples/`
before the build: the same blurred files as the judge APK.

```sh
python3 -I tools/judge-panels/bundle.py --web apps/android/app/src/judge/assets/panels apps/web/public/samples
pnpm --filter web build && rm -rf firebase/public && cp -R apps/web/dist firebase/public
cd firebase && env -u GOOGLE_APPLICATION_CREDENTIALS npx firebase-tools deploy --only hosting --project second-look-3ed8c
```

## Working notes

- Editing spike source while a spike run is going reloads the page and kills the run.
- `gemini-3.8-flash` rejects thinking `MINIMAL`; `LOW` is the speed lever.
- With thinking LOW, ask for native `box_2d` ([ymin, xmin, ymax, xmax], 0–1000); `{x,y,w,h}` fractions break.
- On web, `getGenerativeModel` only attaches the on-device adapter if `window.LanguageModel` exists at
  construction time; otherwise even `ONLY_ON_DEVICE` goes to the cloud. Guard it.
- Run cloud calls one at a time in tests; parallel runs caused 503 "deadline expired".
