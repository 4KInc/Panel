# Panel design direction (for approval)

**The photo is the interface.** Your own photo of the panel is the screen; everything else is a
tray that slides over it. This is a visual and interaction layer only: every flow, rule, label and
test stays as it is.

## The idea in one rule

**Amber means "press here", and nothing else.** One warm indicator colour, the colour of an
appliance's indicator light, is used only for the ring around the control to press, its step
number, and the current step in the progress bar. Buttons, chips and status are graphite or steel
on enamel white (dark mode: panel glass). So on any screen, the eye goes to the one amber thing.
It is never the only cue: the ring also has a step number, the step card names the control, and a
screen reader hears "Step 1 of 5: press Cook time, the button marked with Chinese characters.
Below the number keys, on the left."

## Tokens: [tokens.json](tokens.json)

- **Colour:** enamel `#F4F5F3`, white trays, bezel `#E6E9EA`, graphite ink `#1E2328`, steel
  `#545B63`, indicator amber `#FFB000` (only as a fill, under graphite text, with a dark halo so it
  reads on any photo). Dark: glass `#14181C`, ink `#EEF0F2`, amber `#FFB72B`. All 24 text and
  outline pairs pass WCAG AA in both modes (`shoot.py` prints the check).
- **Type:** one family, Atkinson Hyperlegible Next (made by the Braille Institute for low-vision
  readers), with Noto Sans SC for printed CJK labels. Caption 18, body 20, title 25, headline 32,
  current step 44 (56 on a laptop). Nothing under 18 px.
- **Shape:** radius follows hardware: 12 for keys, 18 for controls, 28 for glass and sheets, pills
  for chips. Printed names are drawn as keycaps: `Press [加热 时间]`.
- **Elevation:** only sheets over the photo float; Home cards are flat with a line.
- **Motion:** 140 / 240 ms for responses, a 600 ms glide between steps, a 1.6 s pulse on the ring,
  and a 70 ms stagger as controls land in the Scan reveal. Reduced motion: the glide becomes a
  cut, the pulse is dropped, and the reveal shows every control at once.
- **Size:** targets at least 48 px; main actions 64 px; focus ring 3 px, offset 3 px.

**How it becomes code:** `tools/design/gen-tokens.mjs` turns `tokens.json` into
`apps/web/src/ui/tokens.css` (CSS variables for `:root`, plus `prefers-color-scheme: dark`), and
into `apps/android/.../ui/Tokens.kt` (a Compose `ColorScheme` for light and dark,
`Typography` in sp, shapes and durations). Both files are generated and checked in, and a test
fails if they drift from `tokens.json`. The font ships with the app (web: self-hosted woff2 from `@fontsource`;
Android: `res/font`), so nothing loads from a font service at run time. Chinese and Japanese labels
use the system's CJK font (Noto Sans SC is named first but not bundled, to keep the web app small).

## Signature moments (mockups)

| Moment           | What you see                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home**         | A shelf of appliance cards, each a close crop of its own panel, the note line, "Last asked: …" and one-tap **Ask again**. Empty state: a viewfinder with one amber key, "Scan your first appliance".                                                                                                                               |
| **Scan**         | 1: camera frame with a guide, "Fit the buttons inside". 2: the reveal, each control outlined as it's read, "Learning your microwave… 13 found so far". 3: "Found 29 controls", a light sheet with the name, the note and a big **Skip**.                                                                                           |
| **Ask**          | The full-bleed photo, one large "What do you want to do?" field with the mic, suggestion chips from the saved how-tos, "Ready on this device".                                                                                                                                                                                     |
| **Guided steps** | The photo zooms and pans to the control, with a pulsing amber ring and its step number. The step is huge in the tray: "Press [加热 时间] (Cook time)", where it is, a progress bar, Back / read aloud / Next, and **All steps**. Next glides to the next control. The last step carries "Check the display before pressing Start." |
| **Hybrid chip**  | On every answer: a device icon with "On this device · 0.9 s", or a cloud icon with "Answered online". Tap for one line: "Answered by the AI on this device. Your question didn't leave it." Same quiet style for both, so neither looks like an error.                                                                             |
| **Calm states**  | "This panel can't do that" with alternatives as chips; the dryer's cycle question as big chips, with the dial outlined (dashed white, not amber: nothing to press yet); "Getting ready… about 30 s"; "You're offline"; "Cloud features unavailable right now". A soft panel with an outline glyph, never red.                      |

The phone frame is 412 × 892 (Android); the laptop frame is 1280 × 800 (web), where the tray
becomes a side panel and the photo stays in view.

## Files

- `mockups/{home,scan,ask,guided,calm}.html`, with `?device=phone|laptop&theme=light|dark` and the
  frame (`frame=1..3`, `step=1|2`, `state=cant|cycle|ready|offline|cloud`, `empty=1`).
- `mockups/shoot.py` builds `mockups/local/` (tokens CSS, the logo-blurred photos and their saved
  maps) and screenshots every page into `mockups/shots/`. Both folders are git-ignored because they
  contain the photos. Run `python3 -I design/mockups/shoot.py` from the repo root.
- The photos come from the judge bundle (logos blurred) and, for the dryer, the local backup, with
  its packaging and two printed feature names blurred.
