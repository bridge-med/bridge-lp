#!/usr/bin/env node
/* ================================================================
   ブログ(/blog/)の生成。依存パッケージなし。
   原稿 scripts/blog/posts/<slug>.md(承認済みのものだけ)から、次を作る。生成物は手で編集しない。
     blog/index.html ・ blog/<slug>/index.html ・ sitemap.xml の区間 ・ insights/index.html の一覧の区間 ・ compass/index.html の区間(キャリアの最新 1 本)
   使い方: node scripts/blog/build.mjs          書き出す
           node scripts/blog/build.mjs --check  書き出さずに、原稿と生成物のずれを挙げる(ずれがあれば終了コード 1)
   - 原稿に 1 つでも誤りがあれば、何も書き出さずに失敗する。
   - 原稿が 1 本もなければ、ページも区間も作らない(憲法第14条 空室の禁止)。
   - 広告リンクは [文字](ad:https://…)。PR 表記と Amazon の表示は、広告リンクの有無から自動で出す。
   原稿の形と運用は docs/articles.md「ブログ」。テスト: node --test scripts/tests/blog.test.mjs
   ================================================================ */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync, rmdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImportError, parseFrontMatter, parseBlocks, blockHtml, headingText } from '../articles/import.mjs';
import { ADS } from './ads.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const POSTS = 'scripts/blog/posts';
const BASE = 'https://bridge-med.github.io/bridge-lp/'; // 配信のときに bridge-med.jp へ直る(scripts/prepare-pages.mjs)
const MARK = '<!-- scripts/blog/build.mjs が生成。手で編集しない -->';

export const PR_TEXT = '【PR】本記事には広告リンクが含まれます。';
export const AMAZON_TEXT = 'Amazonのアソシエイトとして、BRIDGEは適格販売により収入を得ています。';
/* 分類 → Insights の一覧での分類(insights/index.html の選択肢) */
export const CATEGORIES = { 医療経営: '経営・管理', マネジメント: '経営・管理', キャリア: 'キャリア', 資格: 'キャリア' };
const KEYS = new Set(['title', 'description', 'slug', 'category', 'summary', 'keywords', 'publishedOn', 'updatedOn', 'approvalRef', 'ads', 'related', 'image', 'open_questions']);

/* 広告リンクの行き先。ad: を付け忘れると PR 表記が出ないので、ここにあるホストは ad: なしで書けない */
const AMAZON = /(^|\.)(amazon(\.[a-z]{2,3}){1,2}|amzn\.[a-z]+|link\.amazon)$/;
const AFFILIATE = [AMAZON, /(^|\.)a8\.net$/, /(^|\.)afl\.rakuten\.co\.jp$/, /(^|\.)r10\.to$/];
/* 広告リンクを押させる文言。PRESS は広告リンクと同じ段落、PRESS_ASK は広告リンクのある記事の全体(題・説明・見出しも)で落とす。
   「背中を押してくれた」「腱をタップする」のような、操作でない言い方は通す */
const PRESS = /クリック|タップ(?!する)|押して(ください|確認|購入|みて|見て|チェック)/;
const PRESS_ASK = /(クリック|タップ)(して|で(?!き)|を?お願い|を?どうぞ)|(リンク|バナー|広告|こちら|下記)[^。\n]{0,12}(クリック|タップ|押して)/;

const fail = (m) => { throw new ImportError(m); };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const day = (d) => `<time datetime="${d}">${d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日')}</time>`;
const updated = (p) => p.updatedOn || p.publishedOn;

