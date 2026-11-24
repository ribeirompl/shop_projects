"""prepare_assets.py — derive build inputs in assets/ from the originals in LOGOS/.

    python prep/prepare_assets.py

Run once when an original changes; the outputs in assets/ are what build.js
reads. Needs Pillow (pip install pillow). Not part of `npm run build` because
the originals are huge and change almost never.

  · LOGOS/OK-FOODS.png             → assets/ok-logo.png
  · LOGOS/OK-LIQUOR-LOGO-R.jpg     → assets/ok-liquor-logo.png
      The original sits on opaque white. White is turned into transparency
      ("colour to alpha") so the logo can sit on a tinted panel without a white
      box, and anti-aliased edges stay smooth instead of haloing.

  · LOGOS/woolandmore/header.svg   → assets/wool-mark.svg
      The vector logo, minus its blue background panel and the "Blomtuin" /
      "and" <text> (set live in the page so they use the embedded fonts).
      Fills become classes so CSS can recolour it for the greyscale build.

  · LOGOS/woolandmore/TemplateSign.png → assets/brand-*.png
      The four yarn-brand logos from the sign's footer, blue keyed out.

  · stock photos                  → assets/photos/*.jpg
      Resized to at most PHOTO_MAX px on the long side (≈300 dpi at A5) and
      re-encoded, so the single-file output stays a sensible size.
"""

import re
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT   = Path(__file__).resolve().parent.parent
LOGOS  = ROOT / 'LOGOS'
ASSETS = ROOT / 'assets'
PHOTO_MAX = 2480
WOOL_VIEWBOX = '20 25 1040 185'


def ok_logos():
    white_to_alpha(LOGOS / 'OK-FOODS.png', ASSETS / 'ok-logo.png')
    # The generic OK Liquor logo, not the "BLOMTUIN" one: the address is
    # already on every advert, and the name would be unreadably small.
    white_to_alpha(LOGOS / 'OK-LIQUOR-LOGO-R.jpg', ASSETS / 'ok-liquor-logo.png')


def white_to_alpha(src, dst):
    im = Image.open(src).convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            # Colour-to-alpha against white: the smallest alpha that still
            # reproduces the pixel when composited over white.
            a = max(255 - r, 255 - g, 255 - b)
            if a == 0:
                px[x, y] = (0, 0, 0, 0)
                continue
            un = lambda c: max(0, min(255, round(255 - (255 - c) * 255 / a)))
            px[x, y] = (un(r), un(g), un(b), a)
    im = im.crop(im.getbbox())
    im.save(dst, optimize=True)
    print(dst.name, im.size)


def wool_mark():
    svg = (LOGOS / 'woolandmore' / 'header.svg').read_text(encoding='utf8')
    # Strip Inkscape metadata and the two blue background paths.
    svg = re.sub(r'<metadata.*?</metadata>', '', svg, flags=re.S)
    svg = re.sub(r'<sodipodi:namedview.*?/>', '', svg, flags=re.S)
    svg = re.sub(r'<path\s+d="[^"]*"\s+style="fill:#1b9ed2[^"]*"\s+id="path1[46]"\s*/>', '', svg)
    svg = re.sub(r'<text.*?</text>', '', svg, flags=re.S)
    svg = svg.replace('style="fill:#fefefe;fill-opacity:1;fill-rule:nonzero;stroke:none"', 'class="wm-word"')
    svg = svg.replace('style="fill:#fc8df8;fill-opacity:1;fill-rule:evenodd;stroke:none"', 'class="wm-ball" fill-rule="evenodd"')
    svg = re.sub(r'\s(?:sodipodi|inkscape):[\w-]+="[^"]*"', '', svg)
    svg = re.sub(r'\sxmlns:(?:dc|cc|rdf|svg|sodipodi|inkscape)="[^"]*"', '', svg)
    svg = re.sub(r'<\?xml[^>]*\?>\s*', '', svg)
    svg = svg.replace('<svg', '<svg class="wm-mark"', 1)
    # Size comes from CSS, not the file; crop to the artwork.
    svg = re.sub(r'\s(?:width|height)="[\d.]+"', '', svg, count=2)
    svg = svg.replace('viewBox="0 0 1076.9801 223.22002"', 'viewBox="%s"' % WOOL_VIEWBOX)
    # "and" goes back in as live text so it renders in the embedded Sanseriffic.
    svg = svg.replace('</svg>', '<text class="wm-word wm-and" x="587.5" y="151.3" font-size="66.9">and</text></svg>')
    if '#1b9ed2' in svg or svg.count('<text') != 1:
        sys.exit('wool-mark: background or text survived the strip')
    (ASSETS / 'wool-mark.svg').write_text(svg, encoding='utf8')
    print('wool-mark.svg', len(svg), 'bytes')


BRANDS = {  # x-ranges (px) of each yarn brand along the strip of TemplateSign.png
    'mirage':  (270, 1400),
    'elle':    (1540, 2160),
    'charity': (2300, 3460),
    'puregold': (3600, 4440),
}

def yarn_brands():
    """Cut the four yarn-brand logos out of the blue footer of TemplateSign.png
    and key the blue out to transparency.

    Only blue *connected to the outside* is keyed: Elle's lettering is the
    same blue as the sign, but sits inside its white outline, so a flood fill
    from the edge never reaches it. A plain colour key erases the logo."""
    sign = Image.open(LOGOS / 'woolandmore' / 'TemplateSign.png').convert('RGBA')
    for name, (x0, x1) in BRANDS.items():
        # Each crop lies wholly inside the blue footer, so its corner is
        # background — the strip's own corner is the white page margin.
        im = key_out(sign.crop((x0, 5880, x1, 6370)), (27, 158, 210))
        im = im.crop(im.getbbox())
        im.thumbnail((900, 900), Image.LANCZOS)
        im.save(ASSETS / f'brand-{name}.png', optimize=True)
        print(f'brand-{name}.png', im.size)


def key_out(im, key):
    px = im.load()
    dist = Image.new('L', im.size)
    dp = dist.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            dp[x, y] = min(255, round(((r - key[0]) ** 2 + (g - key[1]) ** 2 + (b - key[2]) ** 2) ** 0.5))
    outside = dist.point(lambda d: 255 if d < 90 else 0)
    ImageDraw.floodfill(outside, (0, 0), 128)
    outside = outside.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(5))
    op = outside.load()
    for y in range(im.height):
        for x in range(im.width):
            if op[x, y]:
                r, g, b, _ = px[x, y]
                px[x, y] = (r, g, b, max(0, min(255, round((dp[x, y] - 30) * 255 / 90))))
    return im


def photos(src_dir):
    out = ASSETS / 'photos'
    out.mkdir(exist_ok=True)
    for p in sorted(Path(src_dir).glob('*.jpg')):
        im = Image.open(p).convert('RGB')
        im.thumbnail((PHOTO_MAX, PHOTO_MAX), Image.LANCZOS)
        im.save(out / p.name, quality=84, optimize=True, progressive=True)
        print('photos/' + p.name, im.size)


if __name__ == '__main__':
    ok_logos()
    wool_mark()
    yarn_brands()
    if len(sys.argv) > 1:
        photos(sys.argv[1])
