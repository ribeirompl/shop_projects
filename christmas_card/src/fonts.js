/* ==========================================================================
   fonts.js — the typefaces on offer, and where build.js finds them.
   --------------------------------------------------------------------------
   Every face is an open-licence (OFL) font from an @fontsource package. The
   build embeds the listed files into the output, so the card looks the same
   on any PC and needs no internet. To offer a new face: `npm i -D
   @fontsource/<name>`, add an entry here, rebuild.

     headline   fonts for the front-cover greeting and the highlighted words
                in the message
     body       fonts for the plain message text

   `files` are the @fontsource file stems; build.js reads
   node_modules/<pkg>/files/<stem>.woff2 and declares it with the weight and
   style encoded in the stem (…-700-italic → 700, italic).
   ========================================================================== */

export const HEADLINE_FONTS = [
  { family: 'Great Vibes',            pkg: '@fontsource/great-vibes',            files: ['great-vibes-latin-400-normal'],            note: 'flowing script' },
  { family: 'Parisienne',             pkg: '@fontsource/parisienne',             files: ['parisienne-latin-400-normal'],             note: 'elegant script' },
  { family: 'Dancing Script',         pkg: '@fontsource/dancing-script',         files: ['dancing-script-latin-700-normal'],         note: 'bold, friendly script' },
  { family: 'Mountains of Christmas', pkg: '@fontsource/mountains-of-christmas', files: ['mountains-of-christmas-latin-700-normal'], note: 'playful' },
  { family: 'Playfair Display',       pkg: '@fontsource/playfair-display',       files: ['playfair-display-latin-700-italic', 'playfair-display-latin-900-normal'], note: 'classic serif' },
  { family: 'Cinzel',                 pkg: '@fontsource/cinzel',                 files: ['cinzel-latin-700-normal'],                 note: 'engraved capitals' }
];

export const BODY_FONTS = [
  { family: 'Lato',               pkg: '@fontsource/lato',               files: ['lato-latin-400-normal', 'lato-latin-400-italic', 'lato-latin-700-normal'], note: 'clean sans (closest to past cards)' },
  { family: 'Cormorant Garamond', pkg: '@fontsource/cormorant-garamond', files: ['cormorant-garamond-latin-500-normal', 'cormorant-garamond-latin-500-italic', 'cormorant-garamond-latin-700-normal'], note: 'elegant serif' },
  { family: 'Playfair Display',   pkg: '@fontsource/playfair-display',   files: ['playfair-display-latin-400-normal', 'playfair-display-latin-400-italic'], note: 'classic serif' }
];

/* Weight each headline face is drawn at — the one weight it ships with. */
export function headlineWeight(family){
  const f = HEADLINE_FONTS.find(x => x.family === family);
  const stem = f ? f.files[0] : '';
  return (stem.match(/-(\d{3})-/) || [, '400'])[1];
}
export function headlineStyle(family){
  const f = HEADLINE_FONTS.find(x => x.family === family);
  return f && /-italic$/.test(f.files[0]) ? 'italic' : 'normal';
}

/* Script faces are drawn bigger and tighter than book faces to look the same
   size; designs multiply their size by this. */
export const SCRIPT_FACES = new Set(['Great Vibes', 'Parisienne', 'Dancing Script']);

/* Font stack for CSS: the embedded face, then a safety net. */
export const stack = (family, kind) =>
  `'${family}', ${kind === 'body' ? "Tahoma, 'Segoe UI', sans-serif" : "'Segoe Script', Georgia, serif"}`;

export function faceDescriptors(stem){
  const m = stem.match(/-(\d{3})-(normal|italic)$/);
  return { weight: m ? m[1] : '400', style: m ? m[2] : 'normal' };
}