/* ---- 原稿 1 本を読む。exists は、サイトの根からの道 → 在るか ---- */
export function readPost(md, slug, exists = () => true) {
  const { fm, body } = parseFrontMatter(md, KEYS);
  const open = [].concat(fm.open_questions || []);
  for (const k of Object.keys(fm)) {
    if (!Array.isArray(fm[k]) || k === 'related' || k === 'open_questions') continue;
    if (fm[k].length) fail(`front matter の ${k} は 1 行の値で書く`);
    delete fm[k]; // 値のない行は、書いていないのと同じ
  }
  if (open.length) fail(`open_questions が ${open.length} 件残っている`);
  if (/要確認/.test(md)) fail('「要確認」が残っている');
  for (const k of ['title', 'description', 'category', 'publishedOn', 'approvalRef']) if (typeof fm[k] !== 'string' || !fm[k].trim()) fail(`front matter に ${k} がない`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail('ファイル名は英小文字・数字・ハイフンで書く(そのまま URL になる)');
  if (fm.slug && fm.slug !== slug) fail(`slug「${fm.slug}」がファイル名と違う`);
  if (!Object.hasOwn(CATEGORIES, fm.category)) fail(`category「${fm.category}」は ${Object.keys(CATEGORIES).join(' / ')} のどれか`);
  for (const k of ['publishedOn', 'updatedOn']) if (fm[k] !== undefined && !isDate(fm[k])) fail(`${k}「${fm[k]}」は YYYY-MM-DD で書く`);
  if (fm.updatedOn && fm.updatedOn < fm.publishedOn) fail('updatedOn が publishedOn より前');
  if (!['なし', 'あり'].includes(fm.ads)) fail('front matter に ads(広告リンクの有無。「あり」か「なし」)がない');
  const title = headingText(fm.title, { where: 'title' });
  for (const k of ['description', 'summary', 'keywords']) if (/[!\uFF01]/.test(fm[k] || '')) fail(`${k} に「!」を使わない(憲法第19条)`);
  if (fm.image && !/^images\/[\w./-]+\.(jpe?g|png)$/.test(fm.image)) fail('image は images/ の下の jpg か png で書く');
  if (fm.image && !exists(fm.image)) fail(`image「${fm.image}」がない`);

  const ads = { any: false, amazon: false };
  const ctx = {
    up: '../../', exists,
    link(url, label, at) {
      const ad = url.startsWith('ad:');
      const to = ad ? url.slice(3) : url;
      let host = '';
      try { host = new URL(to).hostname.replace(/\.$/, ''); } catch { /* 下の検査か、もとの検査で落ちる */ }
      if (!ad) {
        if (AFFILIATE.some((re) => re.test(host))) fail(`${at}広告リンクは [文字](ad:${url}) と書く(PR 表記と rel="sponsored" が付く)`);
        return null;
      }
      if (!host || !/^https:\/\/[^\s"'<>]+$/.test(to)) fail(`${at}広告リンク「${to}」は https:// で始まる URL だけに対応している`);
      ads.any = true;
      if (AMAZON.test(host)) ads.amazon = true;
      return `<a class="ad-link" href="${esc(to)}" target="_blank" rel="sponsored noopener">${label}<span class="sr-only">(広告。別のサイトを新しいタブで開きます)</span></a>`;
    },
  };
  if (/\]\(ad:[^)\s]*\(/.test(body)) fail('広告リンクの URL に ( ) が入っている。( は %28、) は %29 と書く');
  let blocks = parseBlocks(body, ctx);
  if (blocks[0]?.type === 'h1') {
    if (blocks[0].text !== title) fail(`本文の最初の見出し(# ${blocks[0].text})が title と違う`);
    blocks = blocks.slice(1);
  }
  if (blocks.some((b) => b.type === 'h1')) fail('# の見出しは、本文の頭の題の 1 つだけ');
  const sections = [{ h: null, html: '' }];
  for (const b of blocks) {
    if (b.type === 'h2') { sections.push({ h: b.text, html: '' }); continue; }
    const text = [b.text, ...(b.items || []), ...(b.paras || []), ...(b.head || []), ...(b.rows || []).flat()].filter(Boolean);
    for (const t of text) if (t.includes('](ad:') && PRESS.test(t)) fail(`本文 ${b.line + 1} 行目: 広告リンクのある文に、押すよう促す文言(クリック・タップ・押して)を入れない`);
    const html = blockHtml(b, ctx);
    sections.at(-1).html += b.type === 'table' ? `<div class="tbl" role="region" aria-label="表" tabindex="0">${html}</div>` : html;
  }
  const asked = ads.any && [md, ...[].concat(fm.related || [])].join('\n').match(PRESS_ASK);
  if (asked) fail(`広告リンクを含む記事に、リンクを押すよう促す文言がある: ${asked[0]}`);
  if (ads.any !== (fm.ads === 'あり')) fail(`ads は「${fm.ads}」だが、本文に広告リンク([文字](ad:https://…))が${ads.any ? 'ある' : 'ない'}`);
  const intro = sections.shift().html;
  if (!sections.length) fail('本文に ## の見出しが 1 つもない');
  for (const s of sections) if (!s.html) fail(`見出し「${s.h}」の下に本文がない`);
  return {
    slug, title, description: fm.description.trim(), summary: (fm.summary || fm.description).trim(), keywords: fm.keywords || '',
    category: fm.category, publishedOn: fm.publishedOn, updatedOn: fm.updatedOn, image: fm.image || 'images/ogp.png',
    related: [].concat(fm.related || []), ads, intro, sections,
  };
}

/* ---- 関連記事。related に書いた順。書いていなければ、同じ分類の新しい 3 本 ---- */
function relatedOf(post, posts, exists) {
  if (!post.related.length) return posts.filter((p) => p !== post && p.category === post.category).slice(0, 3).map((p) => ({ href: `../${p.slug}/index.html`, t: p.title, d: p.summary }));
  return post.related.map((r) => {
    const own = posts.find((p) => p.slug === r);
    if (own === post) fail(`${post.slug}: related に自分を書いている`);
    if (own) return { href: `../${own.slug}/index.html`, t: own.title, d: own.summary };
    const m = r.match(/^([\w./-]+\.html)\s*\|\s*(.+)$/);
    if (!m) fail(`${post.slug}: related「${r}」は、ブログの slug か「サイトの根からの道.html | 題」で書く`);
    if (m[1].startsWith('/') || m[1].split('/').includes('..') || !exists(m[1])) fail(`${post.slug}: related の「${m[1]}」がない`);
    return { href: '../../' + m[1], t: headingText(m[2], { where: `${post.slug}: related` }), d: '' };
  });
}

/* ---- ページの外枠 ---- */
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23FBFAF7'/%3E%3Cpath d='M8 40 C 22 18, 36 22, 50 42' stroke='%2316233E' stroke-width='3.2' fill='none' stroke-linecap='round'/%3E%3Cpath d='M20 47 C 34 36, 44 22, 58 17' stroke='%23A98F63' stroke-width='3.2' fill='none' stroke-linecap='round'/%3E%3C/svg%3E";
const THEME = "(function(){var t=null;try{t=localStorage.getItem('bridge-theme')}catch(e){}if(t!=='dark'&&t!=='light'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-theme',t)})();";
const crumbs = (list) => json({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: BASE + path })) });

