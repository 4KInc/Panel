"""Render six invented, brand-free appliance panels for the never-seen set.

python3 -I render.py <out_dir>
Each panel is a plain drawing: a body, printed labels, buttons, a few lit dots, a display.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
FONT = "/System/Library/Fonts/Helvetica.ttc"


def f(size, bold=False):
    return ImageFont.truetype(FONT, size, index=1 if bold else 0)


class P:
    def __init__(self, w, h, body=(54, 58, 64), ink=(235, 235, 235)):
        self.im = Image.new("RGB", (w, h), (120, 116, 108))
        self.d = ImageDraw.Draw(self.im)
        self.ink = ink
        self.d.rounded_rectangle((30, 30, w - 30, h - 30), 40, fill=body, outline=(20, 20, 20), width=4)

    def text(self, xy, s, size=30, bold=False, anchor="mm", fill=None):
        self.d.text(xy, s, font=f(size, bold), fill=fill or self.ink, anchor=anchor)

    def button(self, box, label=None, size=30, sub=None, shape="round", fill=(30, 32, 36)):
        x0, y0, x1, y1 = box
        if shape == "circle":
            self.d.ellipse(box, fill=fill, outline=(10, 10, 10), width=3)
        else:
            self.d.rounded_rectangle(box, 16, fill=fill, outline=(10, 10, 10), width=3)
        if label:
            self.text(((x0 + x1) / 2, (y0 + y1) / 2), label, size)
        if sub:
            self.text(((x0 + x1) / 2, y1 + 24), sub, 20)

    def led(self, xy, on=False):
        x, y = xy
        self.d.ellipse((x - 8, y - 8, x + 8, y + 8), fill=(255, 150, 40) if on else (70, 60, 50))

    def display(self, box, s, size=64):
        self.d.rounded_rectangle(box, 10, fill=(12, 22, 16), outline=(5, 5, 5), width=3)
        x0, y0, x1, y1 = box
        self.d.text(((x0 + x1) / 2, (y0 + y1) / 2), s, font=f(size, True), fill=(120, 240, 150), anchor="mm")

    def tri(self, c, up=True, r=22):
        x, y = c
        pts = [(x, y - r), (x - r, y + r * 0.8), (x + r, y + r * 0.8)] if up else [(x, y + r), (x - r, y - r * 0.8), (x + r, y - r * 0.8)]
        self.d.polygon(pts, fill=self.ink)

    def save(self, name, tilt=0):
        im = self.im.filter(ImageFilter.GaussianBlur(0.8))
        if tilt:
            im = im.rotate(tilt, resample=Image.BICUBIC, fillcolor=(120, 116, 108))
        im.save(OUT / name, quality=88)


# 1. Coffee maker: Brew, a lit Bold option, Auto On (hold to set), clock Hour/Min, a display.
p = P(1400, 800)
p.display((90, 110, 520, 290), "12:00")
p.button((600, 120, 820, 260), "Brew", 40)
p.button((880, 120, 1100, 260), "Bold", 36)
p.led((990, 300), False)
p.text((990, 330), "Strong coffee", 20)
p.button((1160, 120, 1320, 260), "Off", 36)
p.button((90, 430, 290, 560), "Hour", 32)
p.button((330, 430, 530, 560), "Min", 32)
p.text((310, 610), "Set Clock", 24)
p.button((620, 430, 900, 560), "Auto On", 32)
p.led((760, 600), False)
p.text((760, 640), "Hold 2 sec to set", 20)
p.button((980, 430, 1260, 560), "Clean", 32)
p.save("coffee-maker.jpg", tilt=2)

# 2. Kettle base: temperature presets as separate buttons, Keep Warm, Start/Stop.
p = P(1400, 600, body=(235, 235, 232), ink=(30, 30, 30))
for i, t in enumerate(["70°C", "80°C", "90°C", "100°C"]):
    x = 110 + i * 230
    p.button((x, 140, x + 190, 300), t, 36, fill=(210, 210, 206))
    p.led((x + 95, 340), i == 3)
p.button((1060, 140, 1300, 300), "Keep Warm", 30, fill=(210, 210, 206))
p.button((1060, 360, 1300, 500), "Start / Stop", 30, fill=(210, 210, 206))
p.save("kettle.jpg", tilt=-3)

# 3. Air-conditioner remote: Power, Mode with lit icons, Temp up/down (icon-only), Fan, Swing, Timer.
p = P(700, 1400)
p.display((90, 90, 610, 330), "24°C", 90)
for i, (m, on) in enumerate([("Cool", True), ("Heat", False), ("Fan", False), ("Dry", False)]):
    x = 140 + i * 140
    p.led((x, 370), on)
    p.text((x, 400), m, 22)
p.button((90, 460, 300, 580), "Power", 30, fill=(150, 30, 30))
p.button((400, 460, 610, 580), "Mode", 30)
p.text((350, 640), "Temp", 26)
p.button((400, 680, 610, 800), None)
p.tri((505, 740), True)
p.button((400, 830, 610, 950), None)
p.tri((505, 890), False)
p.button((90, 680, 300, 800), "Fan", 30)
p.text((195, 830), "Low · Med · High", 18)
p.button((90, 880, 300, 1000), "Swing", 30)
p.button((90, 1080, 300, 1200), "Timer", 30)
p.button((400, 1080, 610, 1200), "Sleep", 30)
p.save("ac-remote.jpg", tilt=4)

# 4. Rice cooker: menu buttons, each with a lit dot, Keep Warm / Cancel, Delay, Start.
p = P(1400, 800, body=(245, 244, 240), ink=(30, 30, 30))
p.display((520, 80, 880, 240), "--:--", 60)
for i, m in enumerate(["White Rice", "Brown Rice", "Porridge", "Steam"]):
    x = 90 + i * 310
    p.button((x, 320, x + 260, 440), m, 30, fill=(220, 218, 212))
    p.led((x + 130, 470), False)
p.button((90, 560, 420, 690), "Keep Warm / Cancel", 28, fill=(220, 218, 212))
p.button((520, 560, 760, 690), "Delay Timer", 28, fill=(220, 218, 212))
p.button((960, 540, 1300, 710), "Start", 44, fill=(60, 140, 80))
p.save("rice-cooker.jpg", tilt=-2)

# 5. Garage door keypad: digits, Enter, a light icon, a lock (hold 3 sec).
p = P(700, 1200, body=(70, 72, 76))
for n in range(10):
    r, c = (n - 1) // 3, (n - 1) % 3
    if n == 0:
        r, c = 3, 1
    x, y = 110 + c * 170, 120 + r * 190
    p.button((x, y, x + 140, y + 140), str(n), 54, shape="circle")
p.button((110, 690, 250, 830), "Enter", 26, shape="circle")
p.button((450, 690, 590, 830), None, shape="circle")
# A bulb drawn as an icon, no words.
p.d.ellipse((495, 715, 545, 775), outline=p.ink, width=5)
p.d.rectangle((508, 775, 532, 800), outline=p.ink, width=4)
p.button((200, 930, 500, 1060), "Lock", 34)
p.text((350, 1100), "Hold 3 sec", 22)
p.save("garage-keypad.jpg", tilt=-4)

# 6. Car seat heater console: icon-only seat buttons with three lit levels each, a wheel heat button.
p = P(1400, 520, body=(28, 28, 30))
for i, x in enumerate([140, 1020]):
    p.button((x, 140, x + 240, 340), None)
    # A seat icon with heat lines.
    p.d.line((x + 90, 180, x + 90, 280, x + 170, 280), fill=p.ink, width=10)
    for k in range(3):
        p.d.arc((x + 110 + k * 22, 190, x + 130 + k * 22, 250), 270, 90, fill=(255, 120, 40), width=4)
        p.led((x + 80 + k * 40, 380), i == 0 and k == 0)
p.text((260, 430), "Driver", 24)
p.text((1140, 430), "Passenger", 24)
p.button((580, 140, 820, 340), None)
p.d.ellipse((640, 170, 760, 290), outline=p.ink, width=10)
p.d.line((640, 230, 760, 230), fill=p.ink, width=8)
p.led((700, 380), False)
p.save("car-seat-heater.jpg", tilt=1)

print("\n".join(sorted(x.name for x in OUT.iterdir())))
