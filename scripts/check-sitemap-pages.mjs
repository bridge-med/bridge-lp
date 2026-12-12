#!/usr/bin/env node
/* ================================================================
   sitemap.xml に載せたページの検査。検索に出すと決めたページが、検索に正しく載る形か。
     a. <link rel="canonical"> があり、sitemap の URL と同じ
     b. noindex でない(載せないページは sitemap から外す)
     c. <title> が空でない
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
  return out;
}