function page({ up, url, title, description, type, image, head = '', body }) {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
${MARK}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} / BRIDGE</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${BASE}${url}">
<meta property="og:title" content="${esc(title)} / BRIDGE">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${type}">
<meta property="og:url" content="${BASE}${url}">
<meta property="og:site_name" content="BRIDGE">
<meta property="og:image" content="${BASE}${image}">
<meta name="twitter:card" content="summary_large_image">
${head}<script>${THEME}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho+B1:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;700;900&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}shared/bridge.css">
<link rel="stylesheet" href="${up}blog/blog.css">
<link rel="icon" type="image/svg+xml" href="${FAVICON}">
</head>
<body data-root="${up}" data-page="insights">

<nav class="site-nav" aria-label="グローバルナビゲーション"></nav>

${body}
<aside class="walk" aria-labelledby="walk-next">
  <div class="walk-inner">
    <h2 class="walk-h" id="walk-next">ほかのページ</h2>
    <div class="walk-grid">
      <a class="walk-card" href="${up}insights/index.html"><span class="t">ほかの記事と実話を読む</span><p class="p">管理の実務記事と、現場で実際にあったこと。</p></a>
      <a class="walk-card" href="${up}products/index.html"><span class="t">道具を使ってみる</span><p class="p">仕事に使える道具と、経営を体験するゲーム。</p></a>
      <a class="walk-card" href="${up}community/index.html"><span class="t">話をする</span><p class="p">記事への異論や、間違いの指摘も。</p></a>
    </div>
  </div>
