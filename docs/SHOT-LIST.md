# Shot list (demo video, 3:00 or less)

Recorded on the Chrome web app (on-device AI), with the saved panels. **No fresh reads during the
Ask beats:** the dishwasher, fridge and microwave answers use the maps already saved on the device
(see DEMO-NOTES.md for why: 2 of 9 dishwasher re-reads merged the two Options buttons).

**Any appliance, any language, any standard.** The hook is a **real Dutch dryer** (EU: °C,
24-hour clock, Dutch labels), the panel **"Dryer (Dutch labels)"** bundled in the judge APK. Two
continents: the US panels (°F, 12-hour, English: microwave, fridge, dishwasher) and the EU panels
(°C, 24-hour, Dutch: dryer, dishwasher). Answers keep the panel's own units; nothing is converted.

**The simulated Chinese panel is optional, montage only:** "Microwave (Chinese labels)" is the
owner's microwave photo with Chinese labels added digitally (`tools/foreign-panels/label_photo.py`).
If it appears at all, it is a 2–3 s screen-recording cut in the montage, with **"Simulated
foreign-language panel (labels added digitally)"** on screen as a caption the whole time (the app
also shows it under the panel's name), and never followed by a press on a real microwave.

**No logos or brand names anywhere.** Crop or blur before export:

| Shot                                 | Where the badge is                                                                                  | What to do                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Dishwasher                           | Logo at the left end of the black control strip                                                     | Crop from the "Extended Soak" label to the right edge, or blur     |
| Fridge                               | Logo top right of the right upper door; a company-branded magnet and a souvenir magnet on the doors | Frame only the black control strip; blur if the doors are in frame |
| Microwave                            | None in the saved photo; check the door frame if re-shot                                            | Keep framing on the keypad                                         |
| Microwave (Chinese labels)           | None in the source photo (the printed heading is covered)                                           | Montage only; keep the "Simulated…" caption in frame               |
| Air purifier                         | Check the front and the control ring for a badge                                                    | Frame only the icon buttons; blur any badge                        |
| Dryer (Dutch labels), EU             | Badge and series name, top left of the front panel                                                  | Bundled photo is blurred; re-shoots: frame the dial and Start/Stop |
| Dishwasher (Dutch labels), EU        | Badge at the left of the strip; door stickers; series name at the right; printed feature names      | Bundled photo is blurred; frame the buttons; check feature names   |
| Other EU appliances (not in the APK) | Washer, oven, air fryer and thermostat photos all show a badge                                      | Not in the video unless cropped or blurred first                   |
| App screens                          | The saved photo appears on Home cards and behind highlights                                         | Same crops apply to the thumbnail and the Ask photo                |
| Browser chrome                       | Tab title, bookmarks bar, extensions                                                                | Full-screen window or crop to the page                             |

