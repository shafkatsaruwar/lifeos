"""Repaints the Home, Careers and Finance art for each accent color. Run from lifeos-mobile: python3 scripts/tint-scenes.py

Needs numpy and Pillow. Cool paint takes the accent's hue at the same lightness. Warm paint (sun, lamps, lit rooms) stays.
Lagoon keeps the original house and field. Shades come from src/lib/strips.ts.
"""
import re
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "assets"
OUT = ART / "scenes"
strips = {}
for name, fills in re.findall(r'strip\("(\w+)",[^\n]*\n\s*\[([^\]]+)\]', (ROOT / "src/lib/strips.ts").read_text()):
    strips[name] = re.findall(r"#\w{6}", fills)
HOUSE = ["sky-morning", "sky-afternoon", "sky-dusk", "sky-night", "land-day", "land-night", "shell-day", "shell-night", "shed-day", "shed-night"]
ROOMS = ["trips", "notes", "gallery", "projects", "recipes", "habits", "day"]
GROUNDS = {"day": "#5FA39A", "night": "#081A28"}
#: How much of the original strength the new hue keeps.
STRENGTH = {"amber": 1.35, "olive": 1.0, "fig": 0.9, "clay": 1.0}

A = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
B = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])


def to_lch(rgb):
    c = rgb / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lab = np.cbrt(lin @ A.T) @ B.T
    return lab[..., 0], np.hypot(lab[..., 1], lab[..., 2]), np.arctan2(lab[..., 2], lab[..., 1])


def to_rgb(l, c, h):
    lab = np.stack([l, c * np.cos(h), c * np.sin(h)], -1)
    lin = ((lab @ np.linalg.inv(B).T) ** 3) @ np.linalg.inv(A).T
    lin = np.clip(lin, 0, 1)
    return np.clip(np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055) * 255, 0, 255)


def ramp(name):
    rgb = np.array([[int(x[i : i + 2], 16) for i in (1, 3, 5)] for x in strips[name]], float)
    l, c, h = to_lch(rgb)
    return l, c, np.unwrap(h)


def repaint(rgb, name):
    l, c, h = to_lch(rgb)
    rl, _, rh = ramp(name)
    hue = np.interp(l, rl, rh)
    # 0 for sunlight and lamps, 1 for everything cool.
    turn = (np.degrees(h) - 75 + 180) % 360 - 180
    cool = np.where(turn > 0, np.clip((turn - 8) / 45, 0, 1), np.clip((-turn - 35) / 40, 0, 1))
    # Where the sun fades into the sky the paint passes through green. Keep it gold instead.
    h = np.where((turn > 0) & (turn < 75), np.radians(80), h)
    # Nights stay inky.
    new = c * STRENGTH[name] * np.interp(l, [0.15, 0.4], [0.6, 1])
    a = (1 - cool) * c * np.cos(h) + cool * new * np.cos(hue)
    b = (1 - cool) * c * np.sin(h) + cool * new * np.sin(hue)
    return to_rgb(l, np.hypot(a, b), np.arctan2(b, a))


def glow(rgb, name):
    """Finance: the whole sweep, from ink to the middle of the strip."""
    l, c, _ = to_lch(rgb)
    rl, rc, rh = ramp(name)
    return to_rgb(l * 0.94, np.interp(l, rl, rc) * 1.12 * np.clip(l / rl[0], 0.55, 1), np.interp(l, rl, rh))


def save(source, target, paint, name, **options):
    image = Image.open(source)
    pixels = np.asarray(image.convert("RGBA"), float)
    out = np.dstack([paint(pixels[..., :3], name), pixels[..., 3]]).round().astype("uint8")
    result = Image.fromarray(out, "RGBA")
    if target.suffix == ".jpg":
        # A little grain, so slow fades don't band.
        noise = np.random.default_rng(1).normal(0, 1.1, out.shape[:2])[..., None]
        result = Image.fromarray(np.clip(out[..., :3] + noise, 0, 255).astype("uint8"), "RGB")
        result.save(target, quality=86, optimize=True)
    else:
        result.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(target, optimize=True) if image.size[0] > 4 else result.save(target, optimize=True)


