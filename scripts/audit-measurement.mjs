#!/usr/bin/env node
/* ================================================================
   計測と SEO の棚卸し(読むだけ。何も書き換えない。依存なし)。
   配信対象(scripts/pages-publish.json が publish としたもの)の全 HTML について、次を表にする:
     - GoatCounter を読むか(shared/bridge.js / shared/usage.js / 直接 / なし)
     - 操作の計測の名前(data-goatcounter-click、countEvent、goatcounter.count。ページが読むローカルの JS の中も見る)
     - canonical の有無と値、sitemap の URL と同じか、noindex、lang
     - title・description の字数、h1 の数、JSON-LD の種類、og:image の有無、sitemap に載っているか
   見る HTML は、配信物の後処理(scripts/pages-meta.mjs)を通した後のもの(daily-app/ の題・noindex)。
   使い方: node scripts/audit-measurement.mjs                 Markdown を標準出力へ
           node scripts/audit-measurement.mjs --json          JSON を標準出力へ
           node scripts/audit-measurement.mjs --out <path>    Markdown を <path> に、JSON を <path の拡張子を .json に替えた道> に書く
   限界: 文字列として HTML と JS を読むだけで、実行はしない。JS が実行時に組み立てる名前・読み込みは拾えない
         (拾えたものは「動的」と記す)。実際の送信は、ブラウザで開いて確かめる。
   ================================================================ */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPublishRules, classify, listRepoPaths } from './pages-publish.mjs';
import { adaptHtml } from './pages-meta.mjs';

const BASE = 'https://bridge-med.github.io/bridge-lp/';
const tagOf = (html, re) => (html.match(re) || [])[0] || '';
const attrOf = (t, name) => { const m = t.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? (m[1] ?? m[2]) : null; };
const metaOf = (head, key, val) => {
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) if ((attrOf(m[0], key) || '').toLowerCase() === val) return attrOf(m[0], 'content');
  return null;
};
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
const len = (s) => (s === null || s === undefined ? null : [...decode(s).trim()].length);

/* JSON-LD の @type を、@graph と入れ子の 1 段目まで拾う */
function jsonLdTypes(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { out.push('(読めない JSON-LD)'); continue; }
    const walk = (x) => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (!x || typeof x !== 'object') return;
      if (x['@type']) out.push([].concat(x['@type']).join('+'));
      if (x['@graph']) walk(x['@graph']);
    };
    walk(data);
  }
  return out;
}

