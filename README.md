# Panel

**Point, ask, press.** Panel is an accessibility-first appliance assistant for low-vision users, older adults and anyone facing an unfamiliar appliance. You photograph an appliance's control panel once; a cloud model (Firebase AI Logic) maps its buttons. After that, you ask in plain words ("cook for 1 minute 30") and the on-device model answers privately and offline, with numbered highlights on your photo, large-text steps and read-aloud.

**Any appliance, any language (draft notes for the full README).** The hook: a microwave in a
language you can't read. Scan reads each button's text exactly as printed, in any script, with its
language, a short English meaning, and the icon if there's no text. Answers are in English and show
both names where they differ ("Press 加热 (Heat)"), with the numbered badge on the button itself;
read-aloud says the English and where to look ("the button marked with Chinese characters"). The
Quick check after a Scan is optional: Skip, and answers still work. In the demo, the Chinese labels
are **added digitally to a photo of a real microwave**: the panel is "Microwave (simulated Chinese
labels)", shown everywhere as a **Simulated foreign-language panel (labels added digitally)**.

**Work in progress.** Built for #BuildHybridAI 2026; the full README comes with the submission. Design: [ARCHITECTURE.md](ARCHITECTURE.md). Plan: [docs/PLAN-PANEL.md](docs/PLAN-PANEL.md). Evidence: [tools/vision-spike/RESULTS.md](tools/vision-spike/RESULTS.md).

**Privacy (draft notes for the full README).** The photo is sent to the cloud once, when you scan
an appliance. Questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled. You can turn this off. The setting is "Only answer on this device", under Answer settings on
the Ask screen. Voice input runs on the device only.
