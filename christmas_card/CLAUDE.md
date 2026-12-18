# christmas_card

`npm run build` → `build/christmas-card.html`. Edit `src/`, never `build/`.
`npm test` covers geometry, markup, state, fitting, every design × palette ×
font through `render.js`, and the build guards. See `README.md` for the files.

esbuild and the `@fontsource/*` packages are build-time dependencies. The build
inlines the bundle and base64-embeds every face listed in `src/fonts.js`.
`build.js` refuses to write output that contains a remote `src`/`href`/`url()`,
an `@import`, a stylesheet link or a leftover `<!--INLINE:` placeholder, or
whose inlined script doesn't parse.

## Things that will bite you

- **The long-edge flip decides the layout.** Page 2 is page 1 mirrored
  left↔right, so the message goes on page 2's *right* half, behind the back
  cover. `test/geometry` pins this. Don't "fix" it to sit behind the front.
- **Millimetres live in `geometry.js` only.** Designs draw in panel mm (105 ×
  148.5) and keep every mark inside `SAFE`. That border lets `@page { margin:
  0 }` work: nothing reaches the strip printers can't print, and a zero page
  margin is also what stops Chrome stamping a date, title and path on the sheet.
- **Colour is SVG fill/stroke, never a CSS background.** The print dialog's
  "Background graphics" box is off by default and drops backgrounds.
  `.sheet`'s white background is for the screen only.
- **Gradient and clip ids go through `uid()`.** Each panel is drawn twice per
  sheet and again in the thumbnails. A repeated id resolves to whichever copy
  comes first in the document.
- **Designs never set a font size.** They return text boxes with
  `maxPt`/`minPt`, and `fit.js` binary-searches the largest size that fits. It
  measures with `offsetWidth`/`offsetHeight`, which ignore the preview's
  `transform: scale`, so a size fitted on screen also fits on paper.
- **`#print-root` is rendered separately, never cloned from the preview.**
  Cloning repeats every gradient id, and `url(#id)` then resolves to the
  hidden preview's copy, so baubles print with no ball. It is redrawn and
  fitted off-screen on every render, so Ctrl+P works without a hook.
- **Typed line breaks are kept** in the message (`nowrap`). The box falls back
  to wrapping only when keeping them would push the text below `wrapBelow` pt.
  `.hl` phrases never break internally.
- **Procedural art is seeded.** Every random choice in a design comes from
  `ctx.rng(salt)`. Never call `Math.random()` in `src/art`, or the preview,
  the print and next year's reload stop matching.
- **Design and option ids are saved** (localStorage `christmas-card.v1`, and
  the print history in `christmas-card.history.v1`). Renaming an id silently
  resets people's choice to the default. `normaliseState` drops unknown values.
- The URL hash overrides state (`#front=night&palette=nordic&seed=7`). It is
  handy for rendering one combination headlessly when checking artwork.
- `reference/` holds past cards and downloaded clipart. It is gitignored:
  the clipart licences are unknown, and nothing in it is a build input.
