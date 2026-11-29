# Devpost submission: Panel

One section per Devpost field, in form order. Copy the text under each heading.

---

## 1. Project name

Panel: Point, ask, press.

---

## 2. Elevator pitch

Snap any appliance's buttons once. Ask in plain words, and Panel shows exactly what to press, in any language, instantly and privately with on-device Gemini Nano, even offline.

---

## 3. About the project

## Inspiration

You arrive at a rental abroad and the dryer is labelled in Dutch, in °C. Your new microwave has
twenty identical buttons. A parent's new oven has labels too small to read. The manual is gone.

We think the answer belongs on the appliance itself: your own photo, with the right button ringed,
the step in big text, read out loud.

## What it does

**Snap it once.** Take one photo of the buttons. Panel reads every button and dial, in any script:
the text exactly as printed, a short English meaning, the icon when there are no words, and whether
you press, hold or turn it. The quick check is optional.

**Ask anytime, even offline.** Type or say "heat for 1:30". Your photo zooms to the first button,
ringed in amber, one step at a time in large text, read aloud. Units stay as
printed (°C or °F, 24-hour or 12-hour), never converted.

**Any appliance, any language, any standard.** We tested real US appliances (English, °F) and real
European appliances with Dutch labels (°C). On a Dutch dryer, Panel says "Turn the dial to Extra
Snel 40' (Super Quick 40')", and read-aloud adds where to look: "the setting marked Extra Snel 40".

**Speak your question, and get steps in your language (8 languages), with recognition, translation and read-aloud all on the device.** Tap the microphone and say "heat for 1:30". A chip on each answer picks the language:
English, the panel's own language in one tap (Nederlands on the Dutch dryer: "Draai de knop naar
Extra Snel 40'"), or any of English, Nederlands, Español, Deutsch, Français, 中文, 日本語 and हिन्दी,
remembered for each appliance. The Ask screen and the suggestion chips switch the moment you pick a
language, before you ask anything. The sample appliances ship their chips in every language, so they
switch with no download, even offline; on a new appliance the translator downloads on that tap and
the chips change when it's ready. A new Scan starts in the language you last chose. Tapping a chip
asks the same how-to as in English, so the buttons never change with the language. Button names stay
as printed; their meanings are translated on the device (Chrome's Translator API or ML Kit), and
numbers and units are never translated. Read-aloud uses a voice on the device in that language, or says there isn't one and
offers English.

**Icon-only buttons say what they do.** On an air purifier with no words on it, "turn on auto mode"
gives "Press Auto Mode (A button)", and "highest fan speed" gives "Press Fan Speed (fan button)
until the highest setting is shown", never a single press.

**It never makes up a button.** Ask a dryer to make toast and it says "This dryer can't make toast.
Try:" with a few things it can do. If it isn't sure, it asks ("Which cycle should the dial be on?")
with the printed choices as buttons. It never swaps in a stand-in: if "keep warm" has no
button on the map, it says "If you can see it, tap it on the photo", checks that one spot and learns the button.
A job the appliance doesn't have is a plain no, never a stand-in program: "quick dry" on a washer
says "This washer doesn't dry." and offers "Quick wash" (and that Spin/Drain removes water but
doesn't dry); "quick wash with extra dry" on a dryer offers the drying part on its own.

**Disclosure:** one sample, "Microwave (Chinese labels)", is a real microwave photo with its labels
added digitally. It's always labelled "Simulated foreign-language panel (labels added
digitally)".

## How we built it

Panel is a **hybrid built on Firebase AI Logic**. The expensive seeing happens once in the cloud. The
answering happens every time on the device.

- **Scan:** one photo goes to Gemini through Firebase AI Logic. It returns a structured map of every
  control with its box on the photo. In the background, Gemini also writes 10–15 reusable how-tos.
- **Every appliance is learned from its photo. A small safety net checks every answer against the
  buttons in the photo and blocks invented buttons, wrong press/hold and stand-ins; it stepped in on
  62 of 837 answers in testing.** Once per appliance, as text only,
  Gemini learns its own words: what each button is called in everyday words, what it acts on, and
  the jobs that kind of appliance has a button for. It asks three times and keeps what at least two
  answers agree on; plain code checks it before it's saved. A small built-in list of functions (keep
  warm, popcorn…) still says "I couldn't find a … button" when nothing on the panel is that
  function, so learning can add matches but never remove one.
