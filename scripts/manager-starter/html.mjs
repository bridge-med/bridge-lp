/* ================================================================
   医療管理職スターター — 生成用の共通レイアウト・部品
   scripts/medops/html.mjs をフォーク。変更したら
   `node scripts/manager-starter/build.mjs` で全ページ再生成。
   ブランド名・価格・ナビは manager-starter/data/site.mjs から取る。
   ================================================================ */
import { SITE, NAV, FOOTER_LINKS, FORMATS, PROFESSIONS, EXPERIENCE, fmtPrice } from '../../manager-starter/data/site.mjs';
import { CATEGORIES } from '../../manager-starter/data/categories.mjs';
import { publishedProfessions } from '../../manager-starter/data/professions.mjs';

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const formatLabel = (id) => (FORMATS.find((f) => f.id === id) || {}).label || id;
/* ファイルの形式(Word・Excel)は配布していないので、無料テンプレの面には出さない(第15条・biz 2026-10-11)。
   データの formats には旗として残し、ファイルができたらここを外す */
export const FILE_FORMATS = new Set(['excel', 'word']);
export const typeFormats = (t) => (t.formats || []).filter((f) => !FILE_FORMATS.has(f));
export const filterFormats = () => FORMATS.filter((f) => !FILE_FORMATS.has(f.id));
export const hasCopy = (t) => !!(t.content && (t.content.groups || t.content.letters));
export const formatChips = (t) =>
  typeFormats(t).slice(0, 2).map((f) => `<span class="chip">${esc(formatLabel(f))}</span>`).join('') +
  (hasCopy(t) ? '<span class="chip">コピーして使える</span>' : '');
export const profLabel = (id) => (PROFESSIONS.find((p) => p.id === id) || {}).label || id;
export const expLabel = (id) => (EXPERIENCE.find((e) => e.id === id) || {}).label || id;
export const catName = (id) => (CATEGORIES.find((c) => c.id === id) || {}).name || '';
export const catShort = (id) => (CATEGORIES.find((c) => c.id === id) || {}).short || '';
export const dateJp = (iso) => iso ? iso.replace(/-/g, '/') : '';
export const dateNum = (iso) => iso ? Number(iso.replace(/-/g, '')) : 0;

/* ノート+チェックのファビコン(medopsのクリップボードとは別図案) */
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23FBFAF7'/%3E%3Cpath d='M14 14h30a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H14z' fill='none' stroke='%2316233E' stroke-width='3.4'/%3E%3Cpath d='M14 14v40M22 24h18M22 32h18M22 40h10' stroke='%2316233E' stroke-width='3' stroke-linecap='round'/%3E%3Cpath d='M40 40l4 5 8-10' stroke='%23A98F63' stroke-width='3.4' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

const THEME_SCRIPT = "(function(){var t=null;try{t=localStorage.getItem('bridge-theme')}catch(e){}if(t!=='dark'&&t!=='light'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-theme',t)})();"
  /* 検索の言葉は「#q=」で渡す(ms.js)。前に配った ?q= ?cat= のリンクも受け、GoatCounter には送らない(プライバシーポリシー)。
     count.js は location.search を送るため、読み込みの前に退避して URL から消す。
     残すのは、どこから来たかの印(utm_source / utm_medium / utm_campaign。値は英数字と _ . - の64字まで)だけ。
     ms.js は window.__bridgeQuery を読む。 */
  + "(function(){var s=location.search;window.__bridgeQuery=s;if(!s)return;try{var k=s.slice(1).split('&').filter(function(p){return /^utm_(source|medium|campaign)=[A-Za-z0-9_.-]{1,64}$/.test(p)});history.replaceState(history.state,'',location.pathname+(k.length?'?'+k.join('&'):'')+location.hash)}catch(e){window.__bridgeNoCount=1;window.goatcounter={no_onload:true,no_events:true}}})();";

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho+B1:wght@600;700&family=Noto+Sans+JP:wght@400;500;700&family=Inter:wght@500;600;700&display=swap" rel="stylesheet">';

const ICON_SEARCH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
const ICON_MOON = '<svg class="icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>';
const ICON_SUN = '<svg class="icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

const searchForm = (root, id) =>
  `<form class="mo-search-form" data-search action="${root}templates/index.html" method="get" role="search">
    <input type="search" placeholder="困りごとで検索" aria-label="サイト内検索" id="${id}">
    <button type="submit" aria-label="検索する">${ICON_SEARCH}</button>
  </form>`;

