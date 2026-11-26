# Filming day

The run sheet for recording the demo video. The beats, captions and crops are in
[SHOT-LIST.md](SHOT-LIST.md); this page is the order of work on the day. Rules that hold for every
take:

- **No logos or brand names in frame.** Crop the dishwasher strip, frame only the fridge's control
  strip, and keep the microwave framed on the keypad (see the crop table in SHOT-LIST.md).
- **The hook panel is simulated and says so.** "Simulated foreign-language panel (labels added
  digitally)" stays on screen (in the app and as a caption) for the whole hook. It is a screen
  recording only, never followed by a press on a real microwave.
- **Real timings.** Don't speed up an Ask. If you cut the Scan wait, put the real time on screen.
- **"Check the display before pressing Start."** is in frame at least once.

## The day before

1. **App Check:** register the judge APK's debug token in the console (see CONSOLE-CHECKLIST.md).
   Without it, Scan says "Cloud features unavailable right now" (Ask still works).
2. **Pixel:** charged and kept plugged in between takes. Do Not Disturb on, brightness high,
   animations at the normal speed (the guided zoom needs them), text size as you want it shown.
3. **Fresh install** of `panel-judge.apk` (0.2) from the draft release. The four demo panels should
   be on Home, including "Microwave (simulated Chinese labels)".
4. **Rehearse the three flows and the hook, 2 runs each,** on the Pixel: microwave "heat for 1:30",
   fridge "turn on fast cool", dishwasher "run a quick cycle with heat dry", and the hook. Write the
   times shown under each answer in the take log below.
5. **Chrome:** a clean profile window (no bookmarks bar, no extensions), the live site open, "Ready
   on this device" showing. Full screen or crop to the page.
6. **Appliances:** wipe the panels, check that nothing branded is in the frame lines, and plan the
   light so the buttons don't glare.

## On the day: order of shots

Shoot the screen recordings first (they don't depend on light), then the appliances.

| #   | Shot                     | Device         | Setup                                                                                             | Done when                                                                 |
| --- | ------------------------ | -------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | Hook + Scan              | Pixel (screen) | Open Panel, wait for "Ready on this device" (26–29 s). Scan → Choose photo → the simulated photo  | The answer "Press 加热 时间 (cook time)…" with the amber ring; caption on |
| 2   | Same answer in Chrome    | Chrome         | Saved simulated panel, "heat for 1:30"                                                            | 3 s of the answer with "Answered on this device"                          |
| 3   | Guided steps             | Pixel (screen) | Microwave → "heat for 1:30" → One step at a time                                                  | The zoom glides through every step to Start; Back and Next both shown     |
| 4   | Read-aloud               | Pixel (screen) | Same answer → Read all steps                                                                      | The phone's voice reads to "Check the display before pressing Start."     |
| 5   | Offline, real fridge     | Pixel + camera | Wi-Fi and data off. "turn on fast cool"                                                           | The badge on the photo, then a hand holding the real button for 3 seconds |
| 6   | Real microwave           | Pixel + camera | Still offline. "cook for 1 minute 30 seconds"                                                     | Steps and rings, "On this device · N s" in shot, then the real presses    |
| 7   | Dishwasher               | Pixel + camera | Saved map (no fresh Scan). "run a quick cycle with heat dry"                                      | Steps and rings; strip cropped                                            |
| 8   | Privacy switch           | Pixel (screen) | Ask → Answer settings → "Only answer on this device"                                              | The switch and its sentence, 5 s                                          |
| 9   | Honest failure           | Pixel (screen) | Microwave "make toast" → "This panel can't do that." Dryer "timed dry for 40 minutes on low heat" | The calm answer; the dial question with its printed positions as buttons  |
| 10  | Ask again (optional)     | Pixel (screen) | Home after shot 6                                                                                 | Tap "Ask again" on the microwave card; the answer appears                 |
| 11  | Android card for the end | Pixel (screen) | Home in light and dark                                                                            | A clean still of the compact cards                                        |

Notes:

- **Shot 1:** after opening, wait for "Ready on this device" before the first Ask, or the answer is
  labelled "Answered online". If that happens, keep the take only if you want to show the label;
  otherwise wait and ask again.
- **Shots 5–7:** turn Wi-Fi back on after shot 7. The fallback can't help while offline.
- **Shot 7:** never re-scan the dishwasher on camera. 2 of 9 fresh reads merged its two Options
  buttons; the saved map is right.
- **Shot 9:** the dryer takes 5–9 s to answer. Trim the wait and say so on screen.
- **Voice input:** film the 5 s Speak beat only if it worked in rehearsal. Otherwise give the time
  to the honest-failure beat.

## Take log

| Shot | Take | Where answered (line under the answer) | Time shown | Right? | Notes |
| ---- | ---- | -------------------------------------- | ---------- | ------ | ----- |
|      |      |                                        |            |        |       |

## If something goes wrong

| What you see                                   | Do this                                                                                        |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| "Cloud features unavailable right now" on Scan | The App Check token isn't registered (or the kill switch is off). Fix it, then reshoot 1.      |
| "Getting ready… about 30 s"                    | On-device AI is still loading. Wait for "Ready on this device", then ask again.                |
| An answer says "Answered online"               | It stalled or wasn't ready. Fine to keep (it's labelled); for the offline beat, retake.        |
| The ring sits on the wrong button              | Note it in the take log, don't use the take. Check the saved map with the Quick check later.   |
| The zoom doesn't move                          | Animations are off in the phone's settings (Panel then cuts instead of gliding). Turn them on. |

## After

1. Export, then check every frame for logos, the "Simulated…" caption on the hook, and real timings.
2. Copy the final times into DEMO-NOTES.md if they differ from the rehearsal.
3. Keep raw footage and stills out of git (they show the photos).
