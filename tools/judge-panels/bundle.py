"""Bundle the demo panels into the judge APK (app/src/judge/assets/panels/, git-ignored: the files
embed photos). Reads a local backup of the Pixel's panels (database + photos, .local-backup/) and
writes Panel export files. Brand badges and branded magnets are blurred out of the photos; the
blurred areas are away from every button, so the saved button boxes still line up.

Real EU panels (Dutch labels) and the owner's own dishwasher come from Panel export files of the web
Scan (git-ignored), in <exports dir> (eu/ and us/); they are blurred the same way and renamed.

Web "Try a sample panel": --web copies the same blurred files to apps/web/public/samples/ (also
git-ignored; deployed to Hosting) with an index.json in the order Home shows them.

Per-control semantics (aliases, target, roles) are written once per sample by the app's own
text-only call and kept as <exports dir>/semantics/<file>.map.json (the whole map, with them); when
that file exists, its map is bundled instead of the source's.

Usage: python3 -I tools/judge-panels/bundle.py <backup dir> <out dir> [<exports dir>]
       python3 -I tools/judge-panels/bundle.py --chips <chip text json> <judge panels dir>
       python3 -I tools/judge-panels/bundle.py --web <judge panels dir> <web samples dir>"""
import base64
import io
import json
import sqlite3
import sys
from pathlib import Path

from PIL import Image, ImageFilter

# name in the backup → (file name, note); the order is the order on Home.
PANELS = {
    "Microwave (simulated Chinese labels)": (
        "1-microwave-simulated",
        "Simulated foreign-language panel (labels added digitally)",
    ),
    "Microwave": ("2-microwave", None),
}
# The name shown in the app, where it differs from the backup's.
SHOWN = {"Microwave (simulated Chinese labels)": "Microwave (Chinese labels)"}
# Panels from export files (path in <exports dir>) → (bundle file name, name shown, note).
EU = {
    "eu/dryer-eu.panel.json": ("0-dryer-dutch", "Dryer (Dutch)", None),
    "eu/dishwasher-eu.panel.json": ("5-dishwasher-dutch", "Dishwasher (Dutch)", None),
    "eu/washer-eu.panel.json": ("6-washer-dutch", "Washer (Dutch)", None),
    "eu/oven-eu.panel.json": ("7-oven-dutch", "Oven (Dutch)", None),
    "eu/air-fryer-eu-2nd-look-keep-warm.panel.json": ("8-air-fryer-dutch", "Air fryer (Dutch)", None),
    "eu/thermostat-eu.panel.json": ("9-thermostat-dutch", "Thermostat (Dutch)", None),
    # The owner's own dishwasher (a sideways photo, turned upright by the Scan).
    "us/dishwasher-home.panel.json": ("4-dishwasher", "Dishwasher", None),
    # The owner's own fridge, saved as a file on the Pixel. It keeps the old sample's file name, so a
    # phone that already had that sample doesn't import this one again.
    "us/refrigerator.panel.json": ("3-fridge", "Refrigerator", None),
    # A US dryer with a cycle knob (web Scan, 2026-11-25): "dry my clothes" asks which cycle.
    "us/dryer-us.panel.json": ("10-dryer", "Dryer", None),
    # Real Japanese remotes (web Scan, 2026-11-30): a bath water heater and an air conditioner.
    "jp/bath-remote-japanese.panel.json": ("11-bath-remote-japanese", "Bath remote (Japanese)", None),
    "jp/air-conditioner-remote-japanese.panel.json": ("12-ac-remote-japanese", "Air conditioner remote (Japanese)", None),
    "jp/rice-cooker-japanese.panel.json": ("13-rice-cooker-japanese", "Rice cooker (Japanese)", None),
    "jp/stove-grill-japanese.panel.json": ("14-stove-grill-japanese", "Stove grill (Japanese)", None),
}
# Areas to blur, as fractions of the photo (x0, y0, x1, y1). Checked by eye on each photo.
BLUR = {
    # Branded detergent packs on top of the dryer, along the photo's top edge. Away from buttons.
    "us/dryer-us.panel.json": [(0.27, 0.0, 0.75, 0.05)],
    "Fridge": [(0.78, 0.06, 0.93, 0.12), (0.0, 0.0, 0.16, 0.06), (0.78, 0.13, 0.91, 0.25), (0.75, 0.25, 0.87, 0.34)],
    # Badge in the middle of the control strip; rating sticker inside the tub. Away from buttons.
    "us/dishwasher-home.panel.json": [(0.41, 0.50, 0.49, 0.60), (0.17, 0.30, 0.235, 0.42)],
    # Badge and series name; badge, door stickers and rating label, series name. Away from buttons.
    "eu/dryer-eu.panel.json": [(0.02, 0.38, 0.14, 0.47), (0.17, 0.39, 0.27, 0.46)],
    # Maker's name and sensor name; series name, feature names and model badge. Away from the dial
    # labels and the display.
    "eu/washer-eu.panel.json": [(0.02, 0.39, 0.17, 0.53), (0.57, 0.31, 0.885, 0.355), (0.575, 0.33, 0.665, 0.372)],
    # No maker's name or badge in these photos (checked by eye).
    "eu/oven-eu.panel.json": [],
    # The maker's badge was greyed out in the crop before the Scan (checked by eye).
    "jp/bath-remote-japanese.panel.json": [],
    # A feature trademark on the display (also taken out of the saved display text). Away from buttons.
    "jp/air-conditioner-remote-japanese.panel.json": [(0.59, 0.262, 0.78, 0.294)],
    # Cropped below the maker's name and series name before the Scan; no badge left (checked by eye).
    "jp/rice-cooker-japanese.panel.json": [],
    "jp/stove-grill-japanese.panel.json": [],
    "us/refrigerator.panel.json": [],
    # Maker's name above the display.
    "eu/air-fryer-eu-2nd-look-keep-warm.panel.json": [(0.33, 0.23, 0.51, 0.33)],
    # Maker's logo and product name under the buttons.
    "eu/thermostat-eu.panel.json": [(0.08, 0.79, 0.21, 0.90)],
    "eu/dishwasher-eu.panel.json": [
        (0.06, 0.60, 0.17, 0.69), (0.10, 0.50, 0.23, 0.60), (0.23, 0.49, 0.47, 0.56), (0.89, 0.59, 1.0, 0.67),
    ],
}


