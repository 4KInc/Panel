# Panel: Point, ask, press.

_Devpost write-up. Under 1,000 words. No appliance brands appear in the text, screenshots or video._

## Inspiration

Small, low-contrast labels defeat low vision. A new microwave has twenty identical buttons. A
rental has a machine labelled in a language you can't read. The manual is gone, and "which button
heats?" has no easy answer. We wanted the answer on the appliance itself: your own photo, with the buttons
to press ringed and numbered, in big text, read out loud.

## What it does

**Scan once.** Take one photo of the buttons. Panel reads every control: its printed text, in any
script, the language, a short English meaning, the icon when there is no text, where it is, and
whether you press or hold it. A quick check lets you fix a misread; you can skip it and answers
still work. The photo and the map stay on your device. There is no account and no sync.

**Then just ask, any time, offline.** Type or say "heat for 1:30". Panel answers on the device in
about a second. Your photo zooms to the first button, ringed in amber with its step number, and the
step reads in huge text: "Press 加热 时间 (cook time)". Next glides to the next button. Read-aloud
says where to look: "the button marked with Chinese characters". Every answer ends with "Check the
display before pressing Start."

**It never makes up a button.** If the panel can't do something ("make toast" on a microwave), it
says so. If it isn't sure, it asks ("Which cycle should the dial be on?") with the printed options
as buttons.

**Disclosure:** the foreign-language panel in our demo is simulated. Its Chinese labels were added
digitally to a photo of a real microwave. The app shows "Simulated foreign-language panel (labels
added digitally)" under its name, and the video keeps that caption on screen.

## How we built it

Panel is a **hybrid**: the expensive seeing happens once in the cloud, and the reasoning happens
every time on the device.

- **Scan** sends one photo to a cloud vision model, which returns the panel map with boxes. In the
  background the cloud also writes 10–15 reusable how-tos ("cook for {minutes} min {seconds} s").
- **Ask** runs the on-device model over the saved map as text. It picks a how-to and fills in the
  numbers, or composes steps from the buttons when none fits ("Suggested steps — check the
  display").
- **Plain code checks every answer.** Every button must exist on the map, every number must come
  from your words, and nine rules (R0–R8) fix known mistakes: power first, Start last, no settings
  you didn't ask for. The rules live in one TypeScript package with 203 unit tests. A Kotlin port
  is held to it by 231 shared test vectors that both platforms run.
- **Two apps, one design:** web and Android read colour, type and spacing from one token file.
- **Honest labels.** The line under each answer comes from the SDK's report of where the model
  actually ran: "Answered on this device · 1.0 s" or "Answered online".

**Privacy.** The photo is sent once, at Scan. Questions are answered on your device. If on-device
AI stalls and you're online, the question text (never the photo) is answered online and labelled.
One switch, "Only answer on this device", turns that off. There's no analytics.

**Accessibility.** Automated checks find 0 accessibility violations on every screen we test, light and
dark. Text is at least 18 px and every control at least 48 px.
Nothing relies on colour alone, and reduced motion is respected: the zoom becomes a cut and the
pulse stops.

## Challenges we ran into

**On-device vision wasn't there.** Our first plan read the photo on the device. Across 9 real
appliance photos, the small model got **1 of 9** right, took about **35 s per photo**, and invented
controls (a number pad on an oven). So we flipped the hybrid: the cloud looks once, and the device
reasons over text. That turned 35 s and mostly wrong into about a second and mostly right, offline.

**Small models need guard rails.** Asked raw, "heat for 1 minute 30 seconds" got the wrong buttons
("Start, +30 Sec"). With saved how-tos, a schema that only allows real button ids, and the rule
checks, Panel got it right **5 of 5** times in 1.0–1.2 s.

## Accomplishments that we're proud of

- **98 of 100** questions in a row answered on the device; the other 2 stalled and were answered
  online, both right. Median 2.1 s.
- On an Android phone: microwave 1:30, fridge fast cool and dishwasher quick cycle each **5/5**.
- Holdout of 8 photos we never tuned on: **5/8** right by hand. We report the lower numbers too:
  **2/8** by the strict automatic scorer, which can't match icon names to words.
- A design where the photo is the interface, and amber means only "press here".

## What we learned

The best split put each model where it is strong: the big model reads the photo once, the small
model answers forever, and plain code keeps both honest. We also learned to write the calm sentence
first ("This panel can't do that.") and to label where every answer came from.

## What's next

- Answers in more languages. The wording already lives in one table.
- Better thermostat and dial handling. The heat/cool switch is often missed on the device.
- Sharing a scanned panel with a family member as a file. Export and import already work.

## Built with

Firebase AI Logic (hybrid inference: cloud at Scan, on-device Gemini Nano at Ask, with
`PREFER_ON_DEVICE`), Firebase App Check, Remote Config (a kill switch on every cloud call), Firebase
Hosting, TypeScript, Vite, Preact, Kotlin, Jetpack Compose, Room, axe-core and Vitest.

**Try it:** https://second-look-3ed8c.web.app (desktop Chrome with the on-device model; it falls back
to the cloud, labelled). **Android:** the judge APK on the repository's Releases page.
