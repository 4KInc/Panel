"""Build and screenshot the Panel mockups.

1. design/tokens.json → local/tokens.css (CSS variables, light + dark) and an AA contrast report.
   (Mockup-only output; the real web/Android generators come with the implementation.)
2. Local assets (git-ignored, they come from photos): the logo-blurred photos and their saved maps,
   from the judge bundle (apps/android/app/src/judge/assets/) and the local Pixel backup (dryer).
3. Headless Chrome screenshots of every mockup → shots/ (git-ignored: they show the photos).

Usage (from the repo root): python3 -I design/mockups/shoot.py
"""
import base64
import io
import json
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "design" / "mockups"
LOCAL = HERE / "local"
SHOTS = HERE / "shots"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
BUNDLE = ROOT / "apps/android/app/src/judge/assets/panels"
BACKUP = sorted((ROOT / ".local-backup").glob("pixel-*"))[-1]


# ---------- tokens ----------
def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))


def lum(h):
    def ch(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (ch(c) for c in hex_rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def kebab(s):
    return re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), s)


def tokens_css(t):
    out = []
    for mode, sel in (("light", ":root"), ("dark", ':root[data-theme="dark"]')):
        v = [f"  --c-{kebab(k)}: {x['value']};" for k, x in t["color"][mode].items()]
        if mode == "light":
            for k, s in t["type"]["scale"].items():
                v.append(f"  --t-{kebab(k)}: {s['weight']} {s['size']}px/{s['lineHeight']}px var(--font);")
            v += [f"  --s-{k}: {x}px;" for k, x in t["space"].items()]
            v += [f"  --r-{k}: {x}px;" for k, x in t["radius"].items() if k != "note"]
            v += [f"  --e-{k}: {x};" for k, x in t["elevation"].items() if k != "note"]
            m = t["motion"]
            v += [f"  --m-{kebab(k)}: {m[k]}ms;" for k in ("quick", "standard", "glide", "revealStagger", "revealEach", "pulse")]
            v += [f"  --ease-{k}: {x};" for k, x in m["easing"].items()]
            v += [f"  --target-min: {t['size']['targetMin']}px;", f"  --target-main: {t['size']['targetMain']}px;"]
            f = t["type"]["family"]
            v.append(f"  --font: \"{f['ui']}\", \"{f['cjkFallback']}\", system-ui, sans-serif;")
            v.append("  color-scheme: light;")
        else:
            v.append("  color-scheme: dark;")
        out.append(sel + " {\n" + "\n".join(v) + "\n}")
    return "\n".join(out) + "\n"


CHECKS = [
    ("ink", "bg", 4.5), ("ink", "surface", 4.5), ("ink", "surfaceSunken", 4.5),
    ("inkMuted", "bg", 4.5), ("inkMuted", "surface", 4.5), ("inkMuted", "surfaceSunken", 4.5),
    ("onPrimary", "primary", 4.5), ("onPress", "press", 4.5),
    ("line", "surface", 3.0), ("focus", "surface", 3.0), ("focus", "bg", 3.0),
    ("press", "pressHalo", 3.0),
]


def contrast_report(t):
    rows, ok = [], True
    for mode in ("light", "dark"):
        c = {k: x["value"] for k, x in t["color"][mode].items() if x["value"].startswith("#")}
        for fg, bg, need in CHECKS:
            r = contrast(c[fg], c[bg])
            ok &= r >= need
            rows.append(f"{mode:5} {fg:10} on {bg:13} {r:5.2f}:1 (needs {need}) {'ok' if r >= need else 'FAIL'}")
    return ok, rows


# ---------- assets ----------
def panel_from_export(path, crop=None):
    d = json.loads(path.read_text())
    img = Image.open(io.BytesIO(base64.b64decode(d["photo"]["base64"])))
    return d, img


def save_panel(key, d, img, extra=None):
    (LOCAL / "img").mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(LOCAL / "img" / f"{key}.jpg", quality=86)
    m = d["map"]
    return {
        "key": key,
        "name": d["name"],
        "note": d.get("note"),
        "photo": f"local/img/{key}.jpg",
        "aspect": img.width / img.height,
        "controls": [
            {k: c.get(k) for k in ("id", "label", "printedText", "language", "meaning", "kind", "group", "options")}
            | {"box": c["box"]}
            for c in m["controls"]
        ],
        "recipes": [r["goal"] for r in m.get("recipes", [])],
        **(extra or {}),
    }


