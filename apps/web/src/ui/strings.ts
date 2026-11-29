/**
 * Every user-facing string on the web, keyed as in docs/COPY.md (the single source; a test checks
 * they match). Placeholders are `{name}`, filled with `t()`. `rich()` turns `code` and **bold**
 * into elements where a string needs them.
 */
import { say, template, type Lang } from "@panel/core";

export const STRINGS = {
  // App
  "app.name": "Panel",
  "app.tagline": "Snap it once. Ask anytime, even offline.",
  "size.label": "Text size",
  "size.standard": "Large",
  "size.large": "Larger",
  "size.largest": "Largest",

  // Status
  "status.checking": "Checking your browser…",
  "status.warming": "Warming up… (first time only)",
  "status.ready": "Works offline",
  "status.downloadable": "Offline answers aren't set up yet",
  "status.downloading": "Setting up offline answers…",
  "status.downloadingPct": "Setting up offline answers… {pct}%",
  "status.error": "Offline answers couldn't be set up",
  "status.unsupported": "This browser answers online",
  "status.get": "Set up offline answers",
  "status.retry": "Try again",
  "status.progress": "Setup progress",

  // Offline-answers note and its help
  "note.label": "About offline answers",
  "note.unsupported":
    "This browser can't answer offline, so your answers come online. Everything else works the same.",
  "note.downloadable":
    "Offline answers aren't set up in this browser yet, so your answers come online for now. Everything else works the same.",
  "note.how": "How to turn on offline answers →",
  "note.ok": "Got it",
  "help.title": "Turn on offline answers",
  "help.1":
    "Use **Chrome on a computer** (Windows, Mac, Linux or a Chromebook Plus), up to date. Phones and other browsers answer online.",
  "help.2":
    "Your computer needs about 22 GB of free space and a graphics card with more than 4 GB of memory, or 16 GB of memory and 4 processor cores.",
  "help.3":
    "Recent Chrome needs no settings. If it still says it can't, open `chrome://flags`, set `#optimization-guide-on-device-model` to “Enabled BypassPerfRequirement” and `#prompt-api-for-gemini-nano` to “Enabled”, then relaunch Chrome.",
  "help.4": "Open `chrome://on-device-internals` to check that it's there and ready.",
  "help.5":
    "Back here, press **Set up offline answers** at the top. It downloads once; when it's done you'll see “Works offline”, and answers work without the internet.",
  "help.typed":
    "Type the chrome:// addresses into the address bar; web pages can't open them for you.",

  // Home
  "home.title": "Your appliances",
  "home.add": "Add an appliance",
  "home.last": "Last time: “{goal}”",
  "home.again": "Ask again",
  "home.againLabel": "Ask again: {goal}",
  "home.buttons": "{n} buttons",
  "home.language": "{language} → English",
  "card.sample": "Sample",
  "card.writing": "Getting your answers ready…",
  "card.failed": "Saved. Some answers will be slower for a little while.",
  "empty.lead": "Point your camera at any appliance's buttons. We'll show you what to press.",
  "empty.sample": "Try a sample",
  "empty.adding": "Adding samples…",
  "empty.failed": "The samples couldn't load. Add your own appliance instead.",
  "empty.samplesNote":
    "Real appliances: a microwave, fridge, dishwasher and dryer, and a Dutch dryer, washer, dishwasher, oven, air fryer and thermostat, plus a microwave with Chinese labels added digitally. Delete them any time.",

  // How it works (the only place that says how it works)
  "how.open": "How it works",
  "how.title": "How it works",
  "how.snap.lead": "Snap once.",
  "how.snap": "Google's Gemini reads your appliance's buttons, in any language.",
  "how.ask.lead": "Ask anytime.",
  "how.ask":
    "Answers come from Gemini Nano, right on your device: instant, private, and they work offline.",
  "how.never.lead": "Never guesses.",
  "how.never": "If it isn't sure, it asks you.",
  "how.close": "Close",

  // Add an appliance
  "teach.photo.title": "Take a photo of the buttons",
  "teach.photo.tip": "Fill the frame with the buttons, straight on.",
  "teach.back": "Back to your appliances",
  "teach.pick": "Take or choose a photo",
  "teach.drop": "On a computer you can also drop a photo here.",
  "teach.reading": "Reading your appliance",
  "teach.once": "Reading your buttons · just this once",
  "teach.cancel": "Cancel",
  "teach.yourPhoto": "Your photo",
  "teach.progress.finding": "Reading your appliance's buttons…",
  "teach.progress.retrying": "This is taking longer than usual. Trying once more…",
  "teach.progress.checking": "Looking again for anything we missed…",
  "teach.tips": "Tips for a clearer photo:",
  "teach.tip.straight": "Stand straight in front of the buttons.",
  "teach.tip.fill": "Fill the photo with the buttons.",
  "teach.tip.light": "Turn on a light and avoid glare.",
  "teach.tip.still": "Hold the camera still.",
  "teach.retry": "Try again",
  "teach.clearer": "Use a clearer photo",
  "teach.quality.title": "Let's try that photo again",
  "teach.quality.blurry":
    "Hmm, the labels are hard to read. Try again a little closer, straight on.",
  "teach.quality.dark":
    "Hmm, it's too dark to read the labels. Turn on a light and try again, straight on.",
  "teach.quality.glare":
    "Hmm, a bright glare covers some of the buttons. Try again from a little to the side, so the light doesn't shine back.",
  "teach.quality.retake": "Take a new photo",
  "teach.quality.anyway": "Use this photo anyway",
  "teach.quality.cutOff":
    "Some buttons may be cut off at the edge of the photo. Try again a little further back, so all the buttons fit.",
  "teach.offline": "Can't add new appliances right now. Your saved ones still work.",
  "teach.paused.body": "Please try again later.",
  "teach.appcheck.title": "We couldn't connect safely just now",
  "teach.appcheck.body":
    "Adding an appliance needs a safe connection. Your saved ones still work. Your photo is kept, so you can try again.",
  "teach.noInternet.title": "You seem to be offline",
  "teach.noInternet.body":
    "Adding an appliance needs the internet. Your photo is kept, so you can try again when you're back online. Your saved ones still work.",
  "teach.another": "Let's try another photo",
  "teach.slow": "That took too long. A clearer photo usually helps.",
  "teach.blurry": "Hmm, the labels are hard to read. Try again a little closer, straight on.",
  "teach.wrong.title": "Something went wrong while reading this appliance",
  "teach.wrong.body": "Your photo is kept, so you can try again. Your saved ones still work.",
  "teach.found": "Got it: {n} buttons and dials.",
  "teach.found.one": "Got it: 1 button.",
  "check.title": "Look right? Tap anything we missed.",
  "check.ok": "Looks good",
  "check.offline": "From now on, answers work offline.",
  "check.each": "Check each button",
  "check.add": "Add a missed button",
  "check.split": "This is 2 buttons",
  "check.notButton": "Not a button",
  "check.numberedAlt": "Your photo with each button numbered",
  "check.spoken": "{n}, {name}.",
  "teach.missing.q": "I couldn't find {label} this time. Is it still there?",
  "teach.missing.yes": "Yes, show me where",
  "teach.missing.gone": "No, it's gone",
  "teach.missing.later": "Ask me next time",
  "teach.missing.position": "{i} of {n} from your last check",
  "check.tags": "What the buttons say",
  "check.means": "means",
  "split.q": "Which box is really 2 buttons?",
  "notButton.q": "Which one is not a button?",
  "notButton.example": "For example a light that only shows a status, like Clean.",
  "teach.backShort": "Back",
  "teach.position": "Question {i} of {n}",
  "add.q.name": "What is this button called?",
  "add.q.spot": "Tap the spot of the missed button",
  "add.name": "Its name, as printed or what it does",
  "add.save": "Add this button",
  "add.keyboard":
    "On a keyboard: focus the photo, move the marker with the arrow keys and press Enter.",
  "add.photo": "Photo. Tap the button's spot, or use the arrow keys to move the marker.",
  "splitNames.q": "What are the 2 buttons in “{label}” called?",
  "splitNames.first": "First button (left or top)",
  "splitNames.second": "Second button (right or bottom)",
  "splitNames.save": "Save the 2 buttons",
  "teach.guess": "My guess. Pressing it: {fn}.",
  "teach.guess.hold": "Holding it: {fn}.",
  "q.seconds": "{n} seconds",
  "q.min": "{n} min",
  "q.minute": "1 minute",
  "q.minutes": "{n} minutes",
  "q.steps": "What does {label} step through?",
  "q.adds": "Each press of {label} adds how much?",
  "q.hold": "What does holding {label} do?",
  "q.one": "Is “{label}” one button?",
  "q.does": "What does the {label} button do?",
  "q.guess": "My guess: {value}.",
  "q.addsExample": "For example: 30 seconds, or 1 minute.",
  "q.holdPrinted": "Printed: hold {s} seconds. Pressing it: {fn}.",
  "q.holdMaybe": "Pressing it: {fn}. Some buttons do a second job when held.",
  "q.doesExample": "For example: Heat, Cool, Off.",
  "q.outlined": "Your photo with {label} outlined",
  "q.printed": "Printed on the appliance",
  "q.else": "Something else",
  "q.holdDoes": "What holding it does",
  "q.holdExample": "For example: fast cool, lock",
  "q.save": "Save",
  "q.none": "Nothing / not sure",
  "q.addsLabel": "Time added by one press",
  "q.stepsLabel": "List what it steps through, in order, with commas between",
  "q.nameLabel": "Its name",
  "q.doesLabel": "What pressing it does",
  "q.yes": "Yes",
  "q.rename": "Rename",
  "q.notButton": "Not a button",
  "q.skipRest": "Skip the rest and keep my guesses",
  "name.q": "What should we call this appliance?",
  "name.example": "For example, Kitchen microwave.",
  "name.label": "Name (for example, Kitchen microwave)",
  "name.note": "Note shown under the name (optional)",
  "name.tasks": "What do you usually do with it? (optional, up to 3)",
  "name.task": "Usual task {n}",
  "name.taskExample": "For example, reheat a cup of coffee",
  "name.save": "Save this appliance",

  // Ask
  "ask.back": "Your appliances",
  "ask.settings": "Answer settings",
  "ask.more": "More options",
  "settings.local": "Keep my questions on this device",
  "settings.local.note": "If your device is busy, you'll be asked to try again instead.",
  "settings.oneKey": "One key per step",
  "settings.oneKey.on": "On: a number like 1:30 is three steps, one key each.",
  "settings.oneKey.off": "Off: a number is one step, “Type 1 3 0”, lighting each key in turn.",
  "ask.photoAlt": "Photo of your {name}",
  "ask.question": "What do you want to do?",
  "ask.placeholder": "e.g. heat for 1:30",
  "ask.ask": "Ask",
  "ask.listening": "Listening…",
  "ask.speak": "Speak",
  "ask.stopListening": "Stop listening and ask",
  "ask.stopped": "Stopped",
  "ask.voiceGet": "Download voice input",
  "ask.voiceGetting": "Downloading voice input…",
  "ask.voiceFailed": "Voice input couldn't download. You can still type, or try again.",
  "ask.waiting": "Getting ready…",
  "ask.working": "Working it out…",
  "problem.needsAi.title": "Can't answer right now",
  "problem.warming.title": "Getting ready… about 30 s",
  "problem.other.title": "Not this time",
  "problem.needsAi":
    "To answer, this needs the internet or offline answers set up. Your saved appliance is safe.",
  "problem.paused":
    "Answering online is paused right now. Your saved appliance is safe. Set up offline answers to keep asking.",
  "problem.failed":
    "I couldn't work that out just now. Your saved appliance is safe. Please try again.",
  "problem.slow": "That took too long. Try again. Your saved appliance is safe.",
  "problem.deviceOnly":
    "Your device isn't ready, and your questions are set to stay on this device. Try again in a moment, or turn that setting off to answer online.",
  "problem.deviceLoading":
    "Your device is still warming up, and your questions are set to stay on this device. Ask again when you see “Works offline”.",
  "result.steps": "{n} steps for “{goal}”",
  "result.steps.one": "1 step for “{goal}”",
  "result.asked": "You asked: “{goal}”",
  "question.pick": "Pick one and I'll show you the steps.",
  "result.photoAlt": "Photo with the {n} step buttons outlined and numbered",
  "result.stepSpoken": "Step {n}. {words}.",
  "result.choices": "{q} Choices: {list}.",
  "result.showAll": "Show all steps",
  "result.fallback": "Suggested steps — check the display.",
  "cant.verb": "This {appliance} can't {goal}.",
  "cant.do": "This {appliance} can't do “{goal}”.",
  "cant.try": "Try:",
  "cant.lacks": "This {appliance} doesn't {verb}.",
  "cant.spin": "{spin} removes water, but it doesn't dry.",
  "cant.appliance": "appliance",
  unclear: "I couldn't work that out. Try saying it another way, or tap a suggestion.",
  "missing.line":
    "I couldn't find a {fn} button on this {appliance}. If you can see it, tap it on the photo.",
  "spot.photo": "Photo. Tap where the button is, or use the arrow keys to move the marker.",
  "spot.check": "Check this spot",
  "spot.privacy": "Only this small part of the photo is sent, once.",
  "spot.looking": "Taking a closer look…",
  "spot.none": "We couldn't see a button there. Try tapping right on it.",
  "spot.offline": "Can't take a closer look right now. Please try again later.",
  "debug.reset": "Reset demo state",
  "debug.reset.done": "Demo state reset. Your appliances are kept.",
  "where.device": "Instant · offline-ready",
  "where.device.detail": "Answered on your device in {s} s. Nothing was sent anywhere.",
  "where.online": "Answered online",
  "where.online.detail":
    "Your device wasn't ready, so this one was answered online. Only your question was sent, never your photo.",
  "actions.buttons": "Show the buttons",
  "actions.hideButtons": "Hide the buttons",
  "buttons.title": "What each button does",
  "buttons.tap": "Tap a button in the list to see just that one on the photo.",
  "buttons.none": "No buttons were saved for this appliance. Use Read the photo again.",
  "actions.rename": "Rename",
  "actions.newName": "New name",
  "actions.saveName": "Save name",
  "actions.cancel": "Cancel",
  "actions.again": "Read the photo again",
  "actions.export": "Save as a file",
  "actions.relearn": "Re-learn this appliance",
  "actions.relearning": "Re-learning this appliance's words. You can keep asking.",
  "actions.relearned": "Done. This appliance's words were learned again.",
  "actions.relearnFailed": "Couldn't re-learn this appliance. Check you're online and try again.",
  "actions.delete": "Delete",
  "actions.deleteQ": "Delete {name}?",
  "actions.deleteNote":
    "This removes its photo, buttons and answers from this device. You can't undo this.",
  "actions.deleteYes": "Delete {name}",
  "actions.keep": "Keep it",

  // Guided steps
  "guided.label": "Steps, one at a time",
  "guided.goal": "To {goal}",
  "guided.count": "Step {i} of {n}",
  "guided.read": "Read aloud",
  "guided.photoAlt": "Photo of your appliance, {name} highlighted",
  "guided.nav": "Steps",
  "guided.back": "Back",
  "guided.next": "Next",
  "guided.done": "Done",
  "guided.countLabel": "Count:",
  "guided.pips": "Count your presses: {count} of {times}",
  "guided.press": "Press {n}",
  "guided.hold": "Hold to try ({s} s)",
  "guided.held": "Held for {s} s",
  "guided.heldSpoken": "Held for {s} seconds.",
  "guided.watch": "Watch for the **{light}** light.",

  // Answer language (the chooser stays in English; the answers switch)
  "lang.label": "Answer language",
  "lang.more": "More languages",
  "lang.pick": "Answer in",
  "read.noVoice": "There's no offline {language} voice on this device.",
  "read.english": "Read in English",
  "translate.get": "Show button meanings in {language} (one download)",
  "translate.getting": "Downloading…",
  "translate.failed": "Couldn't download. Showing English meanings.",
  "translate.readying": "Getting {language} ready…",
  "translate.unavailable":
    "This device can't translate into {language}. Suggestions are in English.",
} as const;

export type StringKey = keyof typeof STRINGS;

/**
 * An answer-screen string in the answer language: English from this file, other languages from
 * the answer templates (shared/panel-locales/answers.json, same keys).
 */
export function tl(
  lang: Lang,
  key: StringKey,
  params: Record<string, string | number> = {},
): string {
  // A string with no template in the language (screen chrome) stays English, as on Android.
  return lang === "en" || (template(lang, key) === undefined && template("en", key) === undefined)
    ? t(key, params)
    : say(lang, key, params);
}

/** The string for `key`, with `{name}` placeholders filled. */
export function t(key: StringKey, params: Record<string, string | number> = {}): string {
  return STRINGS[key].replace(/\{(\w+)\}/g, (m, k: string) =>
    k in params ? String(params[k]) : m,
  );
}
