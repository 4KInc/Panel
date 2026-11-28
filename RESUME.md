# Resume: generality work

Paused 2026-11-27 ~00:50 CT (laptop closed for travel). Deadline from the plan: Saturday 12:00 CT;
if not merged and passing by then, keep main as is and report what's left.

Two checkouts:

- `~/Projects/Panel`: **main**, the baseline: `f6e5391`, pushed and tagged `baseline-pre-generality`.
- `~/Projects/Panel-generality`: branch **generality** (this worktree), pushed to origin.

## Done

- **Step 0, done (00:46 CT).** The baseline run on main finished: 27/27 Scans.
  - Raw run: `~/Projects/Panel/tools/robustness/out/run-2026-11-27T06-04-12-472Z.jsonl`.
    Its report is `out/baseline-ROBUSTNESS.md`, kept out of `docs/` on main.
  - Headline: lowest run **78%** (pass rate 81%, 63 goals), p50 1.8 s, p95 7.2 s.
    - By language: English 73%, Icons only 82%, Dutch 100%.
    - By control: button 80%, icon-only 69%, dial 67%, press-until-lit 78%, hold 57%,
      stepper 50%, touch ring 67%.
  - Main `f6e5391` is pushed and tagged `baseline-pre-generality`. Nothing was deployed.
  - `out/baseline-partial.*` is an earlier snapshot of the same run and can be ignored.
- **Branch commits.**
  - `032080e`: per-control semantics replace the fixed word lists (A1–A4, A6–A8, B1–B8) in core
    and Kotlin.
    - The Scan now writes `roles` and `target`. One text-only call adds aliases, `offOptions`,
      `optionAliases`, `noun`, `programWord`, `usualJobs` and `genericGoals`.
    - Old maps use the word fallback, which is logged in `fired`. The B1 safety line is kept.
    - Direction words (A5) are kept as general up/down words. Prompt examples are now brand-free.
    - Adds a new `semantics` vector section.
  - `cdd89fa`: web and Android make the semantics call before a new Scan's recipes, and once at app
    start for saved maps that lack it. On failure the map is kept as it is. Spike.kt and its launch
    extra are removed (E).
  - `7f2f31b`: the never-seen set. `tools/robustness/neverseen/render.py` draws six invented panels
    (kettle caption removed), and `goals.json` holds their goals.
  - Last commit: `bundle.py` reads semantics sidecars from `~/Documents/panel-exports/semantics/`,
    and this file is added.
- **Checks on the branch.** Core 294/294, web 187/187, Android unit tests pass (`:core:test` and
  `testDebugUnitTest`), lint has 0 errors.
- **Appliance words left in non-comment code:**
  - sample file names and names in `PanelApp.kt` (sample seeding, kept per D);
  - UI copy in `strings.ts` (kept per D);
  - the brand-free prompt example "making ice on a toaster".

## Status 2026-11-27 evening: merge decision NO (main stays as is)

- **Step b done.** All 10 bundled samples have semantics (sidecars in
  `~/Documents/panel-exports/semantics/`, written with prompt v1; the app re-learns them once at v2).
- **Step c done.** Branch end-to-end run `run-2026-11-27T19-26-38-488Z.jsonl`: 33/33 Scans.
  - 27 photos: lowest **73%** (pass 75%) vs main baseline lowest **78%** (pass 81%).
  - Never-seen: lowest 77% (pass 79%).