def build_assets():
    LOCAL.mkdir(exist_ok=True)
    panels = {}
    for key, f in (("sim", "1-microwave-simulated"), ("mw", "2-microwave"), ("fridge", "3-fridge"), ("dish", "4-dishwasher")):
        d, img = panel_from_export(BUNDLE / f"{f}.panel.json")
        panels[key] = save_panel(key, d, img)
    db = sqlite3.connect(BACKUP / "panels.db")
    pid, mj = db.execute("select id, mapJson from panels where name='Dryer'").fetchone()
    img = Image.open(BACKUP / "photos" / f"{pid}.jpg").convert("RGB")
    W, H = img.size
    top = img.crop((0, 0, W, int(0.09 * H)))  # packaging along the top edge
    img.paste(top.resize((max(1, W // 40), max(1, top.height // 40))).resize(top.size).filter(ImageFilter.GaussianBlur(16)), (0, 0))
    for (x0, y0, x1, y1) in ((0.30, 0.16, 0.42, 0.24), (0.0, 0.30, 0.13, 0.38)):  # feature names
        box = (int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H))
        img.paste(img.crop(box).filter(ImageFilter.GaussianBlur(14)), box[:2])
    panels["dryer"] = save_panel("dryer", {"name": "Dryer", "map": json.loads(mj)}, img)
    (LOCAL / "data.js").write_text("window.PANELS = " + json.dumps(panels, ensure_ascii=False) + ";\n")


# ---------- shots ----------
PAGES = [
    ("home", "home.html", {}),
    ("home-empty", "home.html", {"empty": "1"}),
    ("scan-1-frame", "scan.html", {"frame": "1"}),
    ("scan-2-reveal", "scan.html", {"frame": "2"}),
    ("scan-3-found", "scan.html", {"frame": "3"}),
    ("ask", "ask.html", {}),
    ("guided-1", "guided.html", {"step": "1"}),
    ("guided-2", "guided.html", {"step": "2"}),
    ("calm-cant", "calm.html", {"state": "cant"}),
    ("calm-cycle", "calm.html", {"state": "cycle"}),
    ("calm-ready", "calm.html", {"state": "ready"}),
    ("calm-offline", "calm.html", {"state": "offline"}),
    ("calm-cloud", "calm.html", {"state": "cloud"}),
]
DEVICES = {"phone": (412, 892), "laptop": (1280, 800)}


def shoot():
    SHOTS.mkdir(exist_ok=True)
    made = []
    for name, page, q in PAGES:
        if ONLY and name not in ONLY:
            continue
        for dev, (w, h) in DEVICES.items():
            for theme in ("light", "dark"):
                qs = "&".join(f"{k}={v}" for k, v in {**q, "device": dev, "theme": theme, "shot": "1"}.items())
                out = SHOTS / f"{name}-{dev}-{theme}.png"
                subprocess.run(
                    [CHROME, "--headless=new", "--hide-scrollbars", "--disable-gpu", f"--window-size={w},{h}",
                     "--force-device-scale-factor=2", "--virtual-time-budget=6000", "--allow-file-access-from-files",
                     f"--screenshot={out}", f"file://{HERE / page}?{qs}"],
                    check=True, capture_output=True, timeout=90,
                )
                made.append(out)
    return made


ONLY = [a for a in sys.argv[1:] if not a.startswith("--")]

if __name__ == "__main__":
    t = json.loads((ROOT / "design/tokens.json").read_text())
    LOCAL.mkdir(exist_ok=True)
    (LOCAL / "tokens.css").write_text(tokens_css(t))
    ok, rows = contrast_report(t)
    print("\n".join(rows))
    print("contrast:", "all pass" if ok else "FAILURES")
    build_assets()
    if "--no-shots" not in sys.argv:
        made = shoot()
        print(len(made), "shots in", SHOTS)