const header = (root, page) => `
<header class="mo-header">
  <div class="mo-header-in">
    <a class="mo-brand" href="${root}index.html">
      <span class="name">${esc(SITE.name)}</span>
      <span class="by">by ${esc(SITE.parent.name)}</span>
    </a>
    <nav class="mo-nav" aria-label="メインナビゲーション">
      ${NAV.map((n) => `<a href="${root}${n.href}"${n.id === page ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`).join('\n      ')}
    </nav>
    ${searchForm(root, 'hSearch')}
    <button class="mo-theme" id="moTheme" aria-label="ライト/ダークモード切り替え">${ICON_MOON}${ICON_SUN}</button>
    <button class="mo-burger" id="moBurger" aria-label="メニューを開く" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
  </div>
  <nav class="mo-drawer" aria-label="モバイルメニュー">
    ${searchForm(root, 'dSearch')}
    ${NAV.map((n) => `<a href="${root}${n.href}">${esc(n.label)}</a>`).join('\n    ')}
    <a href="${root}guide/index.html">初めての方へ</a>
    ${publishedProfessions().length ? '<div class="sub">職種別</div>\n    ' + publishedProfessions().map((p) => `<a href="${root}professions/${p.slug}/index.html">${esc(p.title)}</a>`).join('\n    ') : ''}
    <div class="sub">その他</div>
    <a href="${root}about/index.html">運営者について</a>
    <a href="${root}faq/index.html">よくある質問</a>
    <a href="${root}${SITE.sibling.href}">${esc(SITE.sibling.name)}</a>
    <a href="${root}../index.html">${esc(SITE.parent.name)}(運営プロジェクト)</a>
  </nav>
</header>`;

const footer = (root) => `
<footer class="mo-footer">
  <div class="wrap">
    <div class="mo-footer-grid">
      <div class="fb">
        <div class="name">${esc(SITE.name)}</div>
        <p>${esc(SITE.description)}</p>
        <p class="parent">${esc(SITE.parent.name)}(理学療法士・橋本渉の個人プロジェクト)が公開している道具のひとつです。<a href="${root}../products/index.html">ほかの道具の一覧 →</a></p>
      </div>
      <div>
        <div class="fh">コンテンツ</div>
        ${FOOTER_LINKS.content.map((l) => `<a href="${root}${l.href}">${esc(l.label)}</a>`).join('\n        ')}
      </div>
      <div>
        <div class="fh">テーマ</div>
        ${CATEGORIES.map((c) => `<a href="${root}templates/index.html?cat=${c.id}">${esc(c.short)}</a>`).join('\n        ')}
      </div>
      <div class="fl">
        <div class="fh">サイトについて</div>
        ${FOOTER_LINKS.about.map((l) => `<a href="${root}${l.href}">${esc(l.label)}</a>`).join('\n        ')}
        ${FOOTER_LINKS.legal.map((l) => `<a href="${root}${l.href}">${esc(l.label)}</a>`).join('\n        ')}
      </div>
    </div>
    <div class="base">
      <span>© 2026 ${esc(SITE.parent.name)}. All rights reserved.</span>
      <span>本サイトの資料は編集して使う前提のひな形です。労務・法律・人事の個別判断は所属法人の規程と専門家へご確認ください。</span>
    </div>
  </div>
</footer>`;

export const breadcrumbs = (root, items) =>
  `<nav class="crumbs wrap" aria-label="パンくず">` +
  [`<a href="${root}index.html">ホーム</a>`,
    ...items.map(([label, href]) => href ? `<a href="${root}${href}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`),
  ].join('<span class="sep" aria-hidden="true">/</span>') + `</nav>`;

export const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [['ホーム', '']].concat(items).map(([name, path], i) => ({
    '@type': 'ListItem', position: i + 1, name,
    item: SITE.baseUrl + (path || '').replace(/index\.html$/, ''),
  })),
});

/* og:image はサイト共通の画像(images/ogp.png、1200×630)。baseUrl の一つ上がサイトの根 */
const OG_IMAGE = new URL('../images/ogp.png', SITE.baseUrl).href;