- **Ask:** Gemini Nano answers through Firebase AI Logic hybrid inference with `PREFER_ON_DEVICE`.
  On the web that's Chrome's Prompt API. On Android it's `firebase-ai-ondevice` with the ML Kit
  GenAI Prompt API on AICore. Nano picks a how-to and fills in the numbers, working only from the
  saved map as text.
- **Plain code checks every answer.** Every button must exist on the map. Every number must come
  from your words. Start comes last. Settings you didn't ask for are dropped, and one button is never
  swapped for another. The checks live in one shared TypeScript core with 343 unit tests. A Kotlin
  port runs the same shared test vectors (397 cases), in every answer language.
- **Honest labels:** each answer's chip comes from the SDK's `inferenceSource`: "Instant ·
  offline-ready" or "Answered online".
- **App Check** (reCAPTCHA Enterprise on web, a debug provider in the judge APK), a **Remote Config**
  kill switch on every cloud call, and **Firebase Hosting**.
- **One design-token file** for web and Android.
- **Accessibility:** text ≥ 18 px, tap targets ≥ 48 px, offline read-aloud, never colour alone, and
  0 axe violations on the screens we check.

**Privacy.** The photo is sent once, at Scan. After that one-time scan, the photo and the map stay on
your device. Only the text of your question can go online, only when the device is busy or not
ready, and the answer is labelled "Answered online". "Keep my questions on this phone" ("on this
device" on the web) turns that off. There are no accounts and no analytics.

## Challenges we ran into

**On-device vision wasn't ready.** Our first plan read the photo on the device. Across 9 real
appliance photos, it got **1 of 9** fully right, took about **35 s** per photo, and invented controls
(a number pad on an oven). So we flipped the hybrid: the cloud looks once, and the device works over
text.

**A small model needs guard rails.** Asked directly, Nano got "heat for 1 minute 30 seconds" wrong
("Start, +30 Sec"). With saved how-tos, a schema that allows only real button ids, and the code
checks, the same goal was right **5 of 5** times in 1.0–1.2 s.

**Real panels are messy:** dials named after their Off position, labels split across lines,
icon-only buttons, hold-only functions. Every fix is general, with a synthetic test, never tuned to
one photo.

**The Scan varies more than the answers.** The same answering code scored 73.5–75.7% on three fresh
Scans of the same photos. The one-time cloud Scan is the biggest source of error, which is why Panel
offers a quick check and tap-to-teach.

## Accomplishments that we're proud of

- **Works on appliance types it was never tuned on** (6 invented panels: coffee maker, kettle, AC
  remote, rice cooker, garage keypad, car seat heater): **76.3–77.4%** averaged over 3 independent
  Scans across the last three builds; lowest run **70.0–73.3%**. Per panel (latest): rice cooker
  100%, garage keypad 100%, car seat heater 75%, AC remote 72%, kettle 67%, coffee maker 56%.
- **27 real appliance photos** (US and EU; English, Dutch and icon-only labels; straight, angled,
  wide and sideways): **74.3%** averaged over the same 3 Scans; lowest run **71.4–73.0%**.
- **Learned words beat fixed word lists** on the same saved Scans: 74.3% vs 73.9% on the 27 photos,
  77.4% vs 75.6% on the never-seen types. The safety net stepped in on 62 of the latest 837 answers
  (7.4%), mostly saying "I couldn't find a … button" instead of using a stand-in. It doesn't make
  every answer right; the misses are in [docs/ROBUSTNESS.md](ROBUSTNESS.md).
- **Questions an appliance can't do:** every sample asked the other samples' demo goals, 165
  questions on device. Stand-in steps for a job the appliance doesn't have went from 34 of 71 to
  **14 of 71**, with **0 of 11** wrong "can't" answers; the saved Scan scores are unchanged.
- **Final build on a Pixel:** 12 demo goals, US and Dutch, **3/3** each, every answer on device. After the
  can't-do fix: the same 16 demo flows word for word, and the two stand-in cases now say "This
  washer doesn't dry." and "This dryer doesn't wash.", on device.

- **Microwave, 1 minute 30 seconds:** 5/5 on the device in Chrome (1.0–1.2 s) and 5/5 on a Pixel;
  the short "heat for 1:30" 3/3 on the Pixel. Answered online on the live site, also right, 2/2.
- **100 questions in a row:** 98 answered on the device. The other 2 stalled and were answered
  online, both right. Median 2.1 s.
- **US demo flows on a Pixel:** microwave, fridge fast cool and dishwasher quick cycle, **5/5** each.
- **Real Dutch appliances (°C):** dryer, washer (both goals), dishwasher, oven timer and thermostat
  **3/3** each, on both web and Pixel. The miss we report: after a fresh Scan, air fryer "keep
  warm" **0/3**, the case that led us to tap-to-teach; with the button taught by one tap, **3/3**.
- **Holdout of 8 photos we never tuned on:** **5/8** right by hand. The strict automatic scorer
  gives **2/8** because it can't match icon names to words. Both are our lowest runs.

## What we learned

Put each model where it's strong. The big model reads the photo once, the small model answers
forever, and plain code keeps both honest. Then label where every answer came from.

## What's next for Panel

- Sharing a scanned appliance with family.
- Smarter thermostats (the heat/cool switch) and multi-button combinations.

---

## 4. Built with

firebase-ai-logic, gemini, gemini-nano, chrome-prompt-api, ml-kit, aicore, chrome-translator-api, ml-kit-translate, speech-recognition, firebase-app-check, recaptcha-enterprise, firebase-remote-config, firebase-hosting, android, kotlin, jetpack-compose, room, typescript, preact, vite, vitest, indexeddb, axe-core

---

## 5. Try it out links

- Live app: https://second-look-3ed8c.web.app
- Source: https://github.com/4KInc/Panel
- Android judge APK: https://github.com/4KInc/Panel/releases

---

## 6. How the project meets the main technology requirement

Panel is built on Firebase AI Logic hybrid inference, on both web and Android. Scan calls Gemini
through Firebase AI Logic in the cloud, once per appliance, to turn a photo into a structured map of
its controls and a set of reusable how-tos. Every question then goes through the same SDK with
PREFER_ON_DEVICE: on the web through Chrome's Prompt API, and on Android through
firebase-ai-ondevice with the ML Kit GenAI Prompt API on AICore. So Gemini Nano answers on the
device, instantly, privately and offline. If the device is busy or the model isn't ready, the SDK
falls back to the cloud with the question text only, never the photo. Panel reads the SDK's
inferenceSource to label every answer "Instant · offline-ready" or "Answered online". Firebase App
Check, a Remote Config kill switch and Firebase Hosting complete the Firebase side.

---

## 7. Testing instructions for judges

No account, sign-in or credentials are needed.

Web, no setup (any modern browser)

1. Open https://second-look-3ed8c.web.app.
2. The eleven sample appliances are already saved on the first visit, each marked "Sample" (if
   Home is ever empty, press Try a sample to add them again): six real Dutch appliances (EU: °C,
   24-hour), Dryer (Dutch), Washer (Dutch), Dishwasher (Dutch), Oven (Dutch), Air fryer (Dutch) and Thermostat (Dutch); a US
   Microwave, Refrigerator, Dishwasher and Dryer; and Microwave (Chinese labels),
   a simulated foreign-language panel (labels added digitally).
3. Open Dryer (Dutch), type quick dry, 40 minutes and press Ask (the arrow). The answer
   opens one step at a time, with the photo zoomed to the dial, ringed in amber: "Turn the dial to
   Extra Snel 40' (Super Quick 40')". Press Next, then Done to see all the steps, and
   Read aloud (the speaker at the top) to hear them.