</aside>
<footer class="site-footer"></footer>
<script src="${up}shared/bridge.js" defer></script>
</body>
</html>
`;
}

const adSlot = (ads, place) => (ads[place]
  ? `<aside class="ad-slot" data-ad="${place}" aria-label="広告"><p class="ad-slot-h">広告</p>${ads[place]}</aside>`
  : `<div class="ad-slot" data-ad="${place}" hidden></div>`);

function renderPost(p, posts, exists, ads) {
  const url = `blog/${p.slug}/`;
  const rel = relatedOf(p, posts, exists);
  const mid = p.sections.length >= 3 ? Math.floor(p.sections.length / 2) : -1;
  const author = { '@type': 'Person', name: '橋本渉', url: BASE + 'about/' };
  const article = json({
    '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description: p.description, inLanguage: 'ja', articleSection: p.category,
    image: BASE + p.image, datePublished: p.publishedOn, dateModified: updated(p), author, publisher: { '@type': 'Organization', name: 'BRIDGE', url: BASE }, mainEntityOfPage: BASE + url,
  });
  const notice = p.ads.any ? `
    <div class="post-pr"><p>${PR_TEXT}</p>${p.ads.amazon ? `<p>${AMAZON_TEXT}</p>` : ''}</div>` : '';
  return page({
    up: '../../', url, title: p.title, description: p.description, type: 'article', image: p.image,
    head: `<meta property="article:published_time" content="${p.publishedOn}">
<meta property="article:modified_time" content="${updated(p)}">
<script type="application/ld+json">${article}</script>
<script type="application/ld+json">${crumbs([['Home', ''], ['ブログ', 'blog/'], [p.title, url]])}</script>
${ads.head ? ads.head + '\n' : ''}`,
    body: `<header class="page-hero post-hero">
  <div class="page-hero-inner">
    <div class="crumb"><a href="../../index.html">Home</a><span class="sep">/</span><a href="../index.html">ブログ</a></div>
    <h1>${esc(p.title)}</h1>
    <p class="post-meta"><span>${p.category}</span><span>公開 ${day(p.publishedOn)}</span>${p.updatedOn && p.updatedOn !== p.publishedOn ? `<span>更新 ${day(p.updatedOn)}</span>` : ''}</p>${notice}
  </div>
</header>

<main id="main">
<article class="sec post">
  <div class="sec-inner">
    ${p.intro ? `<div class="post-body">${p.intro}</div>` : ''}
    <nav class="post-toc" aria-labelledby="toc-h">
      <h2 id="toc-h">目次</h2>
      <ol class="toc">${p.sections.map((s, i) => `<li><a href="#sec-${i + 1}"><span class="n">${i + 1}</span><span>${esc(s.h)}</span></a></li>`).join('')}</ol>
    </nav>
    ${adSlot(ads, 'top')}
    <div class="post-body">
${p.sections.map((s, i) => `${i === mid ? adSlot(ads, 'middle') + '\n' : ''}<h2 id="sec-${i + 1}">${esc(s.h)}</h2>\n${s.html}`).join('\n')}
    </div>
    ${adSlot(ads, 'bottom')}
    <section class="post-author" aria-labelledby="author-h">
      <h2 id="author-h">著者</h2>
      <p class="name"><a href="../../about/index.html">橋本渉</a></p>
      <p>理学療法士、医科学修士。いまは事業会社で医療経営の数字に責任を持ちながら、BRIDGEで道具を作っています。</p>
    </section>${rel.length ? `
    <section class="post-related" aria-labelledby="related-h">
      <h2 id="related-h">関連記事</h2>
      <ul class="post-list">${rel.map((r) => `<li><a class="t" href="${esc(r.href)}">${esc(r.t)}</a>${r.d ? `<p>${esc(r.d)}</p>` : ''}</li>`).join('')}</ul>
    </section>` : ''}
  </div>
