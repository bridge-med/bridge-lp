import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readData, renderCatalog, applyStatic, START, END } from '../products-static.mjs';

const page = (list = '') => `<div id="catalog">${START}\n${list}\n${END}</div>
<script>
  const USES = [
    { id: 'work', t: '業務を楽にする', s: '業務', p: '説明' },
    { id: 'none', t: '空の用途', s: '空', p: '説明' },
  ];
  const PRODUCTS = [
    { id: 'a', use: 'work', kind: 'app', t: '一行 <b>', name: '道具A', en: 'A', for: '誰かに', img: 'a.png', href: '../a/index.html', cta: '開く', facts: ['無料', '登録不要'] },
    { id: 'b', use: 'work', kind: 'dist', status: 'paused', t: '外の配布', name: '道具B', img: 'b.png', href: 'https://example.com/b/', ext: true, cta: '配布ページへ', facts: [] },
  ];
  const STATUS = { paused: '更新休止', lab: '試作' };
</script>`;

test('静的な一覧: PRODUCTS の全件が、用途ごとに、名前と行き先つきで出る。空の用途は出さない', () => {
  const html = renderCatalog(readData(page()));
  assert.equal((html.match(/<a class="item"/g) || []).length, 2);
  assert.match(html, /<section class="sec cat-sec" id="work" data-use="work" aria-labelledby="cat-work">/);
  assert.ok(!html.includes('id="none"'));
  assert.match(html, /<span class="n">2点<\/span>/);
  assert.match(html, /<a class="item" href="\.\.\/a\/index\.html" data-use="work">/);
  assert.match(html, /href="https:\/\/example\.com\/b\/" data-use="work" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /道具B<small>外部サイト<\/small><span class="chip">更新休止<\/span>/);
  assert.match(html, /一行 &lt;b&gt;/, '文字は逃がす');
  assert.match(html, /src="\.\.\/images\/products\/thumbs\/a\.webp"/);
});

test('静的な一覧: 印の間だけを書き換え、二度目は変わらない。印がなければ投げる', () => {
  const once = applyStatic(page('<p>古い中身</p>'));
  assert.ok(!once.includes('古い中身'));
  assert.equal(applyStatic(once), once);
  assert.ok(once.startsWith(`<div id="catalog">${START}\n<section`));
  assert.throws(() => applyStatic(page().replace(END, '')));
});

test('静的な一覧: 実物の products/index.html が PRODUCTS と同じ(ずれたら node scripts/products-static.mjs)', () => {
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'products', 'index.html'), 'utf8');
  assert.equal(applyStatic(html), html);
  const { PRODUCTS } = readData(html);
  const inside = html.slice(html.indexOf(START), html.indexOf(END));
  assert.equal((inside.match(/<a class="item"/g) || []).length, PRODUCTS.length);
});