| Time      | Beat                                       | On screen                                                                                                                                                                                                                                                                                                                                                                               | Voice-over (plain words)                                                                                                     |
| --------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:12 | Hook: a dryer in a language you can't read | **Real Dutch dryer.** The dial and Start/Stop (badge out of frame). Pixel: Home → "Dryer (Dutch labels)" → "quick dry, 40 minutes" → "Turn the dial to Extra Snel 40' (Super Quick 40')" → "Press Start Stop"; a hand turns the real dial. Optional 2–3 s montage cut: the simulated Chinese panel with its caption.                                                                    | "Here's a dryer in a language you can't read. Which setting is quick dry?"                                                   |
| 0:12–0:45 | Scan once (screen recording)               | Pixel: Scan → **Choose photo** → the Dutch dishwasher photo (upright) → "Scanning your appliance…" (cut the wait; real time on screen, ~14 s) → "Quick check (optional)" → **Skip** → Ask "quick wash with extra dry" → "Press Snel (Quick) → Press Extra Droog (Extra Dry) → Press start". 3 s of a US panel (°F, 12-hour) in Chrome: two continents, one app. Then cut to the fridge. | "Scan it once: one photo, read in the cloud, in any language. Skip the check if you like; then just ask."                    |
| 0:45–1:20 | Ask on device, offline (real appliance)    | **Cut to the fridge** (real). Wi-Fi off on the Pixel; "Works offline". "turn on fast cool" → "Hold the fridge button for 3 seconds" with the badge; a hand holds the real button. Then the real microwave: "cook for 1 minute 30 seconds" → steps + highlights; "On this device · N s" in shot                                                                                          | "From then on, questions are answered on your device. No network needed."                                                    |
| 1:20–1:45 | Step mode + read-aloud, in Dutch           | Pixel, Dryer (Dutch labels): "quick dry, 40 minutes" → tap **Nederlands** → "Draai de knop naar Extra Snel 40'" → **Volgende** → "Druk op Start Stop". Tap **Voorlezen**: the phone reads the step in Dutch, on the device ("Stap 2 van 2. Druk op Start Stop. Helemaal rechts."). Big text, one step at a time; Back / Next at the bottom                                              | "Big text, one step at a time, read out loud, in your language."                                                             |
| 1:45–2:00 | An appliance with no words                 | Pixel, Air purifier (icon-only buttons; crop any badge): "turn on auto mode" → **"Press Auto Mode (A button)"**, then "highest fan speed" → "Press Fan Speed (fan button) until the highest setting is shown"                                                                                                                                                                           | "No words on the buttons? It says what each one does."                                                                       |
| 2:00–2:05 | Privacy setting (5 s)                      | Ask → "Answer settings" → "Only answer on this device" switch                                                                                                                                                                                                                                                                                                                           | "Want it never to go online? One switch."                                                                                    |
| 2:05–2:10 | Voice input (5 s)                          | Pixel, Microwave: tap **Speak**, say "heat for 1:30" → "Press Cook Time / 1 / 3 / 0 / Start Pause" with the badges. Recognised on the phone                                                                                                                                                                                                                                             | "Or just say it."                                                                                                            |
| 2:10–2:30 | Honest failure                             | Microwave: "make toast" → "This panel can't do that." (3/3). Dryer: "timed dry for 40 minutes on low heat" → "Which cycle should the dial be on?" with the printed positions as buttons (trim the 5–9 s wait)                                                                                                                                                                           | "When it can't, it says so. When it isn't sure, it asks. A safety net checks every answer against the buttons in the photo." |
| 2:30–2:45 | Hybrid explanation                         | Simple diagram: one cloud look (photo → map) → saved on device → instant private answers. Line: "If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled."                                                                                                                                                                        | "The cloud looks once. Your device helps forever, privately."                                                                |
| 2:45–2:52 | Android                                    | Pixel Home with the compact cards (FILMING-DAY.md, shot 11)                                                                                                                                                                                                                                                                                                                             | "Also on Android."                                                                                                           |
| 2:52–3:00 | Close                                      | "Panel. Point, ask, press."                                                                                                                                                                                                                                                                                                                                                             | "Panel. Point, ask, press."                                                                                                  |

Notes:

- After opening the app, wait for "Ready on this device" (26–29 s from a cold start) before the
  first Ask; asked sooner, the answer comes from the cloud (labelled "Answered online").
- Show real timings. Don't speed up the Ask beats; if the Scan wait is cut, put the real time on
  screen.
- Every answer with steps ends with a safety line: "Check the display before pressing Start." when a step
  presses Start, else "Check the display shows the change." Keep it in frame once.
- The Dutch dryer hook is a real appliance: the answer and the real dial can share the frame.
- The US dryer isn't a demo flow (answers take 5–9 s; see DEMO-NOTES.md); it appears only for
  the cycle question. The Dutch dryer is the hook (see DEMO-NOTES.md §9).
- "I couldn't work that out" isn't in the video: no plain goal triggered it reliably.
- The answer-language chip and the Dutch read-aloud work offline: in airplane mode the Dutch and
  中文 answers came back in 5.4–5.5 s on the Pixel.
- Optional, only if Japanese appliance photos arrive: a 2–3 s cut of the same answer in 日本語 (a
  printed name with its meaning translated on the device, "Cook Time (調理時間) を押す"). Japanese
  works but isn't featured.
