## Panel — what we tried (5-line summary for the README)

- **Tried:** on-device Gemini Nano in desktop Chrome (Prompt API directly, and Firebase AI Logic `ONLY_ON_DEVICE`) reading 9 real photos of home-appliance panels, returning the button sequence for a goal plus each button's position.
- **Accuracy:** 1/9 (Prompt API) and 0/9 (Firebase) photos fully right, against a 7/9 target; Firebase's on-device path was no better, because it wraps the same model.
- **Speed:** about 34–36 s median per photo (about 22 s for the first call), far too slow to help someone standing at the appliance.
- **Failure modes:** invented controls (a number pad on an oven, a dial on a thermostat), icon-only buttons misread (Back instead of Home), steps repeated (8× "Express Cook"), Power never mentioned on any washer or dryer.
- **Positions:** predicted boxes landed on the right button only occasionally (dryer Power/Start), so visual highlights weren't viable; we dropped Panel.