const jsonld = (objs) => objs.filter(Boolean).map((o) =>
  `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');

export function page({ path, title, description, pageId, event, body, ld = [], module = '', head = '', hasSticky = false, isHome = false, ogType = 'website' }) {
  const depth = path.split('/').length - 1;
  const root = '../'.repeat(depth);
  const url = SITE.baseUrl + path.replace(/index\.html$/, '');
  const fullTitle = isHome
    ? `${SITE.name} — 医療専門職の新任管理職のための実務サービス`
    : `${title} | ${SITE.name}`;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta name="twitter:card" content="summary_large_image">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<script>${THEME_SCRIPT}</script>
${FONTS}
<link rel="stylesheet" href="${root}assets/ms.css">${head}
<link rel="icon" type="image/svg+xml" href="${FAVICON}">
${jsonld(ld)}
</head>
<body${pageId ? ` data-page="${pageId}"` : ''}${event ? ` data-event="${event}"` : ''}${hasSticky ? ' class="has-sticky"' : ''}>
${header(root, pageId)}
<main>
${body}
</main>
${footer(root)}
<script src="${root}../shared/usage.js" defer></script>
<script src="${root}assets/ms.js" defer></script>
${module ? `<script type="module" src="${root}${module}"></script>\n` : ''}</body>
</html>
`;
}

/* ---- カード部品 ---- */

export const tplCard = (t, root) => {
  const text = [t.title, t.summary, catName(t.categoryId), typeFormats(t).map(formatLabel).join(' ')].join(' ').toLowerCase();
  return `<a class="tpl-card" href="${root}templates/${t.slug}/index.html"
   data-cat="${t.categoryId}" data-free="1"
   data-profs="${(t.targetProfessions || []).join(' ')}" data-exp="${(t.experience || []).join(' ')}"
   data-formats="${typeFormats(t).join(' ')}" data-text="${esc(text)}"
   data-priority="${t.priority || 99}" data-pub="${dateNum(t.publishedAt)}" data-upd="${dateNum(t.updatedAt)}">
    <span class="top">
      <span class="badge free">無料</span>
      <span class="badge cat">${esc(catShort(t.categoryId))}</span>
    </span>
    <span class="t">${esc(t.title)}</span>
    <span class="d">${esc(t.summary)}</span>
    <span class="meta">
      ${formatChips(t)}
      <span>更新 ${dateJp(t.updatedAt)}</span>
    </span>
  </a>`;
};

export const artCard = (a, root, attrs = '') => `<a class="art-card" href="${root}articles/${a.slug}/index.html" data-cat="${a.categoryId}"${attrs}>
    <span class="meta"><span class="badge cat">${esc(catShort(a.categoryId))}</span><span class="badge free">記事</span></span>
    <span class="t">${esc(a.title)}</span>
    <span class="d">${esc(a.description)}</span>
    <span class="meta"><span>更新 ${dateJp(a.updatedAt)}</span></span>
  </a>`;

/* ---- 端末に置く記録の操作(最初の90日・押して印を付けるチェックリスト)。画面のつなぎは assets/record.mjs の connect ---- */
export const recordNotice = (noJs) => `<p class="d-notice" id="dNotice" role="status" hidden></p>
  <noscript><p class="d-notice">${noJs} JavaScript が必要です。項目はこのまま読めて、印刷できます。</p></noscript>`;
export const recordTools = ({ what, gap = '間が空くときは、控えを書き出しておいてください。', care = '' }) => `<footer class="d-data">
    <p>${what}はこの端末のブラウザにだけ保存し、外へは送りません。ブラウザの記録を消すと一緒に消えます。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。${gap}別の端末へも、控えで移せます。</p>
    <p>${care}共用の端末では、使い終わったら${what}を消してください。</p>
    <div class="d-actions d-need-js" hidden>
      <button type="button" class="btn ghost small" id="dExport">控えを書き出す</button>
      <label class="btn ghost small d-file">控えを読み込む<input type="file" id="dImport" accept=".json,application/json"></label>
      <button type="button" class="btn ghost small" id="dClear">この端末の記録を消す</button>
      <span id="dDataMsg" role="status"></span>
      <button type="button" class="btn ghost small" id="dUndo" hidden>元に戻す</button>
    </div>
  </footer>
  <div class="d-save" id="dSave" hidden>
    <p id="dSaveText" role="alert"></p>
    <button type="button" class="btn primary small" id="dRetry">もう一度保存する</button>
    <button type="button" class="btn ghost small" id="dSaveExport">控えを書き出す</button>
  </div>`;

