"""Build the captioned App Store screenshots.

Run from the repo root: python store/make_screenshots.py [mixed|green|cream|charcoal]
Reads store/screenshots/<n>.png (1320 x 2868), or <n>.retake.png if there is
one, and writes store/screenshots/final/. Pass --preview to write one
side-by-side sheet per color to store/screenshots/color-options/ instead.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1320, 2868
SRC = Path("store/screenshots")
OUT = SRC / "final"
SAGE, CREAM, INK = (74, 107, 89), (247, 243, 233), (20, 18, 16)
# (background, caption) for each color; "mixed" alternates two of them.
COLORS = {
    "green": [(SAGE, CREAM)],
    "cream": [((232, 223, 203), (44, 37, 32))],
    "charcoal": [((38, 34, 30), CREAM)],
    "mixed": [(SAGE, CREAM), ((232, 223, 203), (44, 37, 32))],
}
SHOTS = {
    "1": "All your training\nin one place",
    "2": "Log every set\nin seconds",
    "3": "Watch your\nprogress add up",
    "4": "Meals and macros\nmade simple",
    "5": "See every day\nat a glance",
    "7": "Earn XP\nand rank up",
}


def font(weight, size):
    """Segoe UI, which ships with Windows: 600 is semibold, 800 is bold."""
    return ImageFont.truetype({600: "seguisb.ttf", 800: "segoeuib.ttf"}[weight], size)


def clean_status_bar(im):
    """Swap the phone's own time, signal and battery for a tidy 9:41 bar."""
    bg = im.getpixel((660, 150))
    s = 4  # draw large, then shrink, for smooth edges
    bar = Image.new("RGB", (W * s, 150 * s), bg)
    d = ImageDraw.Draw(bar)
    box = lambda *v: [x * s for x in v]
    d.text((225 * s, 97 * s), "9:41", font=font(600, 52 * s), fill=INK, anchor="mm")
    for i, h in enumerate((14, 22, 31, 40)):
        x = 937 + i * 17
        d.rounded_rectangle(box(x, 117 - h, x + 11, 117), 3 * s, fill=INK)
    for r, colour in ((41, INK), (32, bg), (26, INK), (17, bg), (11, INK)):
        d.pieslice(box(1053 - r, 116 - r, 1053 + r, 116 + r), 225, 315, fill=colour)
    d.rounded_rectangle(box(1106, 76, 1186, 117), 13 * s, outline=INK, width=3 * s)
    d.rounded_rectangle(box(1112, 82, 1180, 111), 8 * s, fill=INK)
    d.rounded_rectangle(box(1189, 90, 1194, 103), 2 * s, fill=INK)
    im.paste(bar.resize((W, 150), Image.LANCZOS), (0, 0))


def rounded(size, radius):
    m = Image.new("L", (size[0] * 2, size[1] * 2), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] * 2 - 1, size[1] * 2 - 1], radius * 2, fill=255)
    return m.resize(size, Image.LANCZOS)


def build(name, caption, background, text):
    retake = SRC / f"{name}.retake.png"
    path = retake if retake.exists() else SRC / f"{name}.png"
    shot = Image.open(path).convert("RGB")
    if shot.size != (W, H):
        raise SystemExit(f"{path.name} is {shot.size}, expected {(W, H)}")
    clean_status_bar(shot)
    canvas = Image.new("RGB", (W, H), background)
    ImageDraw.Draw(canvas).multiline_text(
        (W // 2, 290), caption, font=font(800, 118), fill=text, anchor="mm", align="center", spacing=26)
    pw = 1030
    ph = round(H * pw / W)
    x, y, b = (W - pw) // 2, 545, 18
    outer = (pw + 2 * b, ph + 2 * b)
    shadow = Image.new("L", (W, H), 0)
    shadow.paste(110, (x - b, y - b + 24), rounded(outer, 138))
    canvas.paste(tuple(c * 2 // 5 for c in background), (0, 0), shadow.filter(ImageFilter.GaussianBlur(36)))
    canvas.paste(INK, (x - b, y - b), rounded(outer, 138))
    canvas.paste(shot.resize((pw, ph), Image.LANCZOS), (x, y), rounded((pw, ph), 120))
    return canvas


def build_all(color):
    pairs = COLORS[color]
    return {n: build(n, cap, *pairs[i % len(pairs)]) for i, (n, cap) in enumerate(SHOTS.items())}


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--preview" in args:
        folder = SRC / "color-options"
        folder.mkdir(parents=True, exist_ok=True)
        for color in COLORS:
            sheet = Image.new("RGB", (len(SHOTS) * 420 + 20, 909), "white")
            for i, im in enumerate(build_all(color).values()):
                sheet.paste(im.resize((400, 869), Image.LANCZOS), (20 + i * 420, 20))
            sheet.save(folder / f"{color}.png", optimize=True)
            print("previewed", color)
    else:
        OUT.mkdir(parents=True, exist_ok=True)
        for name, im in build_all(args[0] if args else "mixed").items():
            im.save(OUT / f"{name}.png", optimize=True)
            print("made", name)
