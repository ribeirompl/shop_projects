/* ==========================================================================
   palettes.js — every colour a card can use.
   --------------------------------------------------------------------------
   Designs never name a colour; they ask the palette for a role. So any
   design works with any palette, and a new palette is one entry here.

     red, green, gold   the three Christmas colours, as this palette sees them
     greens             leaf shades, dark → light, for foliage
     lights             bulb colours for the fairy-light border
     accent1, accent2   the two highlight colours: headline, and the script
                        words in the message (*red* and _green_ by default)
     body               the plain message text
     night              the sky in the night-scene front
     snow               pale fill for snow and snowflakes on white

   Past cards ran red script / green script / gold body text, which is what
   "Traditional" reproduces.
   ========================================================================== */

export const PALETTES = [
  {
    id: 'traditional', name: 'Traditional',
    red: '#c0272d', green: '#1f6b3a', gold: '#c9962b',
    greens: ['#174f2b', '#1f6b3a', '#3d8b4f', '#6aa56b'],
    lights: ['#d62f2f', '#f2b134', '#2f9e4f', '#2f6fd6'],
    accent1: '#c0272d', accent2: '#1f6b3a', body: '#a8771f',
    night: '#1c2f4a', snow: '#dfe8f0'
  },
  {
    id: 'evergreen', name: 'Evergreen & gold',
    red: '#8e1b2c', green: '#1d4d36', gold: '#b8913a',
    greens: ['#12352a', '#1d4d36', '#2f6a4c', '#5b8a68'],
    lights: ['#e3b458', '#f5e1a4', '#e3b458', '#c98d2e'],
    accent1: '#1d4d36', accent2: '#a37b2c', body: '#1d4d36',
    night: '#16342a', snow: '#e8efe6'
  },
  {
    id: 'nordic', name: 'Nordic',
    red: '#c8102e', green: '#2f5d50', gold: '#d2a85a',
    greens: ['#1e3f38', '#2f5d50', '#4d7d6c', '#7fa494'],
    lights: ['#c8102e', '#ffffff', '#1f3a5f', '#d2a85a'],
    accent1: '#1f3a5f', accent2: '#c8102e', body: '#1f3a5f',
    night: '#1f3a5f', snow: '#dbe6f2'
  },
  {
    id: 'berry', name: 'Berry & sage',
    red: '#9c2542', green: '#5f7f5a', gold: '#c9a15a',
    greens: ['#3f5a3c', '#5f7f5a', '#7f9c78', '#a9bf9f'],
    lights: ['#9c2542', '#c9a15a', '#e7b7c3', '#5f7f5a'],
    accent1: '#9c2542', accent2: '#5f7f5a', body: '#5a4446',
    night: '#3b2a3a', snow: '#efe6ea'
  },
  {
    id: 'candy', name: 'Candy cane',
    red: '#d62839', green: '#1f9e89', gold: '#f0b429',
    greens: ['#137565', '#1f9e89', '#4dbfa8', '#8ad8c6'],
    lights: ['#d62839', '#f0b429', '#1f9e89', '#ffffff'],
    accent1: '#d62839', accent2: '#1f9e89', body: '#3a3a3a',
    night: '#203a43', snow: '#e3f2ef'
  },
  {
    id: 'midnight', name: 'Midnight & silver',
    red: '#b22234', green: '#2e5e4e', gold: '#9aa7b8',
    greens: ['#1f4237', '#2e5e4e', '#4a7a69', '#7d9f91'],
    lights: ['#c9d3df', '#9aa7b8', '#e8edf3', '#b22234'],
    accent1: '#14213d', accent2: '#5d7391', body: '#14213d',
    night: '#14213d', snow: '#dde3ec'
  }
];

export const paletteById = id => PALETTES.find(p => p.id === id) || PALETTES[0];

/* Darken or lighten a #rrggbb colour. t in −1…1: negative toward black,
   positive toward white. Used for bauble shading and leaf veins, so a
   palette only has to name its base colours. */
export function shade(hex, t){
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c =>
    Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
  return '#' + ch.map(c => c.toString(16).padStart(2, '0')).join('');
}
