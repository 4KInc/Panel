"""Bundle the demo panels into the judge APK (app/src/judge/assets/panels/, git-ignored: the files
embed photos). Reads a local backup of the Pixel's panels (database + photos, .local-backup/) and
writes Panel export files. Brand badges and branded magnets are blurred out of the photos; the
blurred areas are away from every button, so the saved button boxes still line up.

Usage: python3 -I tools/judge-panels/bundle.py <backup dir> <out dir>"""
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
    "Fridge": ("3-fridge", None),
    "Dishwasher": ("4-dishwasher", None),
}
# The name shown in the app, where it differs from the backup's.
SHOWN = {"Microwave (simulated Chinese labels)": "Microwave (Chinese labels)"}
# Areas to blur, as fractions of the photo (x0, y0, x1, y1). Checked by eye on each photo.
BLUR = {
    "Fridge": [(0.78, 0.06, 0.93, 0.12), (0.0, 0.0, 0.16, 0.06), (0.78, 0.13, 0.91, 0.25), (0.75, 0.25, 0.87, 0.34)],
    "Dishwasher": [(0.0, 0.22, 0.09, 0.31)],
}


def blurred(path: Path, boxes) -> bytes:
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
            "map": json.loads(map_json),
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


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
