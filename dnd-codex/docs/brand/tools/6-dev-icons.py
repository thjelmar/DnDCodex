# Dev-site icons (T-166): recolors the published live icons in public/ into public-dev/.
# Same artwork; only colors change. Opaque home-screen icons get an amber background;
# transparent tab icons get amber ink (a tab-icon background would bring back Safari's white frame).
# Run from dnd-codex/:  python3 docs/brand/tools/6-dev-icons.py
import os
from PIL import Image

SRC, OUT = 'public', 'public-dev'
LIVE_BG, FG = (0x14, 0x12, 0x1a), (0xec, 0xe9, 0xf1)
DEV_BG = (0xb4, 0x53, 0x09)  # amber, #b45309
# transparent tab icons: file -> dev ink
INKS = {
    'favicon-light': (0xb4, 0x53, 0x09),  # #b45309 on light tab bars
    'favicon-dark': (0xf5, 0x9e, 0x0b),   # #f59e0b on dark tab bars
    'favicon': (0xd9, 0x77, 0x06),        # #d97706, scheme-neutral
}
LIVE_INK_HEX, DEV_INK_HEX = '#8b6cf0', '#d97706'


def rebg(path):
    """Opaque icon: every pixel is a blend of LIVE_BG and FG; keep the blend, swap the background."""
    im = Image.open(os.path.join(SRC, path)).convert('RGB')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b = px[x, y]
            t = sum((c - l) / (f - l) for c, l, f in zip((r, g, b), LIVE_BG, FG)) / 3  # 0 = bg, 1 = fg
            t = min(1.0, max(0.0, t))
            px[x, y] = tuple(round(d + (f - d) * t) for d, f in zip(DEV_BG, FG))
    out = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    im.save(out)


def reink(path, ink):
    """Transparent icon: keep the alpha channel, change the ink color."""
    im = Image.open(os.path.join(SRC, path)).convert('RGBA')
    dev = Image.new('RGBA', im.size, ink + (0,))
    dev.putalpha(im.getchannel('A'))
    out = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    dev.save(out)
    return dev


for p in ('icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'):
    rebg(p)
for stem, ink in INKS.items():
    sizes = (16, 32, 48) if stem == 'favicon' else (16, 32, 48, 96, 192)
    ims = {n: reink(f'{stem}-{n}.png', ink) for n in sizes}
    if stem == 'favicon':
        ims[48].save(os.path.join(OUT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)], append_images=[ims[16], ims[32]])
svg = open(os.path.join(SRC, 'favicon.svg')).read()
assert LIVE_INK_HEX in svg
open(os.path.join(OUT, 'favicon.svg'), 'w').write(svg.replace(LIVE_INK_HEX, DEV_INK_HEX))
print('wrote', OUT)
