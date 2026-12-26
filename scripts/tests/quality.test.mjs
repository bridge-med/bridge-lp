import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { carries, isFalseSuccess, overlaps } from '../quality/rules.mjs';
import { PRODUCTS, PAGES } from '../quality/products.mjs';

test('保存できないときの成功の知らせを見分ける', () => {
  for (const s of ['診療情報管理士 30分を記録しました', '復元しました', '保存済み', '読み込みが完了']) assert.equal(isFalseSuccess(s), true, s);
  for (const s of ['保存できませんでした。端末の空き容量を確かめてください', '画面には反映しました(未保存)', '記録する', 'コピーしました', 'まだ保存されていません']) assert.equal(isFalseSuccess(s), false, s);
});

test('書いた文が、形を変えて載っていても見分ける', () => {
  const mark = 'KANARI7Q', text = `架空の記録 ${mark} の続き`;
  for (const [form, sent] of Object.entries({
    そのまま: text,
    URL: `https://a.invalid/?q=${encodeURIComponent(text)}`,
    フォーム: new URLSearchParams({ memo: text }).toString(),
    JSON: JSON.stringify({ log: [{ did: text }] }),
    ...Object.fromEntries([0, 1, 2, 3].map((n) => [`base64(頭に ${n} 字)`, Buffer.from('x'.repeat(n) + text).toString('base64')])),
  })) assert.ok(carries(sent, mark), form);
  for (const sent of ['', 'https://a.invalid/count?p=/keiji/&t=掲示じたく', 'KANARI', Buffer.from('架空の別の文').toString('base64')]) assert.ok(!carries(sent, mark), sent);
});

test('重なりを見分ける', () => {
  const a = { x: 0, y: 0, w: 100, h: 40 };
  assert.equal(overlaps(a, { x: 0, y: 20, w: 50, h: 40 }), true);
  assert.equal(overlaps(a, { x: 0, y: 40, w: 50, h: 40 }), false);
  assert.equal(overlaps(a, { x: 0, y: 20, w: 0, h: 40 }), false);
});

test('製品の一覧に、公開中の一覧(products/index.html)の全件がある', () => {
  const html = readFileSync(new URL('../../products/index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/^\s*\{ id: '([^']+)', use:/gm)].map((m) => m[1]);
  assert.ok(ids.length > 20);
  assert.deepEqual(ids.filter((id) => !PRODUCTS.some((p) => p.id === id)), []);
  assert.deepEqual(PRODUCTS.map((p) => p.id).filter((id) => !ids.includes(id)), []);
});

test('一覧の場所が実在する', () => {
  for (const p of [...PRODUCTS.map((x) => x.path).filter(Boolean), ...PAGES]) assert.ok(existsSync(new URL(`../..${p}index.html`, import.meta.url)), p);
});