4. Go back to Your appliances, open Microwave and ask heat for 1:30.
5. On the dryer, press Nederlands at the top: the suggestion chips and the Ask screen switch to
   Dutch at once, with no download. Ask again, and the steps read "Draai de knop naar Extra Snel
   40'"; Read aloud reads them in Dutch if your computer has a Dutch voice.
6. Ask the dryer to make toast to see how Panel says no.
7. If your browser can't run on-device AI, Home shows a short note ("This browser can't answer
   offline, so your answers come online…") and each answer is labelled Answered online. Tap the
   label to see what was sent: only your question, never your photo.

On the device, desktop Chrome

1. Use up-to-date Chrome on Windows, macOS, Linux or a Chromebook Plus, with about 22 GB of free
   disk and a GPU with more than 4 GB of memory (or 16 GB of RAM and 4 cores).
2. Open chrome://on-device-internals to check that the model is there and ready. If Panel says it
   can't answer offline, follow How to turn on offline answers → in the app.
3. In Panel, press Set up offline answers if it's shown, and wait for the Works offline
   badge (about 30 s the first time, while it says "Warming up… (first time only)").
4. Ask again. Answers now say Instant · offline-ready. Turn off Wi-Fi and ask once more: it still
   answers.

Your own appliance

Press Add an appliance, then Take or choose a photo of its buttons, straight on. Check what
it found ("Look right? Tap anything we missed.") or press Looks good, confirm the name and ask.
Scanning needs the internet. Asking afterwards doesn't.

