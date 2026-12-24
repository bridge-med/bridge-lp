import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readData, renderCatalog, applyStatic, condOf, START, END } from '../products-static.mjs';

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
  const PLAIN = ['無料', '登録不要'];
  const EXTRA = ['スマホ対応'];
</script>`;

test('静的な一覧: PRODUCTS の全件が、用途ごとに、名前と行き先つきで出る。空の用途は出さない', () => {
  const html = renderCatalog(readData(page()));
  assert.equal((html.match(/<a class="item"/g) || []).length, 2);
  assert.match(html, /<section class="sec cat-sec" id="work" data-use="work" aria-labelledby="cat-work">/);
  assert.ok(!html.includes('id="none"'));
  assert.match(html, /<span class="n">2点<\/span>/);
  assert.match(html, /<a class="item" href="\.\.\/a\/index\.html" data-use="work">/);
  assert.match(html, /href="https:\/\/example\.com\/b\/" data-use="work" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /<span class="item-name"><span>道具B<\/span><small>外部サイト<\/small><span class="chip">更新休止<\/span><\/span>/);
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

/* 行には、一覧の先頭の1行(#plainNote)と違う条件だけを出す。省いた条件が、その1行と本当に同じかを配列で確かめる */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const data = readData(read('products/index.html'));
const KINDS = { 費用: /無料|¥|有料/, 登録: /登録|の入力が必要/, 保存: /保存|消える|送信|入力なし/ };

test('条件: どの道具にも、費用・登録・保存の3つが書いてある', () => {
  for (const p of data.PRODUCTS) for (const [k, re] of Object.entries(KINDS)) assert.ok(p.facts.some((f) => re.test(f)), `${p.id}: ${k}の条件がない(${p.facts.join('・')})`);
});

test('条件: 行に何も書いていない道具は、無料・登録不要・端末の中だけに保存、の3つがそろう', () => {
  const note = read('products/index.html').match(/<p class="plain-note" id="plainNote">(.*?)<\/p>/)[1].replace(/<[^>]*>/g, '');
  assert.equal(note, '条件を書いていない道具は、無料・登録不要で、記録は端末の中だけに残ります。');
  const none = data.PRODUCTS.filter((p) => !condOf(p, data).length);
  assert.ok(none.length >= 10, `条件を書いていない道具 ${none.length}点`);
  for (const p of none) for (const f of ['無料', '登録不要', '端末内保存']) assert.ok(p.facts.includes(f), `${p.id} に「${f}」がない`);
});

test('条件: 有料・デモだけ・入力が要る・保存されない・止まっている道具は、行にそう書く', () => {
  const html = renderCatalog(data);
  const row = (id) => html.match(new RegExp(`<div class="it" data-id="${id}">.*`))[0];
  for (const p of data.PRODUCTS) for (const f of p.facts) if (/¥|デモ|入力が必要|保存されない|保存なし|消える|停止|プレビュー|分$/.test(f)) assert.ok(row(p.id).includes(`<li>${f}</li>`), `${p.id}: 「${f}」が行にない`);
  assert.ok(!/<li>(無料|登録不要|端末内保存)<\/li>/.test(html), '28点に同じ条件を並べない');
  assert.ok(!/class="facts"[^>]*><\/ul>/.test(html), '空の条件の一覧を出さない');
});

test('条件: 登録がいらないことは「登録不要」にそろえる(ログイン不要と書き分けない)', () => {
  for (const f of ['products/index.html', 'town/data.js', 'him-quiz/index.html', 'study-board/index.html', 'english-trainer/index.html', 'products/guide/him-quiz/index.html', 'products/guide/study-board/index.html', 'products/guide/english-trainer/index.html'])
    assert.ok(!/ログイン不要/.test(read(f)), f);
});

test('Products の末尾で誘うことと、着いた先で受けていることが合う', () => {
  const last = read('products/index.html').match(/<aside class="walk"[\s\S]*?<\/aside>/)[0], to = read('community/index.html');
  assert.match(last, /href="\.\.\/community\/index\.html">\s*<span class="en">Contact<\/span><span class="t">欲しい道具を伝える<\/span>/);
  assert.match(to, /<li><a href="mailto:[^"]*">欲しい道具<\/a>/, '着いた先に、同じ名前の行がある');
  assert.match(to, /仕事の依頼は、いま受け付けを止めています/);
  assert.ok(!/持ち込む|道具に。/.test(last), '止めている依頼に読める誘い方をしない');
});

test('案内ページの写し: 代替テキストは写っているものを書き、どのページにも同じ説明を置かない', () => {
  const alts = new Map();
  for (const p of data.PRODUCTS) {
    if (p.id === 'rehaboard' || p.id === 'consult-simulator' || p.id === 'clinic-flow-3d') continue;   // 紹介LPの中の操作例と、章立ての違う案内
    const f = `products/guide/${p.id}/index.html`, html = read(f);
    assert.ok(!/公開中の画面|既存の公開画面/.test(html), `${f}: 画面を見ても分かることが書いていない説明`);
    const alt = html.match(/<figure class="profile-screen[^"]*">[\s\S]*?alt="([^"]*)"/)?.[1] || '';
    assert.ok(alt.length >= 20, `${f}: 代替テキストが短い「${alt}」`); assert.ok(!alts.has(alt), `${f} と ${alts.get(alt)} が同じ文`); alts.set(alt, f);
  }
});

test('長い名前には、折ってよい所を漢字・英字と片仮名の間に置く。ページの JavaScript と同じ決まり', () => {
  const real = read('products/index.html'), rule = (s) => s.match(/const nameOf = [^\n]*?\.replace\((.*?)\)(?: \+|\}<)/)?.[1];
  for (const n of ['医療管理実務<wbr>ライブラリ', '医療管理職<wbr>スターター', 'クリニックPMI<wbr>クエスト', '現場のカルテ']) assert.ok(renderCatalog(readData(real)).includes(`<span class="item-name"><span>${n}</span>`), n);
  assert.ok(rule(real)); assert.equal(rule(read('scripts/products-static.mjs')), rule(real));
});
