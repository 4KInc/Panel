# Panel

**Point, ask, press.** Photograph an appliance's buttons once; from then on, ask in plain words
("heat for 1:30") and Panel shows which buttons to press, in order, on your own photo, with large
text and read-aloud, answered privately on your device.

**Any appliance, any language, any standard.** Scan reads every button exactly as printed, in any
script, with its language, a short English meaning, and the icon when there is no text. Answers show
both names and keep the panel's own units (°C or °F, 24-hour or 12-hour; a temperature you give
in the other unit is converted, and both are shown: "20 °C (68 °F)"):
"Turn the dial to Extra Snel 40' (Super Quick 40')" on a real Dutch dryer, with a numbered badge on
your own photo, and read-aloud says the English plus where to look: "the setting marked Extra Snel
40". Tested on two continents: US panels (°F, 12-hour, English) and EU panels (°C, 24-hour, Dutch).
A third panel, "Microwave (Chinese labels)", is a **Simulated foreign-language panel (labels added
digitally)** to a photo of a real microwave; the app and the video say so whenever it is shown.

**Speak your question, and get steps in your language (8 languages), with recognition, translation and read-aloud all on the device.** Tap the microphone and say "heat for 1:30"; it's recognised on the phone or in Chrome,
never sent. A chip on the Ask, answer and step-by-step screens picks the answer language: English,
the panel's own language in one tap (Nederlands on the Dutch dryer: "Draai de knop naar Extra Snel
40'"), or any of English, Nederlands, Español, Deutsch, Français, 中文, 日本語 and हिन्दी,
remembered for each appliance. The Ask screen and the suggestion chips follow it; a chip's words are translated on the device, but tapping it asks the same how-to as in English, so the buttons never change with the language. Button names stay as printed. Their meanings are translated on the
device (Chrome's Translator API or ML Kit, a one-tap download), or shown in English if no translator
is installed; numbers and units are never translated. Read-aloud uses a voice on the device in that
language, or says there isn't one and offers English. The rest of the screen stays in English.
Icon-only buttons are named by what they do, with the icon as a hint ("Press Auto Mode (A button)"),
and "highest fan speed" says "Press Fan Speed (fan button) until the highest setting is shown".

Panel is for low-vision users, older adults, and anyone facing an unfamiliar appliance: a rental, a
relative's kitchen, a machine labelled in a language they can't read.

- **Try it:** https://second-look-3ed8c.web.app (desktop Chrome; see [Setup for judges](#setup-for-judges))
- **Android:** the judge APK on this repository's Releases page
- Built for #BuildHybridAI 2026. Design: [ARCHITECTURE.md](ARCHITECTURE.md) · Evidence:
  [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md), [docs/ANDROID.md](docs/ANDROID.md),
  [tools/vision-spike/RESULTS.md](tools/vision-spike/RESULTS.md)

## Screenshots

From the web app in Chrome and the Android app. Every answer here came from the on-device model; only the Scan used the cloud. The side-by-side shots are stills from the demo video.

| Home: the samples are ready on the first visit                                                                                        | One step at a time, on your own photo                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Home with sample appliance cards: Dutch dryer, Dutch dishwasher, two microwaves](docs/screenshots/home.jpg)                         | ![Dutch dryer, "Quick dry, 40 minutes": the dial outlined in amber and "Turn the dial to Extra Snel 40' (Super Quick 40')"](docs/screenshots/step.jpg)            |
| **It says when an appliance can't do something**                                                                                      | **Labels in another script**                                                                                                                                      |
| ![Washer asked to dry: "This washer doesn't dry." with "Quick wash" offered instead](docs/screenshots/cant-do.jpg)                    | ![Microwave with Chinese labels: "Press 加热 时间", the button outlined on the photo](docs/screenshots/other-script.jpg)                                          |
| **One Scan reads every button, once**                                                                                                 | **On a real dryer in Amsterdam, asked in Dutch**                                                                                                                  |
| ![A new oven panel after one Scan: "Got it: 12 buttons and dials.", each control numbered on the photo](docs/screenshots/scan.jpg)    | ![Dutch dryer answered in Dutch on the phone, the dial and Start outlined, next to the same dial being turned on the real dryer](docs/screenshots/real-dryer.jpg) |
| **Airplane mode on: still answers**                                                                                                   | **An appliance it had never seen**                                                                                                                                |
| ![Airplane mode on: "Press Refrigerator ▲ or ▼ until the display shows 36°", answered with no internet](docs/screenshots/offline.jpg) | ![Phone over an air purifier: "Press Auto Mode", answered on the device after one Scan](docs/screenshots/never-seen.jpg)                                          |
| **Steps in order, pressed on the real dishwasher**                                                                                    | **Asked by voice**                                                                                                                                                |
| !["Heavy wash with sanitize": three numbered steps on the photo, beside the real dishwasher](docs/screenshots/real-dishwasher.jpg)    | !["Heat for 1 minute 30": five numbered steps on the photo, beside the real microwave showing 1:30](docs/screenshots/voice.jpg)                                   |
| **Dutch labels, English meanings**                                                                                                    | **When the goal is unclear, it asks**                                                                                                                             |
| ![Dutch dishwasher asked in English: "Press Snel (Quick)", "Press Extra Droog (Extra Dry)"](docs/screenshots/printed-dutch.jpg)       | !["Which cycle?" with the dryer's own cycles listed as buttons](docs/screenshots/which-cycle.jpg)                                                                 |
| **Japanese air conditioner remote**                                                                                                   | **Japanese bath remote**                                                                                                                                          |
| !["Dehumidify the room": "Press 除湿 切換", the button outlined on the remote, answered on the device](docs/screenshots/jp-ac.jpg)    | !["Reheat the bath water", step 2 of 2: "Press 追いだき", the button outlined on the remote](docs/screenshots/jp-bath.jpg)                                        |
| **Japanese rice cooker**                                                                                                              | **Japanese stove grill**                                                                                                                                          |
| !["Cook brown rice": "Press メニュー until 玄米 (Brown Rice) is lit", answered on the device](docs/screenshots/jp-rice.jpg)           | !["Boil water": "Turn the knob" with the right burner knob outlined, answered on the device](docs/screenshots/jp-grill.jpg)                                       |

The Chinese-labelled microwave is a **Simulated foreign-language panel (labels added digitally)**.
No logos appear in any screenshot.

## How it works

**One cloud look, then instant private help on the device.**

1. **Scan (once, online).** One photo goes to a large cloud vision model, which maps the panel: every
   control's printed text, language, meaning, kind (button, dial, keypad), position, press or hold,
   and options. In the background the cloud writes 10–15 parameterised how-tos ("cook for {minutes}
   min {seconds} s"). An optional **Quick check** lets you fix anything it misread; **Skip** it and
   answers still work. The map and the photo are saved **on the device only**: no account, no sync.
2. **Ask (any time, offline).** You type or say a goal. The **on-device** model picks a saved how-to
   and fills in its numbers, or, if none fits, composes steps from the buttons ("Suggested steps: check
   the display …"). Plain code then checks the answer: every button must exist on the map,
   numbers must come from your words, and rules R0–R8 fix known mistakes (power first, Start last, no
   settings you didn't ask for). You get numbered highlights on your photo, big-text steps, one step
   at a time if you like, and read-aloud. Every answer ends with "Check the display before pressing
   Start."
3. **See what every button does (any time, offline).** ⋯ → **Show the buttons** opens your photo
   with every button numbered and a list of what each one does ("Start Pause: start or pause
   cooking"), read aloud if you like. Tap a button in the list to see just that one on the photo.

### Where each question is answered

| Situation                                             | Where                                                      | Shown under the answer                                                |
| ----------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------- |
| On-device AI ready (the normal case)                  | On the device                                              | "Answered on this device · 1.0 s" (Android: "On this device · 1.0 s") |
| On-device AI still loading (about 30 s after opening) | Cloud, if online and allowed                               | "Answered online"                                                     |
| On-device call stalls (over 10 s)                     | Cloud, if online and allowed; else one fresh on-device try | "Answered online"                                                     |
| "Only answer on this device" is on, not ready yet     | Nowhere yet                                                | "Getting ready… about 30 s"                                           |
| No saved how-to fits                                  | As above, composed from the buttons                        | "Suggested steps: check the display shows the change."                |
| The panel can't do it ("make toast" on a microwave)   | As above                                                   | "This panel can't do that."                                           |

The label comes from the SDK's report of where the model actually ran (`inferenceSource`), not from
the path that was requested, so a "prefer on device" call the SDK sent to the cloud still says
"Answered online".

## Built on Firebase AI Logic (web and Android)

| Piece          | Web (Chrome)                                                                                         | Android                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Scan           | `ONLY_IN_CLOUD`, `gemini-3.8-flash`, thinking `LOW`, native `box_2d` boxes                           | Same prompts and schema (`firebase-ai` 18.2.0)                                     |
| Ask            | `PREFER_ON_DEVICE` with Chrome's built-in Gemini Nano; JSON schema with a per-map enum of button ids | `PREFER_ON_DEVICE` via `firebase-ai-ondevice` (Gemini Nano); ids validated in code |
| Stall fallback | Cloud call with the question text and saved map only, never the photo                                | Same                                                                               |
| Labels         | `response.inferenceSource` → the line under every answer                                             | `inferenceSource` → the same line                                                  |
| App Check      | reCAPTCHA Enterprise; limited-use tokens on every AI call                                            | Debug provider with one token registered for the judge build (see below)           |
| Kill switch    | Remote Config `cloud_checks_enabled` gates every cloud call                                          | Same                                                                               |

The checking logic is one TypeScript package, `@panel/core` (341 unit tests, 87% branch coverage),
ported to Kotlin and held to it by more than 450 shared test vectors that both platforms run. If the kill
switch is off, App Check fails, or you're offline, Scan says so calmly and keeps your photo, and Ask
on saved panels keeps working.

## Privacy

- **The photo is sent once, at Scan**, to read the buttons. It is saved on your device, not in the
  cloud.
- **Questions stay on your device.** Only if on-device AI stalls or isn't ready yet, and you're
  online, is a question answered online, and then it's labelled "Answered online". **Only text** is
  sent (your question and the saved button list), **never the photo**; a test pins this.
- **You can turn online answers off:** Ask screen → Answer settings → "Only answer on this device".
- Voice input, translation of button meanings and read-aloud all run on the device; nothing is
  sent. No accounts, no analytics, no sync.

## Accessibility

Checked on every build; details in [docs/A11Y.md](docs/A11Y.md).

- **axe: 0 violations** on 21 screens in tests and on 17 live screens in Chrome (answers in English,
  Nederlands, 中文 and 日本語).
- **Keyboard only:** the full Scan → Ask → step-by-step flow.
- **Size:** at 200% zoom with the largest text setting there's no sideways scrolling, the smallest
  text is 24 px, and every control is at least 48 × 48 px. Android: no text under 18 sp, targets of
  48 dp or more.
- **High contrast** in light and dark themes; nothing relies on colour alone; reduced motion is
  respected.
- **Screen readers:** marked headings, live regions for answers, alerts for problems, described
  photos; read-aloud on request, a step at a time if you like.
- **Plain words,** no appliance jargon, and calm wording when something fails.

## Evidence (lowest runs quoted)

| Test                                                                                                                                             | Result                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Robustness: 27 real appliance photos (US and EU; English, Dutch, icon-only), 3 independent Scans × 3 runs                                        | **74.3%** averaged over the 3 Scans; lowest run **71.4–73.0%** ([docs/ROBUSTNESS.md](docs/ROBUSTNESS.md))                                                                             |
| Works on appliance types it was never tuned on (6 invented panels: coffee maker, kettle, AC remote, rice cooker, garage keypad, car seat heater) | **76.3–77.4%** averaged over 3 independent Scans; lowest run **70.0–73.3%** (per panel below)                                                                                         |
| Final build, demo flows on a Pixel: 12 goals × 3 runs, US and Dutch samples                                                                      | **12/12 goals 3/3**, every answer on device ([docs/ROBUSTNESS.md](docs/ROBUSTNESS.md#demo-flows-on-a-pixel-final-build))                                                              |
| Holdout: 8 new appliance photos, never tuned on                                                                                                  | **5/8** right by hand; **2/8** by the strict automatic scorer (it can't match icon names to words)                                                                                    |
| Development set: 9 photos                                                                                                                        | **6/9**                                                                                                                                                                               |
| 100 questions in a row on the saved demo panels (web)                                                                                            | **98 on device**, 2 online after a stall (both right); median 2.1 s, 95th percentile 8.2 s                                                                                            |
| Simulated foreign-language panels: Chinese microwave, Japanese washer (rendered, check skipped)                                                  | **7/10**                                                                                                                                                                              |
| Simulated foreign-language panel on a real microwave photo (labels added digitally)                                                              | 9/9: "heat for 1:30", "defrost", "make toast" on a Pixel (2 each) and in Chrome (1 each)                                                                                              |
| Android demo flows on a Pixel                                                                                                                    | Microwave 1:30 **5/5**, fridge fast cool **5/5**, dishwasher quick cycle with heat dry **5/5** (warm runs on device, 0.8–1.5 s; the cold first run of each answered online, labelled) |
| Raw on-device prompt vs Panel, same goal ("heat for 1 minute 30 seconds")                                                                        | Raw Nano: **wrong** ("Start, +30 Sec"). Panel: **5/5 right**, 1.0–1.2 s                                                                                                               |

**Europe (real appliances, Dutch labels):** separate from the holdout set above; six real EU
appliances (°C, 24-hour), each scanned once, 8 goals × 3 runs on a Pixel and in Chrome, every answer
on device. Lowest of the two platforms:

| Goal (EU panel)                                   | Result                                                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Dryer: "quick dry, 40 minutes"                    | **3/3** both; Pixel 0.9 s                                                                                                  |
| Dryer: "make toast" → "This panel can't do that." | **3/3** both                                                                                                               |
| Washer: "quick wash at 30 degrees"                | **3/3** both: quick dial position → 30°C → Start                                                                           |
| Washer: "the 15 minute wash"                      | **3/3** both: dial to Extra snel 15'/30' → Start                                                                           |
| Dishwasher: "quick wash with extra dry"           | **3/3** both: power → Snel → Extra Droog → start                                                                           |
| Oven: "set a 10 minute timer"                     | **3/3** both: timer → "Turn the ring until the display shows 10:00"                                                        |
| Thermostat: "set it to 20 degrees"                | **3/3** both: "Turn the dial until the display shows 20°C"                                                                 |
| Air fryer: "keep warm"                            | **0/3** after a fresh Scan (the presets aren't mapped); **3/3** on a Pixel once the button is taught by a tap on the photo |

Pixel runs: [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md#demo-flows-on-a-pixel-final-build).

"Right" means the steps reach the expected buttons in the order a person would press them. Numbers
that went down are reported as they were; see [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md).

## Robustness and Scan variance

**Every appliance is learned from its photo. A small safety net checks every answer against the
buttons in the photo and blocks invented buttons, wrong press/hold and stand-ins; it stepped in on
62 of 837 answers in testing.** After the Scan, Panel learns that
appliance's own words once, as text only: what each button is called in everyday words, what it acts
on, and the jobs that kind of appliance has a button for. It asks three times, keeps what at least
two answers agree on, and checks the result in plain code before saving. A small built-in list of
functions (keep warm, defrost, popcorn…) still says "I couldn't find a … button" when nothing on the
panel is that function; learned words can add matches, never remove them. In the latest runs it stepped in
mostly to say "I couldn't find a … button" instead of using a stand-in; it doesn't make every answer
right (the misses are in [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md)).

On the same saved Scans, learned words scored 74.3% on the 27 real photos (fixed word lists: 73.9%)
and 77.4% on the never-seen appliance types (75.6%).

Never-seen appliance types, averaged over 3 independent Scans, 3 runs each:

| Invented panel  | Goals | Average  | Lowest run |
| --------------- | ----- | -------- | ---------- |
| Rice cooker     | 5     | **100%** | 100%       |
| Garage keypad   | 4     | **100%** | 100%       |
| AC remote       | 6     | **76%**  | 67%        |
| Car seat heater | 4     | **75%**  | 75%        |
| Kettle          | 5     | **67%**  | 60%        |
| Coffee maker    | 6     | **56%**  | 50%        |

The same answering code scored 73.5–75.7% on three fresh Scans of the same photos. The one-time
cloud Scan is the biggest source of error, which is why Panel offers a quick check and tap-to-teach.
Per Scan, per photo and the method: [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md).

**What's next:** sharing a scanned appliance with family, and smarter thermostats.

## What we tried

- **On-device vision first.** We asked Gemini Nano in Chrome to read 9 real appliance photos and
  return the buttons to press: **1/9 right** directly and **0/9** through the SDK, about **35 s per
  photo**, with invented controls (a number pad on an oven) and boxes that rarely landed on the
  right button.
- **So we flipped the hybrid.** The cloud does the expensive seeing, once; the device does the
  reasoning, every time, over the saved map as text. That turned 35 s and mostly wrong into about a
  second and mostly right, offline.
- Two earlier ideas, a second-opinion checker and a check for mixing cleaning products from label
  photos, were dropped; their results are in the spike notes.

## Known limits

- **Cold start:** 26–29 s after opening before on-device AI is ready; questions asked sooner are
  answered online (labelled), or wait with "Only answer on this device".
- **Dishwasher stalls:** 2 in 100 on-device answers stalled (33–40 s), both on the dishwasher; the
  online fallback answered them.
- **Thermostats:** the heat/cool system switch is often missed on device.
- **Dryer:** answers take 2.5–9 s; for a timed dry it asks which cycle the dial should be on.
- **Fresh reads vary:** 2 of 9 fresh reads of the dishwasher photo merged two buttons into one; the
  Quick check and saved panels cover it.
- **Small icon rows (EU air fryer):** Scan maps the arrows, menu and power, but not the eight
  food-preset icons (keep-warm among them), even with the second look for missed controls. "Keep
  warm" then says "I couldn't find a keep warm button" and asks for a tap on the photo; once tapped,
  it's answered 3/3.
- **Unlabelled buttons:** on the EU thermostat Panel turns the dial and won't guess the two blank
  buttons unless you name them.
- **The foreign-language demo panel is simulated:** its labels were added digitally to a photo of a
  real microwave; it isn't a manufacturer's panel.
- Answers are in English for now; the wording lives in one table so other languages can be added.

## Setup for judges

**Web (desktop Chrome):** open https://second-look-3ed8c.web.app. Panel answers on your computer when
Chrome's on-device model is available:

1. Chrome on Windows 10/11, macOS 13+, Linux or Chromebook Plus, with 22 GB free disk and a GPU with
   more than 4 GB of memory (or 16 GB RAM and 4 cores).
2. In `chrome://flags`, set `#optimization-guide-on-device-model` to "Enabled BypassPerfRequirement"
   and `#prompt-api-for-gemini-nano` to "Enabled", then relaunch Chrome.
3. In Panel, press **Get on-device AI** at the top and wait for "Ready on this device"
   (`chrome://on-device-internals` shows the model's status).

Without the on-device model Panel still works: answers come from the cloud and say "Answered online".

**Android (a phone with Gemini Nano, for example a recent Pixel):** on the phone, download
`panel-judge.apk` from this repository's Releases, allow "Install unknown apps" when asked, and open
it (or from a computer: `adb install panel-judge.apk`). Four demo panels are already saved, including
the simulated foreign-language one. Wait for "Ready on this device" (about 30 s), open a panel and
ask.

**App Check note:** the judge APK carries one App Check **debug token**, registered for the judge
build. It stays registered after judging, so the APK keeps working. If the cloud is refused, Scan says "Cloud
features unavailable right now" and Ask keeps working on the device.

**Develop:**

```sh
pnpm install
pnpm --filter web dev              # http://localhost:5173 (needs apps/web/.env.local)
pnpm --filter @panel/core test     # core rules; WRITE_VECTORS=1 rewrites the shared vectors
cd apps/android && ./gradlew :app:assembleDebug
```

## License

[Apache-2.0](LICENSE).
