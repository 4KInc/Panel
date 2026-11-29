"""Android-only copy rows (Screen, Key, Text) → COPY.md "## Android only" table + strings.xml.
strings.xml = every COPY.md row whose Where is both|android (Shared parsed from COPY.md) + these."""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ROWS = [
    # Status (Home and Ask)
    ("Status", "status.checking", "Getting ready…"),
    ("Status", "status.downloadable", "Offline answers aren't set up on this phone yet, so answers come online."),
    ("Status", "status.downloading", "Setting up offline answers…"),
    ("Status", "status.unavailable", "This phone answers online."),
    # Home
    ("Home", "home.ready", "Ready to ask"),
    ("Home", "home.writing", "Still learning its how-tos; you can ask now"),
    ("Home", "home.failed", "How-tos not saved; answers are slower"),
    ("Home", "home.openLabel", "Open {name}"),
    ("Home", "home.import", "Import a saved appliance"),
    ("Home", "import.cantOpen", "That file couldn't be opened."),
    ("Home", "import.done", "Added {name}."),
    ("Home", "import.notOurs", "That file isn't a saved appliance. On the website, open an appliance and choose Export."),
    ("Home", "import.failed", "That file couldn't be added."),
    # Common
    ("Common", "common.back", "Back"),
    ("Common", "common.next", "Next"),
    ("Common", "common.save", "Save"),
    # Ask
    ("Ask", "ask.back", "Your appliances"),
    ("Ask", "ask.backLabel", "Back to your appliances"),
    ("Ask", "ask.settings", "Answer settings"),
    ("Ask", "ask.delete", "Delete"),
    ("Ask", "ask.more", "More options"),
    ("Ask", "ask.rename", "Rename"),
    ("Ask", "rename.label", "New name"),
    ("Ask", "rename.save", "Save name"),
    ("Ask", "rename.cancel", "Cancel"),
    ("Ask", "ask.export", "Save as a file"),
    ("Ask", "ask.buttons", "Show the buttons"),
    ("Ask", "ask.hideButtons", "Hide the buttons"),
    ("Ask", "buttons.title", "What each button does"),
    ("Ask", "buttons.tap", "Tap a button in the list to see just that one on the photo."),
    ("Ask", "buttons.none", "No buttons were saved for this appliance. Use Read the photo again."),
    ("Ask", "buttons.photo", "Your photo with each button numbered"),
    ("Ask", "ask.relearn", "Re-learn this appliance"),
    ("Ask", "ask.relearning", "Re-learning this appliance's words. You can keep asking."),
    ("Ask", "ask.relearned", "Done. This appliance's words were learned again."),
    ("Ask", "ask.relearnFailed", "Couldn't re-learn this appliance. Check you're online and try again."),
    ("Ask", "export.done", "Saved {name}."),
    ("Ask", "export.failed", "That file couldn't be saved."),
    ("Ask", "delete.title", "Delete {name}?"),
    ("Ask", "delete.body", "This removes its photo and saved answers from this phone. It can't be undone."),
    ("Ask", "delete.keep", "Keep it"),
    ("Ask", "ask.label", "What do you want to do?"),
    ("Ask", "ask.placeholder", "e.g. heat for 1:30"),
    ("Ask", "ask.button", "Ask"),
    ("Ask", "ask.photo", "Photo of the {name}"),
    ("Ask", "ask.photoSteps", "Photo of the {name} with the steps numbered"),
    ("Ask", "ask.working", "Working it out…"),
    ("Ask", "ask.waiting", "Getting ready…"),
    ("Ask", "ask.to", "To {goal}:"),
    ("Ask", "ask.youAsked", "You asked: “{goal}”"),
    ("Ask", "question.pick", "Pick one and I'll show you the steps."),
    ("Ask", "read.stop", "Stop reading"),
    ("Ask", "read.step", "Step {n}. {words}"),
    ("Ask", "where.more", "How this was answered"),
    ("Ask", "where.hide", "Hide how this was answered"),
    ("Ask", "problem.needsAi", "Can't answer right now"),
    ("Ask", "problem.warming", "Getting ready… about 30 s"),
    ("Ask", "problem.refused", "Can't answer online right now"),
    ("Ask", "problem.other", "Not this time"),
    ("Ask", "problem.needsAi.body", "Your phone needs to finish setting up offline answers, or be online, to answer. Your saved appliance is safe."),
    ("Ask", "problem.paused.body", "Answering online is paused right now. Your saved appliance is safe, and answers work offline once your phone is ready."),
    ("Ask", "problem.failed.body", "I couldn't work that out just now. Your saved appliance is safe. Please try again."),
    ("Ask", "problem.slow.body", "That took too long. Try again. Your saved appliance is safe."),
    ("Ask", "problem.refused.body", "Answering online isn't available right now. Your saved appliance is safe, and answers work offline once your phone is ready. Try again in a moment."),
    ("Ask", "problem.deviceOnly.body", "Your phone isn't ready yet, and your questions are set to stay on this phone. Try again in a moment, or turn that setting off to answer online. Your saved appliance is safe."),
    ("Ask", "problem.warming.body", "Your phone is still warming up, and your questions are set to stay on this phone. Try again when it says Works offline. Your saved appliance is safe."),
    # Guided steps
    ("Steps", "guided.to", "To {goal}"),
    ("Steps", "guided.stepOf", "Step {i} of {n}"),
    ("Steps", "guided.read", "Read aloud"),
    ("Steps", "guided.on", "On"),
    ("Steps", "guided.off", "Off"),
    ("Steps", "guided.showAll", "Show all steps"),
    ("Steps", "guided.photo", "Photo of your appliance, {what} highlighted"),
    ("Steps", "guided.nextStep", "Next step"),
    ("Steps", "guided.prevStep", "Previous step"),
    ("Steps", "guided.replay", "Show it on the photo again"),
    ("Steps", "guided.done", "Done"),
    ("Steps", "guided.count", "Count:"),
    ("Steps", "guided.pressOf", "Press {k} of {n}"),
    ("Steps", "guided.counted", "Counted"),
    ("Steps", "guided.notYet", "Not yet"),
    ("Steps", "guided.watch", "Watch for the {light} light."),
    ("Steps", "guided.hold", "Hold to try ({s} s)"),
    ("Steps", "guided.heldFor", "Held for {s} seconds"),
    ("Steps", "guided.notHeld", "Not held"),
    ("Steps", "guided.practise", "Practise the hold"),
    ("Steps", "guided.held", "Held for {s} s"),
    # Add an appliance
    ("Add", "teach.scanning", "Reading your appliance…"),
    ("Add", "teach.retry", "Trying once more…"),
    ("Add", "teach.lookAgain", "Looking again for buttons we missed…"),
    ("Add", "teach.time", "This takes about 10–30 seconds. Only this photo is sent; nothing else."),
    ("Add", "teach.photo", "Your photo"),
    ("Add", "teach.reading", "Reading your buttons online · this happens once"),
    ("Add", "teach.paused", "Adding new appliances is paused right now"),
    ("Add", "teach.paused.body", "Your saved ones still work. Please try again later."),
    ("Add", "teach.keptPhoto", "Your photo is kept, so you can try again later."),
    ("Add", "teach.offline.title", "You seem to be offline"),
    ("Add", "teach.offline.body", "Adding an appliance needs the internet. Your photo is kept, so you can try again when you're back online. Your saved ones still work."),
    ("Add", "teach.another.title", "Let's try another photo"),
    ("Add", "teach.slow.body", "That took too long. A clearer photo usually helps."),
    ("Add", "teach.other", "Something went wrong while adding this appliance"),
    ("Add", "teach.other.body", "Your photo is kept, so you can try again. Your saved ones still work."),
    ("Add", "tip.straight", "Stand straight in front of the buttons."),
    ("Add", "tip.fill", "Fill the photo with the buttons."),
    ("Add", "tip.light", "Turn on a light and avoid glare."),
    ("Add", "tip.still", "Hold the phone still."),
    ("Add", "tip.bullet", "• {tip}"),
    ("Add", "teach.tryAgain", "Try this photo again"),
    ("Add", "teach.another", "Take another photo"),
    ("Add", "teach.offlineReady", "From now on, answers work offline."),
    ("Add", "teach.means", "{printed} means {meaning}"),
    ("Add", "teach.photoNumbered", "Your photo with {n} buttons numbered"),
    ("Add", "teach.checkButtons", "Check the buttons"),
    ("Add", "teach.addMissed", "Add a missed button"),
    ("Add", "add.tap", "Tap the spot of the missed button"),
    ("Add", "add.name", "What is this button called?"),
    ("Add", "add.label", "Name printed on it"),
    ("Add", "add.button", "Add this button"),
    ("Add", "add.photo", "Your photo. Tap where the missed button is."),
    ("Add", "q.of", "Question {i} of {n}"),
    ("Add", "q.photo", "Your photo with {name} outlined"),
    ("Add", "q.nothing", "Nothing / not sure"),
    ("Add", "q.s10", "10 seconds"),
    ("Add", "q.s30", "30 seconds"),
    ("Add", "q.m1", "1 minute"),
    ("Add", "q.m10", "10 minutes"),
    ("Add", "q.dunno", "I don't know"),
    ("Add", "q.commas", "Separate them with commas"),
    ("Add", "q.yes", "Yes, that's right"),
    ("Add", "q.no", "No, it's something else"),
    ("Add", "q.notButton", "It's not a button"),
    ("Add", "q.called", "What is it called?"),
    ("Add", "q.skipRest", "Skip the rest and keep my guesses"),
    ("Add", "name.title", "What should we call it?"),
    ("Add", "name.label", "Name"),
    ("Add", "name.note", "Note shown under the name (optional)"),
    ("Add", "name.tasks", "Things you usually do with it (optional, separate with commas)"),
    ("Add", "name.save", "Save this appliance"),
    ("Add", "camera.title", "Take a photo of the buttons"),
    ("Add", "camera.why", "We need the camera to take the photo. It stays on this phone, except the one copy sent to read the buttons."),
    ("Add", "camera.allow", "Allow the camera"),
    ("Add", "camera.view", "Camera view"),
    ("Add", "camera.tip", "Fill the frame with the buttons, straight on."),
    ("Add", "camera.taking", "Taking the photo…"),
    ("Add", "camera.take", "Take photo"),
    ("Add", "camera.choose", "Choose photo"),
    ("Language", "lang.label", "Answer language"),
    ("Language", "lang.more", "More languages"),
    ("Language", "lang.pick", "Answer in"),
    ("Language", "read.noVoice", "There's no offline {language} voice on this phone."),
    ("Language", "read.english", "Read in English"),
    ("Language", "translate.get", "Show button meanings in {language} (one download)"),
    ("Language", "translate.getting", "Downloading…"),
    ("Language", "translate.failed", "Couldn't download. Showing English meanings."),
]

