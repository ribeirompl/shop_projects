/* ==========================================================================
   search.js — the filter box. Pure, so it can be tested.

     searchRows(rows, columns, query) → { rows, fuzzy }

   · Word order doesn't matter: the query is split into words and EVERY word
     must appear somewhere in the row (any column). "white sugar" finds
     "OK SUGAR WHITE 2 kg".
   · Each word is first looked for as plain text (so "sug" finds SUGAR, and
     "74.99" finds the price). Only a word found nowhere in the row is then
     tried with a typo allowance: Damerau–Levenshtein distance ≤ 1 for 4–7
     letters, ≤ 2 for 8+, against the row's words (or the start of them).
     "suger" → SUGAR, "chocalate" → CHOCOLATE, "sguar" → SUGAR.
   · Numbers are never fuzzy: one digit off is a different barcode or price.
     A query of only digits and spaces is a barcode typed with its groups
     ("3046 9200 2978 0") and is matched with the spaces removed.
   · `fuzzy` says whether any row needed the typo allowance, so the screen
     can say so — a near match must never pass for an exact one.

   Each table's rows are indexed once (lower-cased text + word list), cached
   on the rows array.
   ========================================================================== */

const index = new WeakMap();          /* rows array → per-row { text, words } */

function indexOf(rows, columns){
  let idx = index.get(rows);
  if (idx && idx.columns === columns) return idx;
  idx = { columns, rows: rows.map(r => {
    const text = columns.map(c => String(r[c] ?? '')).join(' \u0001 ').toLowerCase();
    return { text, words: [...new Set(text.split(/[^a-z0-9.%&']+/).filter(w => w.length >= 2))] };
  }) };
  /* every distinct word in the table: typo matching is worked out once per
     query word against this, not once per row */
  idx.vocab = [...new Set(idx.rows.flatMap(r => r.words))];
  index.set(rows, idx);
  return idx;
}

/* Optimal-string-alignment distance (Damerau–Levenshtein with adjacent
   swaps), giving up early once it exceeds `max`. */
export function editDistance(a, b, max = Infinity){
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length, n = b.length;
  let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++){
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++){
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur[j] = d;
      if (d < rowMin) rowMin = d;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}

export const typoAllowance = word => /\d/.test(word) || word.length < 4 ? 0 : word.length < 8 ? 1 : 2;

/* The table's words within the allowance of `word` — whole, or their start
   (so a partly typed word with a typo still finds it: "chocal" → CHOCOLATE). */
function nearWords(word, vocab, max){
  const near = new Set();
  for (const w of vocab){
    if (/\d/.test(w)) continue;                       /* numbers are never near-matched */
    if (editDistance(word, w, max) <= max ||
        (w.length > word.length && editDistance(word, w.slice(0, word.length), max) <= max)) near.add(w);
  }
  return near;
}

export function parseQuery(query){
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  if (/^[\d\s]+$/.test(q)) return [q.replace(/\s+/g, '')];       /* a grouped barcode */
  return q.split(/\s+/);
}

export function searchRows(rows, columns, query){
  const words = parseQuery(query);
  if (!words.length) return { rows, fuzzy: false };
  const idx = indexOf(rows, columns);
  const near = new Map();                             /* query word → its near words, worked out on first need */
  const nearOf = w => near.get(w) ?? near.set(w, nearWords(w, idx.vocab, typoAllowance(w))).get(w);
  const out = [];
  let fuzzy = false;
  idx.rows.forEach((r, i) => {
    let usedFuzzy = false;
    for (const w of words){
      if (r.text.includes(w)) continue;
      if (typoAllowance(w)){
        const n = nearOf(w);
        if (n.size && r.words.some(x => n.has(x))){ usedFuzzy = true; continue; }
      }
      return;                                         /* this word is nowhere in the row */
    }
    if (usedFuzzy) fuzzy = true;
    out.push(rows[i]);
  });
  return { rows: out, fuzzy };
}