- **Same-map check** (both codes answer on the branch run's maps, asks only):
  - main code `run-2026-11-27T20-20-02-071Z.jsonl`: 27 photos lowest 71%, never-seen 73%;
  - branch, prompt v1: 73% / 77%; one code regression (air fryer "keep warm": usualJobs were foods);
  - branch, prompt v2 (usualJobs = functions, SEMANTICS_VERSION 2) `run-2026-11-27T21-55-50-955Z.jsonl`:
    27 photos lowest **75%**, never-seen **70%** (garage keypad "enter the code", 2/3).
  - The end-to-end gap is mostly Scan variance: main's code drops from 78% to 71% on the branch's Scans.
- **Gate not met:** the full run is behind main, and never-seen at v2 is behind main's code on the
  same maps. Steps d (never-seen vectors), e (Pixel demo flows) and f (docs, release) not done.
- Maps of the branch run (prompt v1) are kept in `tools/robustness/out/maps-branch-run-1926/`;
  `out/maps/` now holds the same maps with prompt v2 semantics.
- The worktree's `apps/android/{keystore.properties,judge.jks,appcheck-debug-token.txt}` are
  symlinks to the main checkout (git-ignored), for `assembleJudge`.

## Next

**a. Step 0: done** (see above).

**b. Semantics for the bundled samples.**

1. On the branch page (port 5175), run `learnSemantics` once on each of the six bundled sample maps.
2. POST each result to the receiver as `<file>.map.json` in `~/Documents/panel-exports/semantics/`.
3. Re-bundle the judge assets and web samples (`bundle.py`, then `--web`).
4. Check the samples still load.

**c. Robustness run on the branch, with the never-seen set.**

1. Rename `~/Documents/neverseen-panels` to `~/Documents/pixel-photos-neverseen`, so `serve.mjs`
   picks it up. It was renamed away so it wouldn't join the baseline. Then restart `serve.mjs`.
2. Run the full harness from the branch dev page at 3 reps.
3. Score the 27 photos against the baseline, and the never-seen photos on their own.
4. Fix any failures in general code only, never code specific to one panel.

**d. Never-seen vectors.**

1. From the step c scans, write six synthetic, brand-free maps with their goals into the core
   vectors (`WRITE_VECTORS=1`).
2. Keep Kotlin `VectorsTest` in sync. Both must pass.

**e. Demo flows on the Pixel.**

1. Build `assembleJudge`, verify the signing digest and that it isn't debuggable, then install.
2. Run `agoal.py` for:
   - US microwave: heat for 1:30;
   - fridge: "set the fridge to 36 degrees" and "make the freezer colder";
   - home dishwasher;
   - Dutch dryer, washer, dishwasher, oven, air fryer (keep warm) and thermostat.
3. Compare with main's APK, `e3e289df…`.
4. `agoal.py` lived in the session scratchpad, which may be cleared. If it's gone, use adb intents
   with `--es open … --es ask …`, as `MainActivity.handle` documents.

**f. Merge decision, docs and the batched release.**

1. Merge only if every demo flow, the robustness run and the never-seen set are at least as good as
   the baseline.
2. Docs: add a "Never-seen appliance types" section to `docs/ROBUSTNESS.md` and the README. Add the
   sentence "Panel has no appliance-specific code; every appliance is learned from its photo." only
   if it's true after the merge.
3. Release and deploy, batched:
   1. Rebuild and install the APK.
   2. Update the release notes SHA, upload, then `gh release edit v0.1-judge --draft`.
   3. Bundle `--web`, build, then deploy Hosting.
   4. Live check, then push.
4. Report: audit list, what was removed, test results, commits, checkpoint numbers.

Owner decisions (2026-11-27):

- **Don't delete the friend's Dishwasher card** on the Pixel. Instead, in step e, rename the other
  one (the bundled sample) to **"Dishwasher (sample)"** using the app's own rename on the Pixel.
  Touch nothing else on the phone.
- **Scan retry "bug": not a bug, so nothing to cherry-pick.** The suspect log came from two parts
  interleaving: `80895 call` was a retry starting with a fresh signal, and `80896 fail AbortError` was
  the first attempt's own call failing once its 60 s limit cancelled it. That Scan took 141 s
  (81 s + 60 s) because the retries ran their full limit.
  - The test "after a timeout, the retry gets a fresh signal and runs to the end"
    (`apps/web/test/timeouts.test.ts`) is on the branch. It fails when the retry reuses the first
    signal and passes on the real code.
  - It can be cherry-picked to main now, as a test-only commit, since the baseline is pushed.
  - What remains is slowness: some recipe parts take more than 60 s on the cloud model. If judges'
    Scans need it, that's a separate change to the timeout or the part size.

## Commands

Never print `.env.local`, `appcheck-debug-token.txt` or keystore values. Unset
`GOOGLE_APPLICATION_CREDENTIALS` for Firebase and Gradle commands.

**Services** (each in its own terminal):

```sh
cd ~/Projects/Panel && node tools/robustness/serve.mjs                       # 127.0.0.1:8766
cd ~/Projects/Panel && pnpm --filter web dev                                 # main, :5173
cd ~/Projects/Panel-generality/apps/web && npx vite --port 5175              # branch, :5175
```

In the worktree, `apps/web/.env.local` and `apps/android/app/google-services.json` are symlinks to
the main checkout. Both are git-ignored, so never `git add` them.

**Keep-alive.** Paste this in the page console before a long run, so a background tab doesn't
throttle the run:

```js
window.__ka = new AudioContext(); const o = __ka.createOscillator(), g = __ka.createGain();
g.gain.value = 0; o.connect(g).connect(__ka.destination); o.start();
navigator.locks.request("rob-keepalive", () => new Promise(() => {}));
```

**c. Branch run.** Use the same runner from the `localhost:5175` page:

```js
import('/@fs/Users/heartlin/Projects/Panel-generality/tools/robustness/runner.ts').then(m => m.run({ reps: 3 }))
```

**Checks:**

```sh
cd packages/panel-core && npx tsc --noEmit -p . && npx vitest run      # WRITE_VECTORS=1 to regenerate
cd apps/web && npx tsc -p tsconfig.json && npx vitest run
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
cd apps/android && env -u GOOGLE_APPLICATION_CREDENTIALS ./gradlew -q :core:test testDebugUnitTest :app:compileDebugAndroidTestKotlin lintDebug assembleJudge
```

**Commits:**

```sh
git -c user.name="Heartlin Machado" -c user.email=50643749+karanheart96@users.noreply.github.com commit ...
```

Stage files by explicit path. Never add a Co-Authored-By line, never force-push.
