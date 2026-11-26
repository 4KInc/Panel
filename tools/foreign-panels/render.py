"""Render two synthetic appliance panels labelled in other languages (no brands, made up):
a microwave labelled in Chinese and a top-load washer labelled in Japanese. Output: out/*.jpg
(git-ignored). Usage: python3 -I render.py"""
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
ZH = "/System/Library/Fonts/Hiragino Sans GB.ttc"
JA = "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc"
NUM = "/System/Library/Fonts/HelveticaNeue.ttc"
W, H = 1536, 1024


def font(path, size):
    return ImageFont.truetype(path, size)


def panel_bg(color):
    img = Image.new("RGB", (W, H), color)
    d = ImageDraw.Draw(img)
    rnd = random.Random(7)
    for _ in range(9000):  # brushed-metal speckle
        x, y = rnd.randrange(W), rnd.randrange(H)
        v = rnd.randrange(-10, 10)
        d.point((x, y), fill=tuple(max(0, min(255, c + v)) for c in color))
    return img, d


def button(d, box, text, f, fill=(235, 235, 232), ink=(30, 30, 30)):
    x0, y0, x1, y1 = box
    d.rounded_rectangle((x0 + 4, y0 + 6, x1 + 4, y1 + 6), 22, fill=(90, 90, 90))  # shadow
    d.rounded_rectangle(box, 22, fill=fill, outline=(120, 120, 120), width=3)
    tw, th = d.textbbox((0, 0), text, font=f)[2:]
    d.text(((x0 + x1 - tw) / 2, (y0 + y1 - th) / 2 - 4), text, font=f, fill=ink)


def leds(d, x, y, labels, f, lit=0, gap=74):
    for i, t in enumerate(labels):
        cy = y + i * gap
        d.ellipse((x, cy, x + 22, cy + 22), fill=(255, 140, 0) if i == lit else (70, 70, 70))
        d.text((x + 36, cy - 10), t, font=f, fill=(240, 240, 240))


def display(d, box, text, f, small=None, unit=None):
    d.rounded_rectangle(box, 14, fill=(12, 20, 14), outline=(60, 60, 60), width=4)
    x0, y0, x1, y1 = box
    tw, th = d.textbbox((0, 0), text, font=f)[2:]
    d.text(((x0 + x1 - tw) / 2, (y0 + y1 - th) / 2 - 10), text, font=f, fill=(90, 255, 140))
    if unit and small:
        d.text(((x0 + x1 + tw) / 2 + 10, y1 - 70), unit, font=small, fill=(90, 255, 140))


def microwave_zh():
    img, d = panel_bg((48, 50, 54))
    big, mid, num = font(ZH, 54), font(ZH, 40), font(NUM, 64)
    display(d, (80, 60, 700, 240), "0:00", font(NUM, 130))
    button(d, (80, 300, 380, 420), "加热", big)
    button(d, (420, 300, 720, 420), "解冻", big)
    button(d, (80, 470, 380, 590), "火力", big)
    leds(d, 420, 470, ["高", "中", "低"], mid)
    button(d, (80, 640, 380, 760), "快速30秒", mid)
    button(d, (420, 700, 720, 820), "时钟", big)
    # keypad 1-9, 0
    for i, k in enumerate("1234567890"):
        r, cidx = (i // 3, i % 3) if k != "0" else (3, 1)
        x = 860 + cidx * 210
        y = 60 + r * 150
        button(d, (x, y, x + 180, y + 120), k, num)
    button(d, (860, 690, 1170, 830), "开始", big, fill=(46, 160, 90), ink=(255, 255, 255))
    button(d, (1200, 690, 1460, 830), "停止/取消", mid, fill=(200, 60, 60), ink=(255, 255, 255))
    return img


def washer_ja():
    img, d = panel_bg((225, 228, 232))
    big, mid, small = font(JA, 50), font(JA, 38), font(JA, 34)
    # dark strip for LEDs to read on
    d.rounded_rectangle((40, 40, 1496, 984), 30, fill=(40, 44, 50))
    display(d, (560, 80, 980, 260), "35", font(NUM, 140), small=font(JA, 48), unit="分")
    button(d, (90, 100, 400, 220), "電源", big)
    button(d, (90, 330, 400, 450), "コース", big)
    leds(d, 90, 490, ["標準", "お急ぎ", "毛布", "手洗い"], mid)
    button(d, (470, 330, 780, 450), "すすぎ", big)
    leds(d, 470, 490, ["1回", "2回"], mid)
    button(d, (850, 330, 1160, 450), "脱水", big)
    leds(d, 850, 490, ["1分", "3分", "5分"], mid, lit=1)
    button(d, (1180, 100, 1460, 220), "予約", big)
    button(d, (1180, 640, 1460, 900), "スタート\n一時停止", mid, fill=(46, 120, 200), ink=(255, 255, 255))
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, img in [("microwave-zh", microwave_zh()), ("washer-ja", washer_ja())]:
        # a little blur and a slight tilt so it reads like a photo, not a screenshot
        img = img.rotate(1.2, resample=Image.BICUBIC, expand=False, fillcolor=(30, 30, 30))
        img = img.filter(ImageFilter.GaussianBlur(0.8))
        path = os.path.join(OUT, f"{name}.jpg")
        img.save(path, quality=88)
        print(path)


if __name__ == "__main__":
    main()
