/* ブログの生成(scripts/blog/build.mjs)のテスト。fixture は架空の最小の原稿。
   最後の 1 本は、リポジトリの原稿と生成物がずれていないかを見る(CI の単体テストの中で走る。workflow は足さない)。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildBlog, putRegion, PR_TEXT, AMAZON_TEXT } from '../blog/build.mjs';
import { importArticle } from '../articles/import.mjs';
import { applyLastmod, ownsLastmod } from '../sitemap-lastmod.mjs';
import { checkSitemapPage } from '../check-sitemap-pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fx = (n) => readFileSync(join(here, 'fixtures', n), 'utf8');
const AD = fx('blog/with-ads.md');
const PLAIN = fx('blog/no-ads.md');
const sitemap = '<urlset>\n</urlset>\n';
const insights = '<ul class="be-index" aria-labelledby="reading">\n      <li>既存</li>\n</ul>\n';
const NONE = { head: '', top: '', middle: '', bottom: '' };
const exists = (p) => p === 'rehaboard/index.html' || p.startsWith('images/');
const run = (o = {}) => buildBlog({ files: [{ slug: 'with-ads', md: AD }, { slug: 'no-ads', md: PLAIN }], sitemap, insights, privacy: 'アフィリエイト', exists, ads: NONE, ...o });
const one = (md, o) => run({ files: [{ slug: 'x', md }], ...o });
const swap = (md, a, b) => { assert.ok(md.includes(a), a); return md.replace(a, b); };

test('広告リンクのある記事: PR 表記・Amazon の表示・rel', () => {
  const h = run().get('blog/with-ads/index.html');
  assert.equal(h.split(PR_TEXT).length, 2);
  assert.equal(h.split(AMAZON_TEXT).length, 2);
  assert.ok(h.indexOf(PR_TEXT) < h.indexOf('class="ad-link"'), 'PR 表記は最初の広告リンクより前');
  const links = h.match(/<a class="ad-link"[^>]*>/g);
  assert.equal(links.length, 2);
  for (const l of links) assert.ok(l.includes('rel="sponsored noopener"'), l);
  assert.ok(links[0].includes('href="https://www.amazon.co.jp/dp/0000000000?tag=test-22&amp;x=1"'));
  assert.ok(h.includes('<a href="https://example.com/doc" target="_blank" rel="noopener noreferrer">'), '広告でないリンクに sponsored を付けない');
  assert.ok(!h.includes('D-TEST'), '承認の番号はページに出さない');
});

test('広告のない記事: 表記を出さない。A8 だけなら Amazon の表示を出さない', () => {
  const h = run().get('blog/no-ads/index.html');
  assert.ok(!h.includes(PR_TEXT) && !h.includes(AMAZON_TEXT) && !h.includes('sponsored'));
  const a8 = one(swap(swap(AD, '  - no-ads\n', ''), '[架空の書名 A](ad:https://www.amazon.co.jp/dp/0000000000?tag=test-22&x=1)と', '')).get('blog/x/index.html');
  assert.ok(a8.includes(PR_TEXT) && !a8.includes(AMAZON_TEXT));
});

test('メタ: canonical・OGP・構造化データ・目次・関連記事', () => {
  const out = run();
  const h = out.get('blog/with-ads/index.html');
  const url = 'https://bridge-med.github.io/bridge-lp/blog/with-ads/';
  assert.deepEqual(checkSitemapPage(url, h), []);
  assert.ok(h.includes('<meta property="og:type" content="article">') && h.includes(`<meta property="og:url" content="${url}">`));
  const ld = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(ld[0]['@type'], 'Article');
  assert.equal(ld[0].datePublished, '2026-12-20');
  assert.equal(ld[0].dateModified, '2026-12-28');
  assert.equal(ld[0].author.name, '橋本渉');
  assert.equal(ld[1].itemListElement.length, 3);
  for (const [, id] of h.matchAll(/href="#(sec-\d+)"/g)) assert.ok(h.includes(`<h2 id="${id}">`), id);
  assert.ok(h.includes('href="../no-ads/index.html"') && h.includes('href="../../rehaboard/index.html">RehaBoard の紹介'));
  assert.ok(out.get('blog/no-ads/index.html').includes('href="../with-ads/index.html"'), 'related がなければ同じ分類から');
  assert.ok(!one(PLAIN).get('blog/x/index.html').includes('関連記事'), '0 件なら欄ごと出さない');
});

test('sitemap と Insights の区間: 足す・二度目は変わらない・原稿がなくなれば元に戻る', () => {
  const a = run();
  assert.equal((a.get('sitemap.xml').match(/<loc>/g) || []).length, 3);
  assert.ok(a.get('sitemap.xml').includes('/blog/with-ads/</loc><lastmod>2026-12-28</lastmod>'));
  assert.ok(a.get('insights/index.html').includes('data-category="経営・管理" data-k="医療経営 テスト 架空"'));
  const again = run({ sitemap: a.get('sitemap.xml'), insights: a.get('insights/index.html') });
  for (const [p, s] of a) assert.equal(again.get(p), s, p);
  const none = run({ files: [], sitemap: a.get('sitemap.xml'), insights: a.get('insights/index.html') });
  assert.deepEqual([...none.keys()], ['sitemap.xml', 'insights/index.html'], '原稿がなければページを作らない');
  assert.equal(none.get('sitemap.xml'), sitemap);
  assert.equal(none.get('insights/index.html'), insights);
  assert.throws(() => putRegion('x', 's', 'e', ['r'], '無い'), /足す場所/);
});

test('lastmod: ブログの日付は原稿が決め、sitemap-lastmod.mjs は触らない', () => {
  const xml = run().get('sitemap.xml').replace('<urlset>', '<urlset>\n  <url><loc>https://bridge-med.github.io/bridge-lp/about/</loc></url>');
  const after = applyLastmod(xml, (loc) => (ownsLastmod(loc) ? '2000-01-01' : null));
  assert.ok(after.includes('/about/</loc><lastmod>2000-01-01</lastmod>'));
  assert.equal(after.match(/2000-01-01/g).length, 1);
});

test('AdSense の枠: 空なら見えない。入れるにはプライバシーポリシーの説明が要る', () => {
  const h = run().get('blog/with-ads/index.html');
  for (const p of ['top', 'middle', 'bottom']) assert.ok(h.includes(`<div class="ad-slot" data-ad="${p}" hidden></div>`), p);
  const ads = { ...NONE, middle: '<ins class="adsbygoogle"></ins>' };
  assert.throws(() => run({ ads }), /プライバシーポリシー/);
  assert.throws(() => run({ ads, privacy: 'アフィリエイト AdSense このサイト自身は Cookie を使いません' }), /プライバシーポリシー/);
  const on = run({ ads, privacy: 'アフィリエイト AdSense は Cookie を使います' }).get('blog/with-ads/index.html');
  assert.ok(on.includes('<aside class="ad-slot" data-ad="middle" aria-label="広告"><p class="ad-slot-h">広告</p><ins'));
});

test('原稿の誤りは、何も作らずに落とす', () => {
  const bad = (md, re, o) => assert.throws(() => one(md, o), re);
  const ad = swap(AD, '  - no-ads\n', '');
  bad(swap(PLAIN, 'approvalRef: D-TEST-001\n', ''), /approvalRef/);
  bad(swap(PLAIN, 'ads: なし\n', ''), /ads/);
  bad(swap(ad, 'ads: あり', 'ads: なし'), /広告リンク.*ある/);
  bad(swap(PLAIN, 'ads: なし', 'ads: あり'), /広告リンク.*ない/);
  bad(ad, /アフィリエイトの説明がない/, { privacy: '' });
  for (const u of ['https://www.amazon.co.jp/dp/1', 'https://amzn.to/1', 'https://px.a8.net/1', 'https://hb.afl.rakuten.co.jp/1', 'https://a.r10.to/1', 'https://r10.to/1', 'https://www.amazon.co.jp./dp/1', 'https://www.amazon.de/dp/1']) bad(swap(PLAIN, '架空の段落です。', `[本](${u})`), /ad:/);
  bad(swap(ad, '[架空の書名 A]', '[クリックして見る]'), /押すよう促す/);
  bad(swap(ad, '最後の段落です。', '下のリンクをタップしてください。'), /押すよう促す/);
  for (const t of ['クリックしてご確認ください。', 'ぜひクリックをお願いします。', '### タップして確認\n\n本文。']) bad(swap(ad, '最後の段落です。', t), /押すよう促す/);
  bad(swap(ad, 'summary: 生成を確かめる架空の原稿。', 'summary: クリックして確認'), /押すよう促す/);
  for (const t of ['背中を押してくれた一冊が[本](ad:https://amzn.to/1)です。', 'ここは膝蓋腱をタップする手技の話。']) assert.ok(one(swap(ad, '最後の段落です。', t)).has('blog/x/index.html'), t);
  bad(swap(ad, '?a8mat=TEST', '?u=(a)'), /%28/);
  bad(swap(PLAIN, 'category: 医療経営', 'category: constructor'), /category/);
  assert.ok(one(swap(PLAIN, 'ads: なし', 'ads: なし\nsummary:')).has('blog/x/index.html'), '値のない任意の欄は、書いていないのと同じ');
  bad(swap(PLAIN, '架空の段落です。', '架空の値(要確認)'), /要確認/);
  bad(swap(PLAIN, 'category: 医療経営', 'category: 美容'), /category/);
  bad(swap(PLAIN, '2026-12-10', '2026-02-30'), /publishedOn/);
  bad(swap(PLAIN, '架空の段落です。', '<script>x</script>'), /HTML/);
  bad(swap(PLAIN, '架空の段落です。', '[x](https://bridge-med.jp/nai/)'), /がない/);
  bad(swap(ad, 'ad:https://px.a8.net', 'ad:javascript://px.a8.net'), /https/);
});

test('ad: の記法は、ほかの区画の取り込みでは使えないまま', () => {
  const md = fx('articles/T001_test-article.md').replace('https://example.com/doc', 'ad:https://example.com/doc');
  assert.throws(() => importArticle(md, JSON.parse(fx('articles/T001_meta.json')), { section: 'medops', sellable: ['rehaboard/index.html'], exists: () => true }), /https:\/\/ で始まる/);
});

test('Compass の区間: 最新のキャリアの記事だけを案内する。なければ何も置かない', () => {
  const compass = '<body>\n<script src="../shared/bridge.js" defer></script>\n</body>\n';
  const as = (c, d) => PLAIN.replace(/^category: .*$/m, `category: ${c}`).replace(/^publishedOn: .*$/m, `publishedOn: ${d}`).replace(/^updatedOn: .*\n/m, '');
  const go = (files, c = compass) => run({ files, compass: c }).get('compass/index.html');
  const h = go([{ slug: 'old', md: as('キャリア', '2026-01-01') }, { slug: 'new', md: as('キャリア', '2026-02-01') }, { slug: 'kpi', md: as('医療経営', '2026-03-01') }]);
  const b = JSON.parse(h.match(/id="cpBlog">(.*?)<\/script>/)[1]);
  assert.equal(b.href, '../blog/new/index.html');
  assert.equal(b.ads, false);
  assert.equal(go([{ slug: 'kpi', md: as('医療経営', '2026-03-01') }], h), compass, '記事がなくなれば区間ごと消える');
  assert.ok(!run().has('compass/index.html'));
});

test('リポジトリの原稿と生成物が同じ(ずれたら node scripts/blog/build.mjs)', () => {
  const r = spawnSync('node', [join(here, '..', 'blog', 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
