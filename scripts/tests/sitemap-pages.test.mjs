import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSitemapPage } from '../check-sitemap-pages.mjs';
import { adaptHtml, DAILY_APP_HOME } from '../pages-meta.mjs';
import { applyLastmod, fileOf } from '../sitemap-lastmod.mjs';

const LOC = 'https://bridge-med.github.io/bridge-lp/x/';
const page = (head) => `<!DOCTYPE html><html lang="ja"><head>${head}</head><body></body></html>`;
const SHARE = `<meta property="og:title" content="題"><meta property="og:description" content="説明"><meta property="og:url" content="${LOC}"><script type="application/ld+json">{"@type":"BreadcrumbList"}</script>`;
const all = (head, loc = LOC) => checkSitemapPage(loc, page(head)).map(v => v.ref);
const refs = (head, loc = LOC) => all(SHARE + head, loc); // og と構造化データがそろった頁で、残りの規則を見る

test('sitemap のページ: og と構造化データがない・食い違う・読めないと落ちる', () => {
  const base = `<title>題</title><link rel="canonical" href="${LOC}">`;
  assert.deepEqual(all(base), ['og:title', 'og:description', 'og:url', 'ld+json']);
  assert.deepEqual(all(base + SHARE.replace(`content="${LOC}"`, `content="${LOC}index.html"`)), ['og:url']);
  assert.deepEqual(all(base + SHARE.replace('{"@type":"BreadcrumbList"}', '{"a":')), ['ld+json', 'ld+json']);
  assert.deepEqual(all(base + SHARE.replace('BreadcrumbList', 'WebPage')), ['ld+json'], 'ほかの構造化データだけでは足りない');
});

test('sitemap のページ: canonical が一致し、noindex でなく、title があれば違反なし', () => {
  assert.deepEqual(refs(`<title>題</title><link rel="canonical" href="${LOC}">`), []);
  assert.deepEqual(refs(`<title>題</title><link href='${LOC}' rel='canonical'><meta name="robots" content="index, follow">`), []);
});
test('sitemap のページ: canonical がない・違う、noindex、空の title は落ちる', () => {
  assert.deepEqual(refs('<title>題</title>'), ['canonical']);
  assert.deepEqual(refs(`<title>題</title><!-- <link rel="canonical" href="${LOC}"> -->`), ['canonical']);
  assert.deepEqual(refs(`<title>題</title><link rel="canonical" href="${LOC}index.html">`), ['canonical']);
  assert.deepEqual(refs(`<title>題</title><link rel="canonical" href="${LOC}"><meta name="robots" content="noindex, nofollow">`), ['noindex']);
  assert.deepEqual(refs(`<title data-rh="true"> </title><link rel="canonical" href="${LOC}">`), ['title']);
  assert.deepEqual(refs(''), ['canonical', 'title']);
});

const EXPO = '<!DOCTYPE html><html  lang="en"><head><title data-rh="true"></title><meta charSet="utf-8"/></head><body></body></html>';
test('配信物の後処理: daily-app の入口に題・説明・lang・canonical、ほかの画面に noindex。対象の外は触らない', () => {
  const home = adaptHtml('daily-app/index.html', EXPO);
  assert.match(home, /<html lang="ja">/);
  assert.ok(home.includes(`<title data-rh="true">${DAILY_APP_HOME.title}</title>`));
  assert.ok(home.includes('<meta name="description" content="'));
  assert.deepEqual(checkSitemapPage(DAILY_APP_HOME.canonical, home), []);
  assert.equal(adaptHtml('daily-app/index.html', home), home, '二度通しても同じ');
  const hub = adaptHtml('daily-app/hub.html', EXPO);
  assert.match(hub, /<meta name="robots" content="noindex">/);
  assert.equal(adaptHtml('daily-app/hub.html', hub), hub);
  assert.equal(adaptHtml('keiji/index.html', EXPO), EXPO);
  assert.equal(adaptHtml('daily-app/_expo/x.js', EXPO), EXPO);
});

test('lastmod: <loc> の直後に 1 つだけ入り、二度目は置き換える。日付の取れない URL と区間の印は触らない', () => {
  const xml = '<urlset>\n  <!-- medops:auto:start -->\n  <url><loc>https://bridge-med.github.io/bridge-lp/a/</loc><changefreq>weekly</changefreq></url>\n  <url><loc>https://bridge-med.github.io/bridge-lp/b.html</loc><lastmod>2026-01-01</lastmod><priority>0.5</priority></url>\n  <!-- medops:auto:end -->\n</urlset>\n';
  const out = applyLastmod(xml, (loc) => (loc.endsWith('/a/') ? '2026-12-01' : loc.endsWith('b.html') ? '2026-12-02' : null));
  assert.ok(out.includes('<loc>https://bridge-med.github.io/bridge-lp/a/</loc><lastmod>2026-12-01</lastmod><changefreq>'));
  assert.ok(out.includes('b.html</loc><lastmod>2026-12-02</lastmod><priority>'));
  assert.equal((out.match(/<lastmod>/g) || []).length, 2);
  assert.equal(applyLastmod(out, () => null), out);
  assert.ok(out.includes('<!-- medops:auto:start -->') && out.includes('<!-- medops:auto:end -->'));
  assert.equal(fileOf('https://bridge-med.github.io/bridge-lp/'), 'index.html');
  assert.equal(fileOf('https://bridge-med.github.io/bridge-lp/legal/site-privacy.html'), 'legal/site-privacy.html');
  assert.equal(fileOf('https://bridge-med.jp/medops/'), 'medops/index.html');
});