def parse_rows(md: str, section: str):
    out, on = [], False
    for line in md.splitlines():
        if line.startswith("## "):
            on = line.strip() == f"## {section}"
            continue
        if on and line.startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) == 4 and cells[1] not in ("Key",) and not set(cells[1]) <= set("-"):
                out.append(tuple(cells))
    return out

def esc(t: str) -> str:
    t = t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return t.replace("\\", "\\\\").replace("'", "\\'").replace('"', '\\"')

def table(rows):
    w = [max(len(r[i]) for r in rows + [("Screen", "Key", "Where", "Text")]) for i in range(4)]
    line = lambda c: "| " + " | ".join(x.ljust(w[i]) for i, x in enumerate(c)) + " |"
    return "\n".join([line(("Screen", "Key", "Where", "Text")), "| " + " | ".join("-" * x for x in w) + " |"] + [line(r) for r in rows])

copy = ROOT / "docs/COPY.md"
md = copy.read_text()
android = [(s, k, "android", t) for s, k, t in ROWS]
keys = [k for _, k, _ in ROWS]
assert len(keys) == len(set(keys)), "duplicate android key"
# Every "both" row, wherever it sits (the Shared table, and both-rows kept with their screen in
# the Web table), as copy.test.ts reads them.
shared = [r for r in parse_rows(md, "Shared") + parse_rows(md, "Web only") if r[2] in ("both", "android")]
clash = set(keys) & {r[1] for r in shared}
assert not clash, clash
# Replace the Android only table.
start = md.index("## Android only")
nxt = md.find("\n## ", start + 5)
body = md[start: nxt if nxt != -1 else len(md)]
new = "## Android only\n\n" + table(android) + "\n"
md = md[:start] + new + (md[nxt:] if nxt != -1 else "")
copy.write_text(md)
xml = ['<?xml version="1.0" encoding="utf-8"?>', "<!-- Generated from docs/COPY.md (key . → _). Edit COPY.md, then run python3 -I apps/android/tools/copy_strings.py. -->", "<resources>"]
for _, k, _, t in shared + android:
    xml.append(f'    <string name="{k.replace(".", "_")}">{esc(t)}</string>')
xml.append("</resources>")
out = ROOT / "apps/android/app/src/main/res/values/strings.xml"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(xml) + "\n")
print(len(shared), "shared +", len(android), "android strings")