/* ---- 無料テンプレ本文の描画 ---- */
const itemOf = (it) => (typeof it === 'string' ? { t: it } : it);
/* 一覧の文。「月1回」「週2日以上」は、途中で折らない */
const itemText = (i) => `<span class="tx">${`${esc(i.t)}${i.note ? `<span class="note">${esc(i.note)}</span>` : ''}`.replace(/[月週年日]\d+[回日分](?:以上)?/g, '<span class="nb">$&</span>')}</span>`;
/* 画面で押して印を付けられるシートか('month' は月ごと) */
export const isPress = (t) => !!(t.content && t.content.press);
export const tplActions = (t) => (t.content && t.content.groups
  ? `<p class="tpl-act"><button class="btn ghost small" data-copy-target="tpl-body-${t.id}">この内容をテキストでコピー</button><button class="btn ghost small" data-print>印刷する</button><span>コピーはWordやメールに貼って編集できます。${isPress(t) ? '印は、コピーにも紙にも入ります。' : ''}</span></p>`
  : '');
/* コピーした文の先頭の印。文例は、そのまま貼れるように何も付けない */
const markOf = (g) => (g.as === 'check' ? '□ ' : g.as === 'sample' ? '' : '・');
export const contentHtml = (t) => {
  const c = t.content;
  if (!c) return '';
  let html = c.intro ? `<p>${esc(c.intro)}</p>` : '';
  if (isPress(t)) {
    const keys = c.groups.flatMap((g) => (g.as === 'check' ? g.items.map((i) => i.k) : []));
    if (keys.some((k) => !k) || new Set(keys).size !== keys.length) throw new Error(`${t.id}: 印を付ける項目の k が無いか、重なっている`);
    const monthly = c.press === 'month';
    return `${html}
    <div class="cl-rec" id="clCheck" data-id="${t.id}" data-name="${esc(t.shortTitle || t.title)}"${monthly ? ' data-monthly="1"' : ''}>
  ${recordNotice('印を残すには')}
  ${monthly ? '<p class="d-need-js" hidden>いま付けるのは、<b id="clMonth"></b>の印です。前の月の印は、下の紙に並びます。</p>' : ''}
  <div id="tpl-body-${t.id}">${c.groups.map((g, gi) => `
      <div class="cl-group" role="group" aria-labelledby="clg-${gi}">
        <div class="h" id="clg-${gi}">${esc(g.title)}</div>
        <ul class="cl press">
          ${g.items.map((i) => `<li><label><input type="checkbox" data-k="${i.k}" disabled>${itemText(i)}</label><span class="d-date"></span></li>`).join('\n          ')}
        </ul>
      </div>`).join('')}
  </div>
  <p class="cl-count d-need-js" id="clCount" aria-live="polite" hidden></p>
  ${tplActions(t)}
  ${recordTools({ what: '印', ...(monthly ? { gap: '月に1回の点検では消えやすいので、印を付けたら、控えを書き出すか印刷して残してください。' } : {}) })}
    </div>`;
  }
  if (c.groups) {
    html += `<div id="tpl-body-${t.id}">` + c.groups.map((g, gi) => {
      const items = g.items.map(itemOf);
      const id = `tpl-part-${t.id}-${gi}`;
      const part = g.as === 'sample' ? ['文例をコピー', items.map((i) => i.t).join('\n')]
        : g.as === 'cols' ? ['表の見出しをコピー(Excelに貼れます)', items.map((i) => i.t).join('\t') + '\n' + items.map((i) => i.note || '').join('\t')]
          : null;
      return `
      <div class="cl-group" data-mark="${markOf(g)}">
        <div class="h">${esc(g.title)}</div>
        <ul class="cl">
          ${items.map((i) => `<li><span class="box" aria-hidden="true"></span>${itemText(i)}</li>`).join('\n          ')}
        </ul>${part ? `
        <button class="btn ghost small cl-copy" data-copy-text="${id}">${part[0]}</button>
        <pre id="${id}" hidden>${esc(part[1])}</pre>` : ''}
      </div>`;
    }).join('') + '</div>';
    html += `<p style="margin-top:18px"><button class="btn ghost small" data-copy-target="tpl-body-${t.id}">この内容をテキストでコピー</button></p>`;
  }
  return html;
};

