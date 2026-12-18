# Christmas card

Design the shop's yearly Christmas card and print it: two A5 cards on one A4
sheet, printed double-sided, cut across the middle and folded in half to A6.
Replaces the yearly Microsoft Publisher file (`reference/20xxCard.pub`, kept
on disk but not in git).

## Using it

Open **`build/christmas-card.html`** in any browser. That one file is the whole
program. It needs no internet and works off a USB stick.

- **Year**: the year the card wishes for. It fills in automatically: from
  October on, it's next year.
- **Front cover**: pick one of eight drawn designs (wreath, baubles, tree, big
  lettering, night sleigh ride, holly corners, snowflakes, gift ribbon), then
  type the greeting and an optional line under it.
- **Inside message**: type it as it should read. `*words*` turn into the
  first highlight colour (red script on the traditional colours), and
  `_words_` turn into the second (green). `{year}` becomes the year. Lines
  break where you typed them, and the text shrinks to fit.
- **Border, colours, lettering, back cover, inside left**: mix and match.
  Every design works with every colour scheme and typeface.
- **🎲 Surprise me** picks a new front, border, colours, lettering and back.
  It avoids last year's card, so the card changes every year without hunting
  for clipart. **↻ Shuffle details** keeps the design and redraws its details
  (where the leaves fall, how long each bauble string is, where the
  snowflakes go) until you like it.
- **Past years**: each time you print, the settings are remembered (in this
  browser, on this PC) and listed with a **Load** button.

Your settings are saved in the browser, so closing the tab does not lose them.

### Printing

Press **Print / Save as PDF**. In the print dialog:

- **Two-sided**, **flip on long edge**
- Scale **Default / 100%** (not "Fit to printable area")
- To keep a PDF, choose **Save as PDF** as the printer.

Page 1 is the outside (back cover | front cover) and page 2 the inside
(blank or a motif | the message). Flipping on the long edge puts the message
behind the back cover, which is where it belongs when the card is opened. With
no duplex printer, print page 1, put the sheet back in printed side down with
the same edge leading, and print page 2.

Cut across the middle of the sheet, then fold each half down the centre. Tick
**Cut & fold marks** to get small guide ticks in the margin. All artwork stays
7 mm inside every edge, so a slightly crooked cut or a printer that shifts the
back side a little does not show.

## Changing it

```
npm install
npm run build     # → build/christmas-card.html (commit it with the source change)
npm test
```

```
src/geometry.js     the sheet in mm: panels, fold, cut, safe border, marks
src/palettes.js     colour schemes (each design asks for colours by role)
src/fonts.js        typefaces on offer; the build embeds them from @fontsource
src/art/shapes.js   drawing kit: leaves, holly, pine, baubles, bows, stars, snowflakes
src/art/sleigh.js   the sleigh-and-reindeer silhouette
src/art/fronts.js   front-cover designs
src/art/borders.js  borders round the inside message
src/art/motifs.js   small motifs for the back cover and inside left
src/message.js      the *highlight* / _highlight_ / {year} markup
src/state.js        what a card is as data: defaults, loading, Surprise me
src/render.js       settings → panel and sheet HTML (pure)
src/fit.js          shrink-to-fit for every text box
src/app.js          the editor
```

To add a front design, write a `draw(ctx)` in `fronts.js` that returns
`{ svg, texts }` and add it to `FRONTS`. It then works with every palette and
typeface and appears in the picker.