def blurred(path, boxes) -> bytes:
    im = Image.open(path).convert("RGB")
    W, H = im.size
    for x0, y0, x1, y1 in boxes:
        r = (int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H))
        part = im.crop(r)
        small = part.resize((max(1, part.width // 24), max(1, part.height // 24)))
        im.paste(small.resize(part.size).filter(ImageFilter.GaussianBlur(12)), r)
    out = io.BytesIO()
    im.save(out, "JPEG", quality=85)
    return out.getvalue()


SEMANTICS = Path.home() / "Documents" / "panel-exports" / "semantics"


def with_semantics(file: str, map_: dict) -> dict:
    """The sample's map with its semantics, when they were written (same controls); else as is."""
    side = SEMANTICS / f"{file}.map.json"
    if not side.exists():
        return map_
    m = json.loads(side.read_text())
    if [c["id"] for c in m["controls"]] != [c["id"] for c in map_["controls"]]:
        print("semantics out of date, skipped:", file)
        return map_
    return m


def main(backup: str, out_dir: str) -> None:
    b = Path(backup)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(b / "panels.db")
    rows = {r[0]: r for r in db.execute("select name, id, mapJson, tasksJson, correctionsJson, createdAt from panels")}
    for name, (file, note) in PANELS.items():
        _, pid, map_json, tasks, corr, created = rows[name]
        photo = blurred(b / "photos" / f"{pid}.jpg", BLUR.get(name, []))
        body = {
            "format": "panel.export",
            "version": 1,
            "name": SHOWN.get(name, name),
            "map": with_semantics(file, json.loads(map_json)),
            "tasks": json.loads(tasks),
            "recipes": "ready",
            **({"corrections": json.loads(corr)} if corr else {}),
            **({"note": note} if note else {}),
            "createdAt": created,
            "updatedAt": created,
            "photo": {"type": "image/jpeg", "base64": base64.b64encode(photo).decode()},
        }
        (out / f"{file}.panel.json").write_text(json.dumps(body))
        (out.parent / "preview").mkdir(exist_ok=True)
        (out.parent / "preview" / f"{file}.jpg").write_bytes(photo)
        print(file, len(body["map"]["controls"]), "controls,", len(body["map"]["recipes"]), "recipes")


def main_eu(exports: str, out_dir: str) -> None:
    out = Path(out_dir)
    for src, (file, name, note) in EU.items():
        p = Path(exports) / src
        if not p.exists():
            print("skip", src)
            continue
        e = json.loads(p.read_text())
        photo = blurred(io.BytesIO(base64.b64decode(e["photo"]["base64"])), BLUR[src])
        e.update(name=name, photo={"type": "image/jpeg", "base64": base64.b64encode(photo).decode()})
        e["map"] = with_semantics(file, e["map"])
        e.pop("note", None)
        if note:
            e["note"] = note
        (out / f"{file}.panel.json").write_text(json.dumps(e))
        (out.parent / "preview" / f"{file}.jpg").write_bytes(photo)
        print(file, len(e["map"]["controls"]), "controls,", len(e["map"]["recipes"]), "recipes")


# Web samples, in the order Home shows them (top first).
WEB_SAMPLES = [
    "0-dryer-dutch",
    "5-dishwasher-dutch",
    "11-bath-remote-japanese",
    "12-ac-remote-japanese",
    "13-rice-cooker-japanese",
    "14-stove-grill-japanese",
    "1-microwave-simulated",
    "2-microwave",
    "3-fridge",
    "4-dishwasher",
    "10-dryer",
    "6-washer-dutch",
    "7-oven-dutch",
    "8-air-fryer-dutch",
    "9-thermostat-dutch",
]


def main_web(panels_dir: str, web_dir: str) -> None:
    src, out = Path(panels_dir), Path(web_dir)
    out.mkdir(parents=True, exist_ok=True)
    files = []
    for name in WEB_SAMPLES:
        p = src / f"{name}.panel.json"
        if not p.exists():
            print("skip", name)
            continue
        (out / p.name).write_bytes(p.read_bytes())
        files.append(p.name)
    (out / "index.json").write_text(json.dumps({"samples": files}))
    print(len(files), "web samples")


def main_chips(chips_file: str, panels_dir: str) -> None:
    """The samples' suggestion chips in every answer language, written by hand and checked
    (apps/web/test/sample-chips.test.ts): added to each map, so they need no download."""
    chips = json.loads(Path(chips_file).read_text())["chips"]
    for p in sorted(Path(panels_dir).glob("*.panel.json")):
        e = json.loads(p.read_text())
        t = chips.get(p.name.removesuffix(".panel.json"))
        if not t:
            print("no chips for", p.name)
            continue
        e["map"]["chipText"] = t
        p.write_text(json.dumps(e))
        print(p.name, sum(len(v) for v in t.values()), "chip texts")


if __name__ == "__main__":
    if sys.argv[1] == "--chips":
        main_chips(sys.argv[2], sys.argv[3])
        sys.exit(0)
    if sys.argv[1] == "--web":
        main_web(sys.argv[2], sys.argv[3])
        sys.exit(0)
    main(sys.argv[1], sys.argv[2])
    if len(sys.argv) > 3:
        main_eu(sys.argv[3], sys.argv[2])
