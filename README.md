# Panel

**Point, ask, press.** Panel is an accessibility-first appliance assistant for low-vision users, older adults and anyone facing an unfamiliar appliance. You photograph an appliance's control panel once; a cloud model (Firebase AI Logic) maps its buttons. After that, you ask in plain words ("cook for 1 minute 30") and the on-device model answers privately and offline, with numbered highlights on your photo, large-text steps and read-aloud.

**Work in progress.** Built for #BuildHybridAI 2026; the full README comes with the submission. Design: [ARCHITECTURE.md](ARCHITECTURE.md). Plan: [docs/PLAN-PANEL.md](docs/PLAN-PANEL.md). Evidence: [tools/vision-spike/RESULTS.md](tools/vision-spike/RESULTS.md).

**Privacy (draft notes for the full README).** The photo is sent to the cloud once, when you teach
an appliance. Questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled. You can turn this off. The setting is "Only answer on this device", under Answer settings on
the Ask screen. Voice input runs on the device only.