</article>
</main>

`,
  });
}

function renderIndex(posts) {
  /* 記事のある分類だけを並べる(1 本もない分類を、あるように見せない) */
  const description = `${Object.keys(CATEGORIES).filter((c) => posts.some((p) => p.category === c)).join('、')}の記事です。公開日と更新日を付けています。`;
  return page({
    up: '../', url: 'blog/', title: 'ブログ — 医療職のための実務記事', description, type: 'website', image: 'images/ogp.png',
    head: `<script type="application/ld+json">${crumbs([['Home', ''], ['ブログ', 'blog/']])}</script>\n`,
    body: `<header class="page-hero">
  <div class="page-hero-inner">
    <div class="crumb"><a href="../index.html">Home</a><span class="sep">/</span><span>ブログ</span></div>
    <h1>医療職のための実務記事</h1>
    <p class="lead">${description}</p>
  </div>
</header>

<main id="main">
<section class="sec">
  <div class="sec-inner">
    <ul class="post-list" aria-label="記事の一覧">
${posts.map((p) => `      <li><p class="k">${p.category} ／ ${day(p.publishedOn)}${p.ads.any ? ' ／ 広告リンクあり' : ''}</p><h2><a class="t" href="${p.slug}/index.html">${esc(p.title)}</a></h2><p>${esc(p.summary)}</p></li>`).join('\n')}
    </ul>
  </div>
</section>
</main>