Android judge APK

1. On an Android phone, open https://github.com/4KInc/Panel/releases and download
   panel-judge.apk. Allow "Install unknown apps" when asked, and install it. Or, from a computer:
   adb install panel-judge.apk.
2. Open Panel. The same eleven sample appliances are already saved.
3. Wait for Works offline, open an appliance and ask (for example, Dryer (Dutch):
   quick dry, 40 minutes).
4. On-device answers need a phone with Gemini Nano on AICore (for example, a recent Pixel). On other
   phones, answers are labelled Answered online.
5. The judge APK carries one App Check debug token, registered for the judge build; it stays
   registered after judging, so the APK keeps working. If cloud features are refused, Scan says so and asking
   keeps working on the phone.

---

## 8. URL to a working demo, hosted application or test build

https://second-look-3ed8c.web.app

---

## 9. License URL

https://github.com/4KInc/Panel/blob/main/LICENSE (Apache-2.0)

---

## 10. Project start date

11-23-26

---

## 11. Project media

Image gallery (3:2, 1620x1080 JPEG, all under 5 MB; stills from the demo video, brand logos
blurred). Upload in this order; the first one is the project thumbnail. Captions are under
140 characters, Devpost's limit.

1. 01-hook-dutch-dryer.jpg: A real dryer in Amsterdam, asked in Dutch. Gemini Nano answers on the phone in Dutch and rings the dial on the saved photo.
2. 02-never-seen-purifier.jpg: An air purifier Panel had never seen: one cloud Scan reads its buttons, then on-device Nano answers "Press Auto Mode".
3. 03-offline-airplane.jpg: Airplane mode on, no internet. Panel still answers on the phone with Gemini Nano: which button to press and when to stop.
4. 04-us-dishwasher.jpg: "Heavy wash with sanitize": three numbered steps on the photo, pressed in order on the real dishwasher.
5. 05-voice-microwave.jpg: Asked by voice: "heat for 1 minute 30". Five steps, then the same five presses on the real microwave.
6. 06-amsterdam-dishwasher.jpg: A Dutch dishwasher asked in English. Each step shows the Dutch name as printed, with its English meaning.
7. 07-chinese-labels.jpg: Any language: a simulated Chinese-labelled panel (labels added digitally), answered and read aloud in Chinese.
8. 08-cant-make-toast.jpg: Honest answers: "This microwave can't make toast." Panel says no and suggests what the microwave can do.
9. 09-which-cycle.jpg: When a goal is unclear, Panel asks "Which cycle?" and lists the dryer's real cycles instead of guessing.

Demo video URL: the YouTube link, public or unlisted with no password, once uploaded.