def write_index():
    """Metro needs every require spelled out."""
    def pic(folder, piece):
        return f'require("../../assets/{folder}/{piece}")'

    def house(name, time):
        off = "scenes/" + name
        rooms = "\n".join(f'          {r}: {{ on: {pic("house", f"{r}-{time}-on.png")}, off: {pic(off, f"{r}-{time}-off.png")} }},' for r in ROOMS)
        return f'{{\n        shell: {pic(off, f"shell-{time}.png")},\n        land: {pic(off, f"land-{time}.png")},\n        shed: {pic(off, f"shed-{time}.png")},\n        rooms: {{\n{rooms}\n        }},\n      }}'

    tinted = [name for name in strips if name != "lagoon"]
    skies = lambda name: ", ".join(f'{t}: {pic("scenes/" + name, f"sky-{t}.png")}' for t in ("morning", "afternoon", "dusk", "night"))
    text = f"""import type {{ ImageSourcePropType }} from "react-native";
import {{ DAY_HOUSE, NIGHT_HOUSE, SKY_ART, type House }} from "./houseArt";
import type {{ StripId }} from "./strips";

// Written by scripts/tint-scenes.py. Run it again after changing the art or a strip.

/** Finance's sky. */
export const GLOW_ART: Record<StripId, ImageSourcePropType> = {{
{chr(10).join(f'  {n}: {pic("scenes/" + n, "glow.jpg")},' for n in strips)}
}};

/** Careers. */
export const FIELD_ART: Record<StripId, {{ light: ImageSourcePropType; dark: ImageSourcePropType }}> = {{
  lagoon: {{ light: {pic("", "field.jpg").replace("//", "/")}, dark: {pic("", "field-night.jpg").replace("//", "/")} }},
{chr(10).join(f'  {n}: {{ light: {pic("scenes/" + n, "field.jpg")}, dark: {pic("scenes/" + n, "field-night.jpg")} }},' for n in tinted)}
}};

/** Home. Lit rooms look the same in every color. */
export const HOUSE_ART: Record<StripId, {{ sky: Record<keyof typeof SKY_ART, ImageSourcePropType>; day: House; night: House }}> = {{
  lagoon: {{ sky: SKY_ART, day: DAY_HOUSE, night: NIGHT_HOUSE }},
{chr(10).join(f'  {n}: {{{chr(10)}    sky: {{ {skies(n)} }},{chr(10)}    day: {house(n, "day")},{chr(10)}    night: {house(n, "night")},{chr(10)}  }},' for n in tinted)}
}};
"""
    (ROOT / "src/lib/sceneArt.ts").write_text(text)


def main():
    lines = []
    for name in strips:
        folder = OUT / name
        folder.mkdir(parents=True, exist_ok=True)
        save(ART / "finance-glow.jpg", folder / "glow.jpg", glow, name)
        if name == "lagoon":
            continue
        save(ART / "field.jpg", folder / "field.jpg", repaint, name)
        save(ART / "field-night.jpg", folder / "field-night.jpg", repaint, name)
        for piece in HOUSE + [f"{room}-{time}-off" for room in ROOMS for time in ("day", "night")]:
            save(ART / "house" / f"{piece}.png", folder / f"{piece}.png", repaint, name)
        grounds = {time: "#" + "".join(f"{int(round(v)):02X}" for v in repaint(np.array([[int(x[i : i + 2], 16) for i in (1, 3, 5)]], float), name)[0]) for time, x in GROUNDS.items()}
        lines.append(f'  {name}: {{ day: "{grounds["day"]}", night: "{grounds["night"]}" }},')
    write_index()
    print("GROUNDS in src/lib/house.ts:\n" + "\n".join(lines))


if __name__ == "__main__":
    main()