`,
  });
}

/* ---- 既存のファイルの中の、印で囲んだ区間。中身が空なら区間ごと無くす。印がなければ anchor の前か後に足す ---- */
export function putRegion(text, start, end, rows, anchor, after) {
  const i = text.indexOf(start);
  const block = rows.length ? [start, ...rows, end, ''].join('\n') : '';
  if (i >= 0) {
    const j = text.indexOf(end, i);
    if (j < 0) fail(`区間の終わりの印がない: ${end.trim()}`);
    return text.slice(0, i) + block + text.slice(j + end.length + 1);
  }
  if (!block) return text;
  const at = text.indexOf(anchor);
  if (at < 0) fail(`区間を足す場所が見つからない: ${anchor.trim()}`);
  const k = after ? at + anchor.length : at;
  return text.slice(0, k) + block + text.slice(k);
}

/* ---- 全体。files: [{slug, md}]。返り値は Map(サイトの根からの道 → 中身) ---- */
export function buildBlog({ files, sitemap, insights, compass, privacy = '', exists = () => true, ads = ADS }) {
  if (Object.values(ads).some((v) => v.trim()) && (!/AdSense/.test(privacy) || /(このサイト自身は|登録はなく、)\s*Cookie [をも]使いません/.test(privacy))) {
    fail('scripts/blog/ads.mjs に広告コードがあるのに、legal/site-privacy.html に AdSense と Cookie の説明がない。先にプライバシーポリシーを改める');
  }
  const own = new Set(files.map((f) => `blog/${f.slug}/index.html`).concat('blog/index.html'));
  const has = (p) => own.has(p) || (!p.startsWith('blog/') && exists(p));
  const posts = files.map(({ slug, md }) => {
    try { return readPost(md, slug, has); } catch (e) { if (e instanceof ImportError) e.message = `${POSTS}/${slug}.md: ${e.message}`; throw e; }
  }).sort((a, b) => (a.publishedOn < b.publishedOn ? 1 : a.publishedOn > b.publishedOn ? -1 : a.slug < b.slug ? -1 : 1));
  if (posts.some((p) => p.ads.any) && !/アフィリエイト/.test(privacy)) {
    fail('広告リンクのある記事があるのに、legal/site-privacy.html にアフィリエイトの説明がない。先にプライバシーポリシーを改める');
  }
  const out = new Map();
  for (const p of posts) out.set(`blog/${p.slug}/index.html`, renderPost(p, posts, has, ads));
  if (posts.length) out.set('blog/index.html', renderIndex(posts));

  const newest = posts.map(updated).sort().at(-1);
  const loc = (path, d) => `  <url><loc>${BASE}${path}</loc><lastmod>${d}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`;
  out.set('sitemap.xml', putRegion(sitemap, '  <!-- blog:auto:start (scripts/blog/build.mjs が生成。手で編集しない) -->', '  <!-- blog:auto:end -->',
    posts.length ? [loc('blog/', newest), ...posts.map((p) => loc(`blog/${p.slug}/`, updated(p)))] : [], '</urlset>', false));
  out.set('insights/index.html', putRegion(insights, '      <!-- blog:auto:start (scripts/blog/build.mjs が生成。手で編集しない) -->', '      <!-- blog:auto:end -->',
    posts.map((p) => `      <li class="be-article" data-category="${CATEGORIES[p.category]}" data-k="${esc(`${p.category} ${p.keywords}`.trim())}"><p class="be-kicker">${CATEGORIES[p.category]} ／ ブログ <time datetime="${p.publishedOn}">${p.publishedOn}</time></p><h3><a href="../blog/${p.slug}/index.html">${esc(p.title)}</a></h3><p class="d">${esc(p.summary)}</p></li>`),
    '<ul class="be-index" aria-labelledby="reading">\n', true));
  /* Compass の結果の「次は、どこへ歩きますか」に出す、いちばん新しいキャリアの記事 1 本。広告は記事の側だけに置く(2027-01-01 社長決定) */
  const career = posts.find((p) => p.category === 'キャリア');
  if (compass !== undefined) out.set('compass/index.html', putRegion(compass, '<!-- blog:auto:start (scripts/blog/build.mjs が生成。手で編集しない) -->', '<!-- blog:auto:end -->',
    career ? [`<script type="application/json" id="cpBlog">${json({ href: `../blog/${career.slug}/index.html`, t: career.title, d: career.summary, ads: career.ads.any })}</script>`] : [], '<script src="../shared/bridge.js" defer></script>', false));
  return out;
}

function main() {
  const check = process.argv.includes('--check');
  const read = (p) => readFileSync(join(REPO, p), 'utf8');
  const files = readdirSync(join(REPO, POSTS)).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().map((f) => ({ slug: f.slice(0, -3), md: read(`${POSTS}/${f}`) }));
  let out;
  try {
    out = buildBlog({ files, sitemap: read('sitemap.xml'), insights: read('insights/index.html'), compass: read('compass/index.html'), privacy: read('legal/site-privacy.html'), exists: (p) => existsSync(join(REPO, p)) });
  } catch (e) {
    if (!(e instanceof ImportError)) throw e;
    console.error('書き出していません — ' + e.message);
    return 1;
  }
  /* 原稿を消した記事のページ。この build が作った印のあるものだけを対象にする */
  const stale = ['blog/index.html', ...readdirSync(join(REPO, 'blog'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `blog/${d.name}/index.html`)]
    .filter((p) => !out.has(p) && existsSync(join(REPO, p)) && read(p).includes(MARK));
  const changed = [...out].filter(([p, s]) => !existsSync(join(REPO, p)) || read(p) !== s).map(([p]) => p);
  if (check) {
    if (!changed.length && !stale.length) { console.log(`OK — ブログ ${files.length} 本、生成物は原稿と同じ`); return 0; }
    console.error(`NG — 原稿と生成物がずれている(node scripts/blog/build.mjs で直す)\n  ${[...changed, ...stale.map((p) => p + '(原稿がない)')].join('\n  ')}`);
    return 1;
  }
  for (const p of changed) { mkdirSync(dirname(join(REPO, p)), { recursive: true }); writeFileSync(join(REPO, p), out.get(p)); }
  for (const p of stale) {
    rmSync(join(REPO, p));
    const dir = dirname(join(REPO, p));
    if (p !== 'blog/index.html' && !readdirSync(dir).length) rmdirSync(dir); // 手で置いたファイルがあれば残す
  }
  console.log(`ブログ ${files.length} 本。書き出し ${changed.length} 件、削除 ${stale.length} 件${[...changed, ...stale].map((p) => '\n  ' + p).join('')}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
