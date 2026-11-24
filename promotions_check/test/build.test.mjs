import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forScriptTag, offlineComplaint, parseComplaint } from '../build.js';

test('guards catch network references and broken scripts', () => {
  assert.match(offlineComplaint('<script src="https://cdn.example/x.js"></script>'), /remote/);
  assert.match(offlineComplaint('<script src="app.js"></script>'), /external <script src>/);
  assert.match(offlineComplaint('<link rel="stylesheet" href="app.css">'), /stylesheet/);
  assert.match(offlineComplaint('<img src=https://x.example/a.png>'), /remote/);
  assert.match(offlineComplaint('<link rel="icon" href="//cdn.example/i.png">'), /remote/);
  assert.match(offlineComplaint('<style>@import url(https://fonts.example/f.css);</style>'), /remote CSS/);
  assert.match(offlineComplaint('<style>a{background:url("//x.example/a.png")}</style>'), /remote CSS/);
  assert.equal(forScriptTag('"</SCRIPT>"'), '"<\\/SCRIPT>"');
  assert.equal(offlineComplaint('<script>var a=1</script>'), null);
  assert.match(parseComplaint('<script>var = ;</script>'), /does not parse/);
  assert.equal(parseComplaint('<script>var a=1</script>'), null);
  assert.equal(forScriptTag('"</script>"'), '"<\\/script>"');
});

test('the committed build passes its own guards', () => {
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'promotions-check.html');
  const html = fs.readFileSync(out, 'utf8');
  assert.equal(offlineComplaint(html), null);
  assert.equal(parseComplaint(html), null);
});
