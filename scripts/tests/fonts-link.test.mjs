/* ブランドの面の書体の読み込み(docs/design-system.md §1 Typography「書体の読み込み」)。
   Noto Sans JP を太さの範囲(wght@400..900)で読むページでは、CSS に書いた太さがそのまま出る。
   太さを1つずつ並べていた頃は 600 が 700 に寄って出ていたので、--sans に 600・800 を書き足すと、そこだけ細く出る。
   明朝(Shippori Mincho B1)は使うページだけが読む。明朝を使うのに読んでいないと、端末の明朝で出る。
   どちらも見た目が黙って変わるので、ここで止める(2026-12-27。Google Fonts の CSS は 1 ページ 243KB → 31〜61KB) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const SHARED = { 'shared/bridge.css': /shared\/bridge\.css/, 'shared/subpage.css': /shared\/subpage\.css/, 'shared/hub.css': /shared\/hub\.css/, 'products/guide/guide.css': /guide\.css/ };
const LINK = /fonts\.googleapis\.com\/css2\?([^"']+)/;
const RANGE = /family=Noto\+Sans\+JP:wght@\d+\.\.\d+/;
// --sans(Noto Sans JP)に 600・800 を書いている所
const ODD = /font:\s*(?:600|800)\s[^;}]*var\(--sans(?:-jp)?\)|font-weight:\s*(?:600|800)\b(?![^{}]*var\(--(?:mincho|serif-jp|serif-en|en|sans-en)\))/g;
const oddSans = (css) => [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
  if (/var\(--(?:mincho|serif-jp|serif-en|en|sans-en)\)/.test(body) && !/var\(--sans(?:-jp)?\)/.test(body)) return [];
  return (body.match(ODD) || []).map((m) => `${sel.trim().slice(0, 40)} { ${m} }`);
});
// 明朝で組む所(クラスの規則は共通の CSS にあるので、ページの中ではクラスと変数の両方を見る)
const MINCHO_CSS = /var\(--(?:mincho|serif-jp|serif-en)\)/;
const MINCHO_CLASS = /class="[^"]*(?<![\w-])stmt(?![\w-])/;

const pages = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '*.html'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\0').filter((f) => f && !/^(proto|mobile|daily-app)\//.test(f))
  .map((f) => ({ f, s: read(f) })).filter(({ s }) => RANGE.test((s.match(LINK) || [])[1] || ''));

test('見つけ方: --sans の 600・800 だけを数える', () => {
  assert.deepEqual(oddSans('.a{font:600 11px/1 var(--sans)}.b{font:600 11px/1 var(--en)}.c{font-family:var(--mincho);font-weight:600}.d{font:700 11px/1 var(--sans)}').length, 1);
  assert.deepEqual(oddSans('.a{font-weight:800;font-size:12px}').length, 1);
  assert.deepEqual(oddSans('.a{font:800 10px/1 var(--sans-en)}.b{font:600 13px/1.9 var(--serif-jp)}'), []);
});

test('範囲で読むページがある(見つけ方が空振りしていない)', () => {
  assert.ok(pages.length >= 40, `範囲で読むページ ${pages.length}`);
});

test('範囲で読むページと、その共通の CSS は、--sans に 600・800 を書かない', () => {
  const used = new Set();
  const bad = [];
  for (const { f, s } of pages) {
    for (const [css, re] of Object.entries(SHARED)) if (re.test(s)) used.add(css);
    for (const style of s.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []) bad.push(...oddSans(style).map((m) => `${f}: ${m}`));
  }
  for (const css of used) bad.push(...oddSans(read(css)).map((m) => `${css}: ${m}`));
  assert.deepEqual(bad, []);
});

test('明朝で組むページは、明朝を読んでいる', () => {
  const bad = [];
  for (const { f, s } of pages) {
    const link = s.match(LINK)[1];
    const own = (s.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('');
    // subpage.css は看板と強調(.nav-logo・.em)を明朝で組むので、読むページはいつも明朝が要る
    const needs = MINCHO_CSS.test(own) || MINCHO_CLASS.test(s) || SHARED['shared/subpage.css'].test(s);
    if (needs && !/family=Shippori\+Mincho\+B1/.test(link)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});