/* JS の文字列から、操作の計測の名前を拾う */
function eventsInScript(text) {
  const names = new Set();
  // 'compass-' + name のように前半だけが固定の名前は、末尾に * を付けて記す(後半は実行時に決まる)
  for (const m of text.matchAll(/countEvent\(\s*['"]([^'"]+)['"]\s*(\+)?/g)) names.add(m[1] + (m[2] ? '*' : ''));
  for (const m of text.matchAll(/goatcounter\.count\(\s*\{[^}]*?path:\s*['"]([^'"]+)['"]/g)) names.add(m[1]);
  // 送ってよい名前を並べた一覧(manager-starter/assets/ms.js の SEND = { 'pack-inquiry': 1 } の形)
  const send = text.match(/\bSEND\s*=\s*(\{[^}]*\}|\[[^\]]*\])/);
  if (send) for (const m of send[1].matchAll(/['"]([a-z0-9-]+)['"]/g)) names.add(m[1]);
  const dynamic = /goatcounter\.count\(\s*\{[^}]*?path:\s*(?!['"])/.test(text) || /countEvent\(\s*(?!['"]|path\b|\))/.test(text.replace(/const countEvent[^\n]*/, ''));
  return { names: [...names], dynamic };
}

export function auditPage(rel, html, { repo, sitemapLocs }) {
  const noComment = html.replace(/<!--[\s\S]*?-->/g, '');
  const head = (noComment.match(/<head\b[\s\S]*?<\/head>/i) || [noComment])[0];
  const dir = dirname(join(repo, ...rel.split('/')));
  const srcs = [...noComment.matchAll(/<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => m[1] ?? m[2]);
  const loaders = [];
  if (srcs.some((s) => /(?:^|\/)shared\/bridge\.js(?:\?|$)/.test(s))) loaders.push('bridge.js');
  if (srcs.some((s) => /(?:^|\/)shared\/usage\.js(?:\?|$)/.test(s))) loaders.push('usage.js');
  if (/gc\.zgo\.at\/count\.js|data-goatcounter\s*=/.test(noComment)) loaders.push('直接');
  const events = new Set(), eventDynamic = [];
  for (const m of noComment.matchAll(/data-goatcounter-click\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) events.add(m[1] ?? m[2]);
  const inline = [...noComment.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
  const scan = (label, text) => { const e = eventsInScript(text); e.names.forEach((n) => events.add(n)); if (e.dynamic) eventDynamic.push(label); };
  scan('inline', inline);
  for (const s of srcs) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s) || /shared\/(?:bridge|usage)\.js/.test(s)) continue;
    const abs = resolve(dir, s.split('#')[0].split('?')[0]);
    if (existsSync(abs) && statSync(abs).isFile() && statSync(abs).size < 2_000_000) scan(relative(repo, abs).split(sep).join('/'), readFileSync(abs, 'utf8'));
  }
  const canonical = attrOf(tagOf(head, /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i), 'href');
  const robots = metaOf(head, 'name', 'robots');
  const title = (head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const description = metaOf(head, 'name', 'description');
  const url = BASE + (rel === 'index.html' ? '' : rel.replace(/(^|\/)index\.html$/, '$1'));
  const refresh = /<meta\b[^>]*http-equiv\s*=\s*["']refresh["']/i.test(head);
  return {
    file: rel,
    url,
    goatcounter: loaders.length ? loaders.join('+') : 'なし',
    events: [...events].sort(),
    eventsDynamic: eventDynamic,
    canonical,
    canonicalOk: canonical === null ? null : canonical === url,
    noindex: !!(robots && /\bnoindex\b/i.test(robots)),
    lang: attrOf(tagOf(noComment, /<html\b[^>]*>/i), 'lang'),
    title: title === undefined ? null : decode(title).trim(),
    titleLen: title === undefined ? null : len(title),
    description: description === null ? null : decode(description).trim(),
    descriptionLen: len(description),
    h1: (noComment.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<template[\s\S]*?<\/template>/gi, '').match(/<h1\b/gi) || []).length,
    jsonLd: jsonLdTypes(noComment),
    ogImage: metaOf(head, 'property', 'og:image') !== null,
    inSitemap: sitemapLocs.has(url),
    redirect: refresh,
  };
}

export function audit(repo) {
  const rules = loadPublishRules(repo);
  const { publish } = classify(listRepoPaths(repo, { others: true }), rules);
  const sitemapLocs = new Set([...readFileSync(join(repo, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
  const pages = publish.filter((p) => p.endsWith('.html')).sort().map((rel) => auditPage(rel, adaptHtml(rel, readFileSync(join(repo, ...rel.split('/')), 'utf8')), { repo, sitemapLocs }));
  const have = new Set(pages.map((p) => p.url));
  return { pages, sitemapOnly: [...sitemapLocs].filter((l) => !have.has(l)), sitemapCount: sitemapLocs.size };
}

const cell = (v) => String(v ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function toMarkdown({ pages, sitemapOnly, sitemapCount }) {
  const top = (p) => (p.file.includes('/') ? p.file.split('/')[0] : '(直下)');
  const L = [];
  const n = (f) => pages.filter(f).length;
  L.push('# 計測と SEO の棚卸し', '', `配信対象の HTML ${pages.length} 枚(sitemap ${sitemapCount} URL)。文字列として読んだ結果で、実行時の読み込みは含まない。`, '');
  L.push('## 集計', '');
  L.push(`- GoatCounter を読む: ${n((p) => p.goatcounter !== 'なし')} 枚(bridge.js ${n((p) => p.goatcounter.includes('bridge.js'))}、usage.js ${n((p) => p.goatcounter.includes('usage.js'))}、直接 ${n((p) => p.goatcounter.includes('直接'))})/ 読まない: ${n((p) => p.goatcounter === 'なし')} 枚`);
  L.push(`- sitemap に載る: ${n((p) => p.inSitemap)} 枚 / noindex: ${n((p) => p.noindex)} 枚 / どちらでもない: ${n((p) => !p.inSitemap && !p.noindex)} 枚`);
  L.push(`- canonical なし: ${n((p) => p.canonical === null)} 枚(うち noindex でない ${n((p) => p.canonical === null && !p.noindex)} 枚)/ canonical が自分の URL と違う: ${n((p) => p.canonicalOk === false)} 枚`);
  L.push(`- title なし・空: ${n((p) => !p.titleLen)} 枚 / description なし: ${n((p) => p.descriptionLen === null)} 枚 / h1 が 0: ${n((p) => p.h1 === 0)} 枚 / h1 が 2 以上: ${n((p) => p.h1 > 1)} 枚 / og:image なし: ${n((p) => !p.ogImage)} 枚 / JSON-LD あり: ${n((p) => p.jsonLd.length > 0)} 枚`);
  if (sitemapOnly.length) L.push(`- sitemap にあるが配信対象の HTML に無い URL: ${sitemapOnly.join('、')}`);
  L.push('', '## 操作の計測の名前(どのページから送るか)', '', '| 名前 | ページ |', '|---|---|');
  const byEvent = new Map();
  for (const p of pages) for (const e of p.events) byEvent.set(e, [...(byEvent.get(e) || []), p.file]);
  for (const [e, files] of [...byEvent].sort()) L.push(`| \`${cell(e)}\` | ${files.length > 6 ? files.slice(0, 6).join('、') + ` ほか ${files.length - 6} 枚` : files.join('、')} |`);
  const dyn = pages.filter((p) => p.eventsDynamic.length);
  if (dyn.length) L.push('', `名前を実行時に決める送信(文字列では拾えない)を持つスクリプト: ${[...new Set(dyn.flatMap((p) => p.eventsDynamic.map((d) => (d === 'inline' ? p.file + ' のインライン' : d))))].join('、')}`);
  L.push('', '## 題・説明の重複', '');
  for (const [key, label] of [['title', 'title'], ['description', 'description']]) {
    const m = new Map();
    for (const p of pages) if (p[key] && !p.noindex && !p.redirect) m.set(p[key], [...(m.get(p[key]) || []), p.file]);
    const dup = [...m].filter(([, f]) => f.length > 1);
    L.push(`- ${label} の重複(noindex と転送を除く): ${dup.length} 組`);
    for (const [t, f] of dup) L.push(`  - 「${t.slice(0, 50)}」 ${f.join('、')}`);
  }
  L.push('', '## ディレクトリ別', '', '| ディレクトリ | HTML | 計測あり | sitemap | noindex | canonical なし |', '|---|---|---|---|---|---|');
  const dirs = new Map();
  for (const p of pages) dirs.set(top(p), [...(dirs.get(top(p)) || []), p]);
  for (const [d, ps] of [...dirs].sort()) L.push(`| ${d} | ${ps.length} | ${ps.filter((p) => p.goatcounter !== 'なし').length} | ${ps.filter((p) => p.inSitemap).length} | ${ps.filter((p) => p.noindex).length} | ${ps.filter((p) => p.canonical === null).length} |`);
  L.push('', '## 全ページ', '', '| ファイル | 計測 | 操作の名前 | canonical | noindex | lang | title 字 | desc 字 | h1 | JSON-LD | og:image | sitemap |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const p of pages) {
    const can = p.canonical === null ? 'なし' : p.canonicalOk ? '自分' : `違う: ${p.canonical}`;
    L.push(`| ${cell(p.file)}${p.redirect ? '(転送)' : ''} | ${p.goatcounter} | ${cell(p.events.join(', ') || '—')} | ${cell(can)} | ${p.noindex ? 'noindex' : '—'} | ${cell(p.lang)} | ${cell(p.titleLen)} | ${cell(p.descriptionLen)} | ${p.h1} | ${cell(p.jsonLd.join(', ') || '—')} | ${p.ogImage ? 'あり' : 'なし'} | ${p.inSitemap ? '載る' : '—'} |`);
  }
  return L.join('\n') + '\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  const result = audit(repo);
  const i = process.argv.indexOf('--out');
  if (i > 0 && process.argv[i + 1]) {
    const out = resolve(process.argv[i + 1]);
    writeFileSync(out, toMarkdown(result));
    writeFileSync(out.replace(/\.[^./\\]+$/, '') + '.json', JSON.stringify(result, null, 1));
    console.log(`書いた: ${out} と ${out.replace(/\.[^./\\]+$/, '')}.json(HTML ${result.pages.length} 枚)`);
  } else if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 1));
  else process.stdout.write(toMarkdown(result));
}