/* ---- 印刷の紙(A4 1枚)。画面には同じものを縮めて出す。寸法はすべて em(紙の 10pt が 1em) ---- */
export const paperHtml = (t) => {
  const c = t.content;
  const s = c && c.sheet;
  if (!s) return '';
  const groups = c.groups.map((g) => ({ ...g, items: g.items.map(itemOf).filter((i) => i.p !== false) }));
  const of = (as) => groups.filter((g) => g.as === as);
  const label = (i) => esc(i.t.replace(/[:：]$/, ''));
  const hint = (i) => { const n = i.p ?? i.note; return n ? `<small>${esc(n)}</small>` : ''; };
  const blank = (n) => `<i style="height:${n}em"></i>`;
  const body = [];

  const cols = of('cols')[0];
  if (cols) {
    body.push(`<table class="pp-grid" style="--rh:${s.rh || 3.4}em"><colgroup><col style="width:3%">${s.w.map((w) => `<col style="width:${w * 0.97}%">`).join('')}</colgroup>
      <thead><tr><th></th>${cols.items.map((i) => `<th>${label(i)}${hint(i)}</th>`).join('')}</tr></thead>
      <tbody>${Array.from({ length: s.rows }, (_, n) => `<tr><td>${n + 1}</td>${'<td></td>'.repeat(cols.items.length)}</tr>`).join('')}</tbody></table>`);
  }
  const checks = of('check');
  if (checks.length) {
    const extra = s.marks ? s.marks : s.memo ? 1 : 0;
    const head = s.marks ? Array.from({ length: s.marks }, () => `<th class="pp-m">${esc(s.markHead)}</th>`).join('') : s.memo ? `<th class="pp-memo">${esc(s.memo)}</th>` : '';
    /* 行の高さは、残りの紙面を行の数で割る(書き込む余白を最大に。上限 6em) */
    const rows = checks.reduce((n, g) => n + g.items.length, s.markSum ? 1 : 0);
    const rh = extra ? Math.min(6, (64 - checks.length * 2.4) / rows).toFixed(2) : 2;
    body.push(`<table class="pp-check${extra ? '' : ' pp-one'}" style="--rh:${rh}em">${checks.map((g, gi) => `
      <tbody><tr class="pp-g"><th>${esc(g.title)}</th>${extra ? (gi === 0 || s.memo ? head : '<th></th>'.repeat(extra)) : ''}</tr>
      ${g.items.map((i) => `<tr${i.k ? ` data-k="${i.k}"` : ''}><td>${s.marks ? '' : '<b class="pp-box"></b>'}<span>${esc(i.t)}${hint(i)}</span></td>${'<td></td>'.repeat(extra)}</tr>`).join('')}</tbody>`).join('')}
      ${s.markSum ? `<tbody><tr class="pp-sum"><td>${esc(s.markSum)}</td>${'<td></td>'.repeat(extra)}</tr></tbody>` : ''}</table>`);
  }
  for (const g of groups) {
    if (g.as === 'ask') body.push(`<div class="pp-ask"><h3>${esc(g.title)}</h3>${g.items.map((i) => `<p>${esc(i.t)}</p>${blank(2.4)}`).join('')}</div>`);
    if (g.as === 'write') body.push(`<div class="pp-write">${of('ask').length ? `<h3>${esc(g.title)}</h3>` : ''}${g.items.map((i) => `<h4>${label(i)}${hint(i)}</h4>${blank((s.lines || 1.6) * 1.9)}`).join('')}</div>`);
    if (!g.as) body.push(`<div class="pp-list"><h3>${esc(g.title)}</h3><ul>${g.items.map((i) => `<li>${esc(i.t)}${hint(i)}</li>`).join('')}</ul></div>`);
  }
  const tips = s.tips === false ? [] : of('tips');
  if (tips.length) body.push(`<dl class="pp-tips">${tips.map((g) => `<div><dt>${esc(g.title)}</dt><dd>${g.items.map((i) => esc(i.t)).join(' / ')}</dd></div>`).join('')}</dl>`);

  return `<figure class="paper-wrap${s.land ? ' land' : ''}">
      <div class="paper" aria-hidden="true">
        <div class="pp-top"><h2>${esc(s.title || t.title)}</h2><p>${s.head.map((h) => `<span>${esc(h)}<i></i></span>`).join('')}</p></div>
        ${s.lead === false || !c.intro ? '' : `<p class="pp-lead">${esc(c.intro)}</p>`}
        ${body.join('\n        ')}
      </div>
      <figcaption>印刷すると、この紙が A4 ${s.land ? '横' : '縦'}で1枚出ます。</figcaption>
    </figure>`;
};
/* 横置きの紙は、この頁だけ用紙の向きを変える */
export const paperPageCss = (t) => (t.content && t.content.sheet && t.content.sheet.land ? '<style media="print">@page{size:A4 landscape;margin:12mm}</style>' : '');
