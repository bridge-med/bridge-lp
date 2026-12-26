import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { missing, townChars } from '../town-font.mjs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

test('町の書体: 町で使う文字が、読み込む文字(text=)にすべて入っている(足りなければ node scripts/town-font.mjs)', () => {
  assert.ok([...townChars()].length > 300);
  assert.deepEqual(missing(html), []);
});

test('トップ: 見た目を決める refined・town-direct は、JS がなくても効くよう html に書く', () => {
  assert.match(html, /<html lang="ja" class="refined town-direct">/);
});

test('トップ: 「いま必要なものから」の行き先は、JS がなくても開ける頁', () => {
  const links = [...html.matchAll(/<a href="([^"]+)" data-town="(\w+)">/g)];
  assert.equal(links.length, 6);
  for (const [, href, id] of links) assert.doesNotMatch(href, /^#/, id);
});
