#!/usr/bin/env node
/* ================================================================
   sitemap.xml に載せたページの検査。検索に出すと決めたページが、検索に正しく載る形か。
     a. <link rel="canonical"> があり、sitemap の URL と同じ
     b. noindex でない(載せないページは sitemap から外す)
     c. <title> が空でない
     d. og:title・og:description・og:url があり、og:url は sitemap の URL と同じ(og:image は、無いページがあるので見ない)
     e. 構造化データ(application/ld+json)が 1 つ以上あり、どれも JSON として読める
   check-site.mjs から呼ばれる(12)。見る HTML は配信物の後処理(scripts/pages-meta.mjs)を通した後のもの。
   テスト: node --test scripts/tests/sitemap-pages.test.mjs
   ================================================================ */
const tag = (html, re) => (html.match(re) || [])[0] || '';
const attrOf = (t, name) => { const m = t.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? (m[1] ?? m[2]) : null; };

/* loc は sitemap の <loc>、html はそのページの HTML。違反を [{ ref, message }] で返す(なければ空) */
export function checkSitemapPage(loc, html) {
  const out = [];
  const head = html.replace(/<!--[\s\S]*?-->/g, '');
  const canonical = attrOf(tag(head, /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i), 'href');
  if (canonical === null) out.push({ ref: 'canonical', message: `sitemap に載せたページに <link rel="canonical"> がない(${loc} を指す 1 行を足す)` });
  else if (canonical !== loc) out.push({ ref: 'canonical', message: `canonical(${canonical})が sitemap の URL(${loc})と違う` });
  const robots = attrOf(tag(head, /<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>/i), 'content');
  if (robots && /\bnoindex\b/i.test(robots)) out.push({ ref: 'noindex', message: 'noindex のページが sitemap に載っている(sitemap から外すか、noindex を外すかを決める)' });
  const title = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!title || !title[1].trim()) out.push({ ref: 'title', message: 'sitemap に載せたページの <title> が空' });
  const og = (key) => attrOf(tag(head, new RegExp(`<meta\\b[^>]*\\bproperty\\s*=\\s*["']og:${key}["'][^>]*>`, 'i')), 'content');
  for (const key of ['title', 'description']) if (!(og(key) || '').trim()) out.push({ ref: `og:${key}`, message: `sitemap に載せたページに og:${key} がない` });
  if (og('url') !== loc) out.push({ ref: 'og:url', message: `og:url(${og('url') ?? 'なし'})が sitemap の URL(${loc})と違う` });
  const lds = [...head.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let crumbs = false;
  for (const [, body] of lds) { try { crumbs = /"@type":\s*"BreadcrumbList"/.test(JSON.stringify(JSON.parse(body))) || crumbs; } catch { out.push({ ref: 'ld+json', message: '構造化データが JSON として読めない' }); } }
  // サイトの根(トップ)は、たどる元がないので要らない
  if (!crumbs && !/^https:\/\/[^/]+\/(bridge-lp\/)?$/.test(loc)) out.push({ ref: 'ld+json', message: 'sitemap に載せたページにパンくずの構造化データ(BreadcrumbList)がない' });
  return out;
}
