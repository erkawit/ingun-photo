#!/usr/bin/env python3
"""Cuts the mark out of logo-original.png and makes the icons for every system. Needs Pillow. Run it after the logo changes."""
import io
import pathlib
import struct

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = pathlib.Path(__file__).resolve().parent
NAVY = (9, 12, 38)


def cut():
    """The mark without the name under it and without the grey wall behind it. Its dark outline is closed, so all that a
    flood from the corners reaches is the wall."""
    logo = Image.open(HERE / "logo-original.png").convert("RGB").crop((180, 110, 840, 800))
    # Larger first, so that the new edge is smoother than the pixels of the picture.
    big = logo.resize((logo.width * 2, logo.height * 2), Image.LANCZOS)
    dark = big.convert("L").filter(ImageFilter.GaussianBlur(1.5)).point(lambda v: 0 if v < 58 else 255)
    for corner in ((0, 0), (big.width - 1, 0), (0, big.height - 1), (big.width - 1, big.height - 1), (big.width // 2, 0)):
        if dark.getpixel(corner) == 255:
            ImageDraw.floodfill(dark, corner, 128)
    inside = dark.point(lambda v: 0 if v == 128 else 255)
    inside = inside.filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.6))
    # The rim takes the colour of the outline, so nothing of the wall shines through.
    rim = ImageChops.invert(inside.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.5)))
    big = Image.composite(Image.new("RGB", big.size, NAVY), big, rim)
    big.putalpha(inside)
    return big.crop(inside.point(lambda a: 255 if a > 8 else 0).getbbox())


def main():
    mark = cut()
    side = max(mark.size)
    square = Image.new("RGBA", (side, side))
    square.paste(mark, ((side - mark.width) // 2, (side - mark.height) // 2))

    def icon(size, fill=1.0):
        inner = round(size * fill)
        out = Image.new("RGBA", (size, size))
        out.alpha_composite(square.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2,) * 2)
        return out

    icon(1024).save(HERE / "mark.png")
    icon(256).save(HERE / "icon-256.png")
    icon(256).save(HERE / "icon.ico", sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
    parts = b""
    for tag, size in ((b"ic11", 32), (b"ic12", 64), (b"ic07", 128), (b"ic08", 256), (b"ic09", 512), (b"ic10", 1024)):
        data = io.BytesIO()
        icon(size, 0.86).save(data, "PNG")
        parts += tag + struct.pack(">I", len(data.getvalue()) + 8) + data.getvalue()
    (HERE / "icon.icns").write_bytes(b"icns" + struct.pack(">I", len(parts) + 8) + parts)
    icon(224).save(HERE.parent / "ui/logo.png")
    # The pictures of the Windows setup program, which knows no transparency.
    for name, size, part in (("wizard", (328, 628), 250), ("wizard-small", (110, 110), 96)):
        picture = Image.new("RGBA", size, "#f1f5fe" if part > 100 else "#ffffff")
        picture.alpha_composite(icon(part), ((size[0] - part) // 2, (size[1] - part) // 2))
        picture.convert("RGB").save(HERE / f"{name}.bmp")


if __name__ == "__main__":
    main()
