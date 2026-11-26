# Pilot Light overhaul: audit (step 0)

The map of the code before the overhaul, so the change stays a presentation change. Answer logic,
recipe matching, rules and hybrid routing are not touched; the UI only reads the models below.

## Where each screen lives

| Screen                  | Web (Preact, `apps/web/src/ui`)                         | Android (Compose, `apps/android/app/.../ui`)       |
| ----------------------- | ------------------------------------------------------- | -------------------------------------------------- |
| Home                    | `Home.tsx` (`PanelCard`, `cropStyle`)                   | `HomeScreen.kt` (`PanelCard`, `cropOf`)            |
| Scan + Quick check      | `Teach.tsx`                                             | `TeachScreen.kt` (`FoundFlow`, `tidyMarks`)        |
| Ask (input, states)     | `Ask.tsx` (`Ask`)                                       | `AskScreen.kt` (`AskScreen`, `Calm`)               |
| Answer (list + guided)  | `Ask.tsx` (`Result`, `stepMode`)                        | `AskScreen.kt` (`AnswerView`, `stepMode`)          |
| Photo with marks        | `PhotoBoxes.tsx` (`focusFrame`, badges in `badges.ts`)  | `PhotoBoxes.kt` (`focusFrame`, `BoxMark`)          |
| Hybrid chip             | `Ask.tsx` (`details.hybrid`, `answeredWhere` in copy)   | `AskScreen.kt` (`HybridChip`, `answeredWhere`)     |
| Read-aloud              | `ReadAloud.tsx` (speechSynthesis, local voice only)     | `ReadAloud.kt` (TextToSpeech, offline voice)       |
| Settings                | `settings.ts` (text size, only-on-device), Ask sheet    | Ask screen "Answer settings" switch                |
| Tokens                  | `tokens.css` (generated)                                | `Tokens.kt` (generated), `Theme.kt`                |

## The models the UI reads

- **Steps:** `Answer.steps: Step[]` (`controlId`, `action` press / hold / turn_to / press_until /
  slide / enter, `times`, `seconds`, `until`, `altId`). Words come from `stepWords(map, step)`
  (screen: "Press 加热 (Heat)") and `stepWords(map, step, "speech")` (read-aloud: "Press Heat (the
  button marked with Chinese characters)"). Unknown ids are dropped before display
  (`knownSteps` / `ids` filter).
- **Controls:** `Control.box` (0–1 of the photo), `label`, `printedText`, `language`, `meaning`,
  `icon`, `isIconOnly`, `kind` (`keypad_digit` …), `pressMode`, `holdSeconds`, `statusLight`.
- **Where it ran:** `AskResult.ranOn` ("device" / "cloud", from the SDK's `inferenceSource`) and
  `AskResult.latencyMs`, shown as "Answered on this device · 1.0 s" (web) / "On this device · 1.0 s"
  (Android). Problems: `AskProblemKind` (needs-ai, warming, cloud-refused, failed) with
  `ASK_PROBLEM_COPY`.
- **Panel:** web `SavedPanel` (IndexedDB) and Android `PanelEntity` (Room v3): name, note, photo,
  map, tasks, recipes state, `createdAt`, `lastGoal`. No per-panel answer count is stored, so the
  Home ledger shows "Answers on this device" without a number (no data change).

## What the screenshots showed (before)

1. The answer is a document: heading, numbered list, photo, links, chips. The photo comes fifth.
2. Every step's badge is drawn at once; on the microwave keypad badges 2–5 overlap the keys.
3. The fridge and dishwasher photos are whole appliances: the target is a small ring on steel.
4. "One step at a time" is a link (default on phones only, on web).
5. The hybrid chip sits at the bottom, after the safety line.

## Deviations from the spec (on purpose)

- **Web is Preact, not React,** and tokens keep their existing paths (`tools/design/gen-tokens.mjs`
  → `apps/web/src/ui/tokens.css`, `.../ui/Tokens.kt`), with the existing staleness test.
- **No text under 18 px/sp** (CLAUDE.md hard rule): the spec's 16 sp `label` is 18 sp here.
- **Screenshots stay local** (`docs/ui-overhaul/before|after/`, git-ignored): they show the saved
  photos, and the fridge and dishwasher photos carry a logo (contest rule).
- **Accessibility checks** use the existing axe-core suite (vitest, every screen state) plus axe
  in Chrome on the live dev server, instead of adding Playwright and a browser download.
- **Phone settings** (font scale, animator scale) are not changed on the Pixel without the owner's
  OK; the layouts are checked at 200% in tests and with Compose font scaling instead.
