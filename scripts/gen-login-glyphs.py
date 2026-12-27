#!/usr/bin/env python3
import pathlib
import subprocess
import unicodedata

from PIL import Image, ImageDraw, ImageFont

root = pathlib.Path(__file__).resolve().parent.parent / "login/internal"
WIDTH, PAD = 1024, 2


def font(name, size):
    file, index = subprocess.run(["fc-match", "-f", "%{file}\t%{index}", name], capture_output=True, text=True, check=True).stdout.split("\t")
    return ImageFont.truetype(file, size, index=int(index) & 0xFFFF)


vietnamese = "ăâđêôơưĂÂĐÊÔƠƯ" + "".join(
    unicodedata.normalize("NFC", base + mark) for base in "aăâeêioôơuưyAĂÂEÊIOÔƠUƯY" for mark in "\u0300\u0301\u0309\u0303\u0323")
used = set((root / "rescue/words.go").read_text()) | set(vietnamese) | {chr(c) for c in range(0x20, 0x7F)} | set("•…·—–“”‘’←→↑↓⇪")
used |= {chr(c) for c in range(0xA1, 0x180) if c != 0xAD}
used = sorted(c for c in used if c.isprintable() and c not in "\n\t⇪")

cells, index = [], []
for size in (18, 30):
    latin, wide = font("Noto Sans:style=Regular", size), font("Noto Sans CJK SC:style=Regular", size)
    height = round(size * 1.4)
    for c in used:
        f = wide if ord(c) >= 0x2190 else latin
        step = round(f.getlength(c))
        cell = Image.new("L", (step + 2 * PAD, height))
        ImageDraw.Draw(cell).text((PAD, round(size * 1.08)), c, 255, font=f, anchor="ls")
        cells.append((size, c, step, cell))

x = y = row = 0
places = []
for size, c, step, cell in cells:
    if x + cell.width > WIDTH or (row and cell.height != row):
        x, y = 0, y + row
    row = cell.height
    places.append((x, y, cell))
    index.append(f"{size} {ord(c)} {x} {y} {step}")
    x += cell.width
sheet = Image.new("L", (WIDTH, y + row))
for x, y, cell in places:
    sheet.paste(cell, (x, y))
sheet = sheet.quantize(16)
sheet.save(root / "face/glyphs.png", optimize=True)
(root / "face/glyphs.txt").write_text("\n".join(index) + "\n")
print(len(cells), "glyphs", sheet.size)
