#!/usr/bin/env python3
"""
SKY DOMINANCE - Android Adaptive Icons & Landscape Splash Screen Generator
Populates mipmap-* launcher icons and drawable-land-* splash screens from
public/assets/art/app_icon.png and public/assets/art/splash_bg.jpg.
"""

import os
from PIL import Image, ImageDraw

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RES_DIR = os.path.join(ROOT_DIR, "android", "app", "src", "main", "res")
ICON_SRC = os.path.join(ROOT_DIR, "public", "assets", "art", "app_icon.png")
SPLASH_SRC = os.path.join(ROOT_DIR, "public", "assets", "art", "splash_bg.jpg")


def make_round_icon(img: Image.Image) -> Image.Image:
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main() -> None:
    if os.path.exists(ICON_SRC):
        icon = Image.open(ICON_SRC).convert("RGBA")
        # Legacy & round mipmaps + adaptive foreground (108dp)
        densities = {
            "mdpi": (48, 108),
            "hdpi": (72, 162),
            "xhdpi": (96, 216),
            "xxhdpi": (144, 324),
            "xxxhdpi": (192, 432),
        }
        for dens, (legacy_px, fg_px) in densities.items():
            d_dir = os.path.join(RES_DIR, f"mipmap-{dens}")
            os.makedirs(d_dir, exist_ok=True)
            leg = icon.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
            leg.save(os.path.join(d_dir, "ic_launcher.png"), optimize=True)
            make_round_icon(leg).save(os.path.join(d_dir, "ic_launcher_round.png"), optimize=True)

            # For adaptive foreground, place icon centered inside 72% inner safe circle on transparent bg
            fg_canvas = Image.new("RGBA", (fg_px, fg_px), (0, 0, 0, 0))
            inner = int(fg_px * 0.72)
            off = (fg_px - inner) // 2
            fg_canvas.paste(icon.resize((inner, inner), Image.Resampling.LANCZOS), (off, off))
            fg_canvas.save(os.path.join(d_dir, "ic_launcher_foreground.png"), optimize=True)
        print("[ANDROID] Mipmap launcher & adaptive icons generated.")

    if os.path.exists(SPLASH_SRC):
        splash = Image.open(SPLASH_SRC).convert("RGB")
        splash_targets = {
            "drawable": (1280, 720),
            "drawable-land-mdpi": (480, 320),
            "drawable-land-hdpi": (800, 480),
            "drawable-land-xhdpi": (1280, 720),
            "drawable-land-xxhdpi": (1600, 960),
            "drawable-land-xxxhdpi": (1920, 1080),
        }
        for folder, (tw, th) in splash_targets.items():
            f_dir = os.path.join(RES_DIR, folder)
            os.makedirs(f_dir, exist_ok=True)
            sw, sh = splash.size
            # Aspect-fill crop
            scale = max(tw / sw, th / sh)
            rw, rh = int(sw * scale), int(sh * scale)
            resized = splash.resize((rw, rh), Image.Resampling.LANCZOS)
            left = (rw - tw) // 2
            top = (rh - th) // 2
            cropped = resized.crop((left, top, left + tw, top + th))
            cropped.save(os.path.join(f_dir, "splash.png"), format="PNG", optimize=True)
        print("[ANDROID] Landscape splash screens generated.")


if __name__ == "__main__":
    main()
