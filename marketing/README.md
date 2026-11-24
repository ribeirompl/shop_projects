# marketing

A5 print adverts for **OK Foods Blomtuin** and **Wool and More**, the shop
around the corner. Each design comes out as a print-ready PDF in colour and in
greyscale.

Unlike the other projects, the PDFs are **not committed** (they are large and
binary, and nobody needs them straight from the repo): run the build to get them.

| PDF in `build/` | What it is |
|---|---|
| `okfoods-colour.pdf` / `okfoods-grey.pdf` | Full-page OK Foods advert |
| `woolandmore-colour.pdf` / `woolandmore-grey.pdf` | Full-page Wool and More advert |
| `combined-colour.pdf` / `combined-grey.pdf` | OK Foods top half, Wool and More bottom half |

Print at **actual size** on A5 (or A4 with "fit to page" off and A5 chosen as
the paper size). The greyscale PDFs are tuned for a black-and-white printer:
the brand red/blue become near-black panels so white text stays legible, rather
than letting the printer turn red and green into the same grey.

## Changing the wording

Every fact and line of copy (address, phone numbers, hours, headlines,
lists) lives in **`src/content.json`**. Edit it and rebuild. A `\n`
inside a string forces a line break.

## Changing the design

- `src/pages/*.html` — one file per advert. `{{ok.phone}}` pulls from
  `content.json`; `{{img:photos/x.jpg}}`, `{{svg:wool-mark}}`, `{{qr:ok.maps}}`
  and `{{> partial}}` are filled in by the build.
- `src/flyer.css` — all styling. The **first block is the geometry in mm**
  (the bands of each layout, top to bottom); the second is the colour palette,
  with the greyscale palette under `[data-mode="grey"]`.

## Building

```
npm install
npm run build              # all six PDFs
npm run build -- combined  # only pages whose name contains "combined"
npm test
```

Needs Chrome or Edge installed (set `CHROME_PATH` if it is somewhere unusual):
the build prints each page with headless Chrome. The build refuses to write a
PDF if any text overflows its box, a placeholder is left unfilled, anything
reaches for the network, or the result is not exactly one A5 page.

## Assets

`assets/` holds build inputs derived from the originals in `LOGOS/` by
`python prep/prepare_assets.py [stock-photo-dir]` (needs Pillow): a transparent
OK Foods logo, the Wool and More logo as a recolourable SVG, the four yarn-brand
logos cut from the template sign, and photos resized for 300 dpi at A5.

The OK Foods photos are the store's own (from its Facebook page); the yarn
photo is from Unsplash (free for commercial use, no attribution needed). See
`assets/photos/SOURCES.md`. Fonts: Montserrat and Barlow Condensed (SIL OFL,
licences alongside), Sanseriffic (from the existing Wool and More logo).
