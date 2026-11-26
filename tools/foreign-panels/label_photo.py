"""Digitally "tape" printed Chinese labels over the owner's own microwave photo (a Pixel Scan photo;
no logo in frame). Boxes come from that photo's saved map. Disclosed in the docs and the video as
labels added for the demo. Usage: python3 -I label_photo.py <photo.jpg> <map.json> <out.jpg>"""
import json
import random
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ZH = "/System/Library/Fonts/Hiragino Sans GB.ttc"

LABELS = {
    "popcorn": "爆米花",
    "beverage": "饮料",
    "potato": "土豆",
    "reheat": "再加热",
    "defrost": "解冻\n重量/时间",
    "cancel_off": "取消\n关闭",
    "start_pause": "开始\n暂停",
    "cook_time": "加热\n时间",
    "timer_on_off": "定时\n开/关",
    "add_30_sec": "加30秒",
    "power_level": "火力",
    "display_on_off": "显示 开/关\n长按3秒",
    "set_clock": "时钟\n锁定 长按3秒",
    "turntable_on_off": "转盘\n开/关",
    "mute_on_off": "静音\n开/关",
    "settings": "设置",
    "reset_filter": "滤网复位\n长按3秒",
    "surface_light": "照明灯",
    "vent_fan": "排风扇",
}
# Printed headings (not controls): fractions of the photo, measured on the Pixel photo.
HEADINGS = [
    ((0.29, 0.288, 0.545, 0.309), "便捷微波"),
    ((0.35, 0.437, 0.49, 0.457), "快速烹饪"),
    ((0.33, 0.597, 0.52, 0.619), "微波功能"),
]


def sticker(text, w, h, rnd):
    """A printed paper label with the text fitted, slightly tilted, with a soft shadow."""
    img = Image.new("RGBA", (w + 16, h + 16), (0, 0, 0, 0))
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((10, 10, w + 10, h + 10), 6, fill=(0, 0, 0, 120))
    img = Image.alpha_composite(img, shadow.filter(ImageFilter.GaussianBlur(3)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((6, 6, w + 6, h + 6), 6, fill=(244, 242, 234, 255), outline=(200, 198, 190, 255))
    lines = text.split("\n")
    size = 30  # one printed size for every label, as from one sheet
    while size > 8:
        f = ImageFont.truetype(ZH, size)
        bw = max(d.textbbox((0, 0), ln, font=f)[2] for ln in lines)
        lh = d.textbbox((0, 0), "中", font=f)[3]
        if bw <= w - 10 and lh * len(lines) * 1.15 <= h - 6:
            break
        size -= 1
    total = lh * len(lines) * 1.15
    y = 6 + (h - total) / 2
    for ln in lines:
        tw = d.textbbox((0, 0), ln, font=f)[2]
        d.text((6 + (w - tw) / 2, y), ln, font=f, fill=(25, 25, 25, 255))
        y += lh * 1.15
    return img.rotate(rnd.uniform(-2.5, 2.5), resample=Image.BICUBIC, expand=True)


def main(photo, map_path, out):
    img = Image.open(photo).convert("RGBA")
    W, H = img.size
    rnd = random.Random(11)
    controls = {c["id"]: c["box"] for c in json.load(open(map_path))["controls"]}
    boxes = [((b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]), LABELS[i]) for i, b in controls.items() if i in LABELS]
    for (x0, y0, x1, y1), text in boxes + HEADINGS:
        px0, py0, px1, py1 = int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)
        s = sticker(text, px1 - px0, py1 - py0, rnd)
        cx, cy = (px0 + px1) // 2, (py0 + py1) // 2
        img.alpha_composite(s, (cx - s.width // 2, cy - s.height // 2))
    img.convert("RGB").save(out, quality=92)
    print(out)


if __name__ == "__main__":
    main(*sys.argv[1:4])
