# CLAUDE.md — Panel

## Product

**Panel. Point, ask, press.** An accessibility-first appliance assistant for low-vision users,
older adults and anyone facing an unfamiliar appliance.

- **Teach (once, online):** photo → cloud map (controls, labels, kinds, boxes) shown as highlights at
  ~10 s with "Learning your <appliance>…", example tasks written in the background; the person
  confirms the appliance name. The map is saved on the device (IndexedDB on web, Room/DataStore on
  Android) and optionally in Firestore under anonymous Auth (map only, never the photo).
- **Ask (anytime, offline):** typed or spoken goal → on-device Nano (`PREFER_ON_DEVICE`) composes steps
  limited to the map's control ids → round-5 code checks → numbered highlights on the saved photo,
  large-text steps and read-aloud.
- **Hybrid story:** expensive seeing once in the cloud; instant, private help forever on the device.
  Questions never leave the device when on-device AI is available (see ARCHITECTURE.md conflicts).

Design, routing, privacy notes and verified APIs: [ARCHITECTURE.md](ARCHITECTURE.md).
Build plan: [docs/PLAN-PANEL.md](docs/PLAN-PANEL.md). Evidence: [tools/vision-spike/RESULTS.md](tools/vision-spike/RESULTS.md).

## Hard rules

- **Never invent controls.** Every highlighted or spoken control id must exist in the saved map;
  validate in code, drop unknown ids, and say "I couldn't work that out" rather than guess.
- **Every answer ends with "Check the display before pressing Start."**
- Accessibility is a requirement: text ≥ 18 px, high contrast, read-aloud, tap targets ≥ 48 px,
  one-handed use, plain words (no appliance jargon), never colour alone.
- **Every cloud AI call goes through the `cloud_checks_enabled` kill switch.** No other path.
- **No Firebase Analytics, anywhere.**
- **Secrets come only from `apps/web/.env.local`** (git-ignored). Never print their values, never
  commit them, never put them in URLs or logs.
- **No deploys** (Hosting, Functions, Remote Config, rules) without the owner's explicit OK.
- **Contest rule: no third-party logos or trademarks** in committed files, screenshots or the video.
  Crop brand badges; use generic names ("microwave", "washer") in code, tests, docs and fixtures.
  Photos and anything transcribed from them stay git-ignored.
- The repo stays **private**; don't change visibility. Don't rewrite git history unless asked.

## Git

- Author: `karanheart96 <50643749+karanheart96@users.noreply.github.com>`.
- No `Co-Authored-By` lines. Never "Claude" or "Nexus Agent" in commit messages.
- Commit only when asked. Never commit `apps/web/.env*`, photos, `tools/vision-spike/out/` or
  `tools/vision-spike/photos/holdout/`.

## Layout

| Path                                | What                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `apps/web`                          | Vite + Preact + TS web app (judged). Firebase bootstrap, App Check, AI wrapper   |
| `apps/android`                      | Kotlin + Compose (Thursday)                                                      |
| `packages/panel-core`               | Prompts, schemas, `canonicalizeMap`, `postCheck`, id validation (from the spike) |
| `firebase/`                         | `firebase.json`, Firestore rules, Remote Config template                         |
| `tools/vision-spike`                | The evidence: T1/T2 runs, holdout page, RESULTS.md. Don't change its scored code |
| `packages/core`, `shared/`, `eval/` | Second Look — to archive (see the plan)                                          |

## Commands

```sh
pnpm install
pnpm --filter web dev            # web app, http://localhost:5173
pnpm --filter web test           # vitest
pnpm --filter web typecheck
cd tools/vision-spike && pnpm dev   # spike, http://localhost:5174 (holdout: /holdout.html)
```

## Working notes

- Editing spike source while a spike run is going reloads the page and kills the run.
- `gemini-3.8-flash` rejects thinking `MINIMAL`; `LOW` is the speed lever.
- With thinking LOW, ask for native `box_2d` ([ymin, xmin, ymax, xmax], 0–1000); `{x,y,w,h}` fractions break.
- On web, `getGenerativeModel` only attaches the on-device adapter if `window.LanguageModel` exists at
  construction time; otherwise even `ONLY_ON_DEVICE` goes to the cloud. Guard it.
- Run cloud calls one at a time in tests; parallel runs caused 503 "deadline expired".
