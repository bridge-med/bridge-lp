#!/usr/bin/env node
/* ================================================================
   医療管理実務ライブラリ — サイト生成スクリプト
   使い方: node scripts/medops/build.mjs
   medops/data/*.mjs を唯一の情報源として、medops/ 配下の全HTMLを
   静的生成し、ルートの sitemap.xml のマーカー区間を更新する。
   公開物は純粋な静的ファイル(実行時のビルドはない)。
   コンテンツ追加の手順は medops/README.md を参照。
   ================================================================ */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE, ROLES, fmtPrice } from '../../medops/data/site.mjs';
import { CATEGORIES } from '../../medops/data/categories.mjs';
import { TEMPLATES, publishedTemplates } from '../../medops/data/templates.mjs';
import { ARTICLES, publishedArticles } from '../../medops/data/articles.mjs';
import {
  esc, page, breadcrumbs, breadcrumbLd, tplCard, artCard, catName, dateJp, gcClick, tplGcAttr, tplEvent,
} from './html.mjs';
import { SHEETS } from '../../medops/data/sheets.mjs';
import { DOMAINS, domainsOf } from '../../medops/data/domains.mjs';
import { validateSheet, sheetHtml, flowHtml, judgeHtml, exampleHtml, pitfallsHtml, contactsHtml, sourcesHtml, hasSources } from './sheet.mjs';
import { validateArticles, validateToolLinks, publishedDate, updatedDate, KINDS, isEventName } from '../articles/validate.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = (path, html) => {
  const abs = join(repo, 'medops', path);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, html);
  written.push(path);
};
const written = [];
/* sitemap の lastmod を記事の updatedOn で決める URL(欄のある記事だけ。ほかは既存の決め方=git の日付の持ち越し) */
const lastmodOf = new Map();

const tpls = publishedTemplates();
/* 日付は、管理台帳の名(publishedOn / updatedOn)があればそれを、なければ既存の名(publishedAt / updatedAt)を読む */
const arts = publishedArticles().map((a) => ({ ...a, publishedAt: publishedDate(a), updatedAt: updatedDate(a) }));
const paidTpls = tpls.filter((t) => !t.isFree);
const catCount = (id) => tpls.filter((t) => t.categoryId === id).length + arts.filter((a) => a.categoryId === id).length;
const tplById = (id) => tpls.find((t) => t.id === id);
const artById = (id) => arts.find((a) => a.id === id);
const E = SITE.events;
/* 公開中の書式がある領域だけを出す(第14条) */
const domains = DOMAINS.map((d) => ({ ...d, rows: d.rows.filter((r) => tplById(r.tpl)) })).filter((d) => d.rows.length);

/* ---- 公開の門(docs/articles.md)。満たさなければ、何も書き出さずに失敗する ---- */
{
  const linkOpts = { sellable: SITE.sellableProducts || [], exists: (p) => existsSync(join(repo, p)) };
  const errs = validateArticles(ARTICLES, { section: SITE.slug, ...linkOpts });
  for (const c of CATEGORIES) errs.push(...validateToolLinks(`カテゴリー ${c.id}`, c.relatedTools, c.relatedProducts, { prefix: `${SITE.slug}-to-`, ...linkOpts }));
  for (const t of tpls) if (t.isFree && !isEventName(tplEvent(t))) errs.push(`テンプレート ${t.id}: 計測の名前「${tplEvent(t)}」が 40 字を超えるか、形が違う。eventKey に短い固定の名を書く`);
  for (const t of tpls) if (t.isFree && !SHEETS[t.id]) errs.push(`テンプレート ${t.id}: 中身が sheets.mjs にない`);
  for (const [id, S] of Object.entries(SHEETS)) errs.push(...validateSheet(id, S));
  for (const d of DOMAINS) for (const r of d.rows) if (!TEMPLATES.some((t) => t.id === r.tpl)) errs.push(`用事の一覧 ${d.id}: 「${r.tpl}」がない`);
  if (errs.length) {
    console.error('medops: 公開の門を通らないので、生成しません\n  - ' + errs.join('\n  - '));
    process.exit(1);
  }
}

/* 「関連する道具」— 本文の後の控えめな案内(道具と商品を合わせて 2 行まで。売り込みの文にしない)。
   href はサイトの根からの道。event は HTML に書く固定の名前で、押した数だけを数える(docs/analytics.md) */
const toolsNote = (root, x) => {
  const rows = [...(x.relatedTools || []), ...(x.relatedProducts || [])];
  if (!rows.length) return '';
  return `
<aside class="wrap tools-note" aria-labelledby="tools-note-h">
  <div class="text-wrap">
    <div class="h" id="tools-note-h">関連する道具</div>
    <ul>
      ${rows.map((r) => `<li><a href="${root}../${esc(r.href)}"${gcClick(r.event, `${r.label} へ進む`)}>${esc(r.label)}</a>${r.note ? ` — ${esc(r.note)}` : ''}</li>`).join('\n      ')}
    </ul>
  </div>
</aside>`;
};

/* 関連コンテンツ(公開中のものだけを描画。draftへのリンクは作らない) */
const relatedSection = (root, tplIds = [], artIds = []) => {
  const ts = (tplIds || []).map(tplById).filter(Boolean);
  const as = (artIds || []).map(artById).filter(Boolean);
  if (!ts.length && !as.length) return '';
  return `
  <section class="related wrap">
    ${ts.length ? `<h2 class="h">次に使う書式</h2><div class="li">${ts.map((t) => tplCard(t, root)).join('')}</div>` : ''}
    ${as.length ? `<h2 class="h">関連する記事</h2><div class="li">${as.map((a) => artCard(a, root)).join('')}</div>` : ''}
  </section>`;
};

/* 記事の末尾の「関連する記事」を2本にそろえる。手で選んだ relatedArticleIds を先に置き、足りない分だけ、
   同じ分類(categoryId)の公開中の記事から data の並び順で機械的に足す。同じ分類にほかの記事がなければ足さない */
const articleRelatedIds = (a, n = 2) => {
  const ids = (a.relatedArticleIds || []).filter((id) => id !== a.id && artById(id));
  for (const b of arts) {
    if (ids.length >= n) break;
    if (b.id !== a.id && b.categoryId === a.categoryId && !ids.includes(b.id)) ids.push(b.id);
  }
  return ids;
};

/* ================================================================
   トップページ
   ================================================================ */
{
  const root = '';
  const body = `
<div class="wrap home">
  <h1>${esc(SITE.tagline)}</h1>
  <p class="home-lead">診療所の開業から閉院まで、医療管理の用事ごとに、画面で記入できる書式をまとめました。届出の期限は法令と通知で確かめ、出典を付けています。${paidTpls.length ? '' : '登録は要りません。すべて無料です。'}</p>
  <form class="home-search" data-search action="templates/index.html" method="get" role="search">
    <input type="search" aria-label="書式と記事を検索" placeholder="例: 閉院、麻薬、退職" id="homeQ">
    <button class="btn primary" type="submit">探す</button>
  </form>
  <section id="themes" aria-labelledby="themes-h">
    <h2 id="themes-h">いまの用事から選ぶ</h2>
    <div class="ix">${domains.map((d) => `
      <section class="ix-d" id="d-${d.id}" aria-labelledby="dh-${d.id}"><h3 id="dh-${d.id}">${esc(d.label)}</h3>
        <ul>${d.rows.map((r) => { const t = tplById(r.tpl); return `<li><a href="templates/${t.slug}/index.html"><span class="ix-s">${esc(r.say)}</span><span class="ix-t">${esc(t.title)}</span></a></li>`; }).join('')}</ul>
      </section>`).join('')}
    </div>
  </section>
  <section class="home-sec" aria-labelledby="art-h">
    <h2 id="art-h">進め方を読む</h2>
    <div class="li li-2">${arts.map((a) => artCard(a, root)).join('')}</div>
  </section>
  <section class="home-sec home-note">
    <h2>使う前に</h2>
    <p>書式は、段取りを整理するためのひな形です。届出の要否や個別の判断は、所管の窓口と専門家に確認してください(<a href="legal/disclaimer.html">免責事項</a>)。記入した内容は、お使いの端末の中だけに残ります。</p>
    <p>${esc(SITE.sibling.lead)}は、<a href="${SITE.sibling.href}">${esc(SITE.sibling.name)}</a>へ。作っている人は<a href="about/index.html">運営者について</a>に書いています。</p>
  </section>
</div>`;

  out('index.html', page({
    path: 'index.html',
    title: '',
    isHome: true,
    description: SITE.description,
    pageId: 'home',
    event: E.VIEW_HOME,
    body,
    ld: [{
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE.name,
      url: SITE.baseUrl,
      description: SITE.description,
      publisher: { '@type': 'Organization', name: SITE.parent.name },
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: SITE.baseUrl + 'templates/index.html#q={search_term_string}' },
        'query-input': 'required name=search_term_string',
      },
    }],
  }));
}

/* ================================================================
   テンプレート一覧(絞り込み・並び替え・横断検索の受け口)
   ================================================================ */
{
  const root = '../';
  const body = `
${breadcrumbs(root, [['書式', null]])}
<div class="wrap page-head flat">
  <h1>書式の一覧</h1>
  <p class="lead">画面で記入して、印刷・CSV・文字で持ち出せます。</p>
</div>
<div class="wrap">
  <div class="filters" role="search" aria-label="書式と記事を絞り込む">
    <label class="fq"><span>言葉で探す</span><input type="search" id="fQ" placeholder="例: 統合 チェックリスト" autocomplete="off"></label>
    <label><span>用事</span><select id="fDom"><option value="">すべて</option>${domains.map((d) => `<option value="${d.id}">${esc(d.label)}</option>`).join('')}</select></label>
    <label><span>使う人</span><select id="fRole"><option value="">すべて</option>${ROLES.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join('')}</select></label>
    <p class="fstat"><span id="fCount" role="status"></span><button type="button" class="btn-text" id="fReset" hidden>条件を外す</button></p>
  </div>
  <noscript><p class="small">絞り込みには JavaScript が要ります。一覧はこのまま使えます。</p></noscript>
  <section aria-labelledby="tplH" id="tplSec">
    <h2 class="li-h" id="tplH">書式</h2>
    <div class="li" id="tplList">
    ${domains.flatMap((d) => d.rows.map((r) => r.tpl)).filter((id, n, a) => a.indexOf(id) === n).map(tplById)
      .concat(tpls.filter((t) => !domainsOf(t.id).length)).map((t) => tplCard(t, root, true)).join('\n    ')}
    </div>
  </section>
  <section aria-labelledby="artH" id="artSec">
    <h2 class="li-h" id="artH">記事</h2>
    <div class="li" id="artList2">
    ${arts.map((a) => artCard(a, root)).join('\n    ')}
    </div>
  </section>
  <div class="empty" id="fEmpty" hidden>
    <p class="t">条件に合うものがありません</p>
    <p>言葉を短くするか、<a href="${root}index.html#themes">用事の一覧</a>から選んでください。</p>
  </div>
</div>`;

  out('templates/index.html', page({
    path: 'templates/index.html',
    title: '書式の一覧',
    description: '医療管理の実務で使う書式の一覧。開業・承継・統合・閉院・採用・退職・医療安全・在宅医療・リハビリなどのチェックリストと工程表を、用事と使う人で絞り込めます。',
    pageId: 'templates',
    event: E.VIEW_TEMPLATE,
    body,
    ld: [breadcrumbLd([['書式', 'templates/index.html']])],
  }));
}

/* ================================================================
   テンプレート詳細
   ================================================================ */
for (const t of tpls) {
  const root = '../../';
  const path = `templates/${t.slug}/index.html`;
  const crumb = [['書式', 'templates/index.html'], [t.shortTitle || t.title, null]];
  const metaBar = `
  <div class="meta-bar">
    ${t.version ? `<span>版 <b>${esc(t.version)}</b></span>` : ''}
    <span>公開 <b>${dateJp(t.publishedAt)}</b></span>
    <span>更新 <b>${dateJp(t.updatedAt)}</b></span>
    ${t.effectiveDate ? `<span>制度基準日 <b>${dateJp(t.effectiveDate)}</b></span>` : ''}
  </div>`;
  const sideMeta = `
    <div class="side-box">
      <div class="h">この資料について</div>
      <dl>
        <dt>テーマ</dt><dd>${esc(catName(t.categoryId))}</dd>
        <dt>対象</dt><dd>${(t.targetRoles || []).map((r) => esc((ROLES.find((x) => x.id === r) || {}).label || r)).join('、')}</dd>
        ${t.includedFiles ? `<dt>ファイル数</dt><dd>${t.includedFiles.length}ファイル</dd>` : ''}
        ${t.estimatedTime ? `<dt>所要時間</dt><dd>${esc(t.estimatedTime)}</dd>` : ''}
      </dl>
    </div>`;

  let main = '';
  let side = '';
  let ld;
  let hasSticky = false;
  let extra = '';

  if (t.isFree) {
    ld = {
      '@context': 'https://schema.org', '@type': 'CreativeWork',
      name: t.title, description: t.summary, inLanguage: 'ja',
      isAccessibleForFree: true, datePublished: t.publishedAt, dateModified: t.updatedAt,
      author: { '@type': 'Person', name: '橋本渉' },
      url: SITE.baseUrl + path.replace(/index\.html$/, ''),
    };
  } else {
    const p = SITE.pricing.flagship;
    hasSticky = true;
    main = `
    <div class="prose">
      <p>${esc(t.description)}</p>
      <h2 id="problems">こんな状況のときに</h2>
      <ul>${(t.problems || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2 id="outcomes">この資料でできること</h2>
      <ul>${(t.outcomes || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2 id="limitations">解決できないこと</h2>
      <ul>${(t.limitations || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2 id="files">含まれるファイル(全${t.includedFiles.length}点)</h2>
      <ul class="files">
        ${t.includedFiles.map((f, i) => `<li><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="fn">${esc(f.name)}</span><span class="fp">${esc(f.purpose)}</span><span class="chip">${esc(f.format)}</span></li>`).join('\n        ')}
      </ul>
      <h2 id="sample">サンプル</h2>
      <div class="sample-table">
        <div class="cap">${esc(t.sample.title)} — ${esc(t.sample.note)}</div>
        <div class="scroll"><table>
          <thead><tr>${t.sample.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${t.sample.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n          ')}</tbody>
        </table></div>
      </div>
      <h2 id="usage">使い方</h2>
      <ol>${t.usageSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <h2 id="inputs">導入前に準備する情報</h2>
      <ul>${t.requiredInputs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <h2 id="faq">よくある質問</h2>
      <div class="faq">
        ${t.faq.map((f) => `<details><summary>${esc(f.q)}</summary><div class="a">${esc(f.a)}</div></details>`).join('\n        ')}
      </div>
      <h2 id="license">利用条件</h2>
      <ul>
        <li>利用範囲: ${esc(t.license.scope)}</li>
        <li>再配布・転売: できません</li>
        <li>商用利用: ${esc(t.license.commercial)}</li>
      </ul>
      <div class="notice"><div class="h">確認のお願い</div>${esc(t.reviewNote)} テンプレートに患者情報・個人情報を記入する場合は、自院の情報管理規程に従い、外部への共有時は該当箇所を削除してください。</div>
    </div>`;
    side = `
    <div class="buy-card">
      <span><span class="badge paid">有料</span> <span class="badge prep">決済準備中</span></span>
      <div>
        <div class="price-was">通常価格 <s>${fmtPrice(p.list)}</s></div>
        <div class="price-now">${fmtPrice(p.launch)} <small>税込・初期価格</small></div>
      </div>
      <button class="btn primary" data-buy="${t.id}">購入方法を問い合わせる</button>
      <a class="btn ghost" href="#sample">サンプルを確認する</a>
      <p class="note">オンライン決済は現在準備中です。先行して利用したい場合は、お問い合わせから連絡してください。個別に案内します。</p>
    </div>
    ${sideMeta}`;
    extra = `
<div class="sticky-cta">
  <span class="p">${fmtPrice(p.launch)} <span style="font-weight:500;color:var(--ink-3)">税込</span></span>
  <a class="btn ghost small" href="#sample">サンプル</a>
  <button class="btn primary small" data-buy="${t.id}">購入を問い合わせる</button>
</div>
<dialog class="mo-dialog" id="buyDialog" aria-labelledby="buyDialogTitle">
  <div class="dh"><span id="buyDialogTitle">オンライン決済は準備中です</span><button data-close aria-label="閉じる">✕</button></div>
  <div class="db">
    <p>この資料の内容は確定していますが、オンライン決済の仕組みをまだ用意できていません。</p>
    <p>先行して利用したい場合は、お問い合わせからその旨を送ってください。提供方法と支払い方法を個別に案内します。販売開始の告知は${esc(SITE.parent.name)}のnote・Xで行います。</p>
  </div>
  <div class="df">
    <a class="btn primary small" href="${root}../community/index.html">お問い合わせへ</a>
    <a class="btn ghost small" href="${SITE.parent.note}" target="_blank" rel="noopener noreferrer">noteを見る ↗</a>
  </div>
</dialog>`;
    ld = {
      '@context': 'https://schema.org', '@type': 'CreativeWork',
      name: t.title, description: t.summary, inLanguage: 'ja',
      isAccessibleForFree: false, datePublished: t.publishedAt, dateModified: t.updatedAt,
      author: { '@type': 'Person', name: '橋本渉' },
      url: SITE.baseUrl + path.replace(/index\.html$/, ''),
      /* 決済開始前のため Offer(価格)の構造化データは載せない */
    };
  }

  const S = SHEETS[t.id];
  const letters = S && S.blocks.every((b) => b.type === 'letters');
  const nav = !S ? [] : [
    S.judge && S.judge.first && ['judge', S.judge.title], ['sheet', letters ? '文例' : '記入する'],
    S.judge && !S.judge.first && ['judge', S.judge.title], S.ex && ['example', '記入例'],
    S.pitfalls && ['pitfalls', '抜けやすいところ'], S.contacts && ['contacts', '確認先'], hasSources(S) && ['sources', '出典'],
  ].filter(Boolean);
  const freeBody = !S ? '' : `
${breadcrumbs(root, crumb)}
<div class="wrap page-head flat">
  <h1>${esc(t.title)}</h1>
  <p class="lead">${esc(t.summary)}</p>
  <nav class="jump" aria-label="このページの中"><ul>${nav.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join('')}</ul></nav>
</div>
<div class="wrap doc">
  ${flowHtml(S)}
  ${S.judge && S.judge.first ? judgeHtml(S) : ''}
  ${sheetHtml(t, S, tplGcAttr(t))}
  ${S.judge && !S.judge.first ? judgeHtml(S) : ''}
  ${exampleHtml(S)}
  ${pitfallsHtml(S)}
  ${contactsHtml(S)}
  ${sourcesHtml(S)}
  ${t.reviewNote ? `<p class="doc-note">${esc(t.reviewNote)}</p>` : ''}
  ${metaBar}
</div>
${relatedSection(root, (t.relatedTemplateIds || []).filter((id) => id !== t.id), t.relatedArticleIds)}`;
  const body = t.isFree ? freeBody : `
${breadcrumbs(root, crumb)}
<div class="wrap page-head flat">
  <p>${t.isFree ? '<span class="badge free">無料</span>' : '<span class="badge paid">有料</span> <span class="badge prep">決済準備中</span>'} <span class="badge cat">${esc(catName(t.categoryId))}</span></p>
  <h1>${esc(t.title)}</h1>
  <p class="lead">${esc(t.summary)}</p>
  ${metaBar}
</div>
<div class="wrap detail">
  <div>${main}</div>
  <aside class="detail-side" aria-label="購入と資料情報">${side}</aside>
</div>
${relatedSection(root, (t.relatedTemplateIds || []).filter((id) => id !== t.id), t.relatedArticleIds)}
${extra}`;

  out(path, page({
    path,
    title: t.title,
    description: t.summary + (t.isFree ? ' 画面で記入して、印刷や CSV で持ち出せます。無料。' : ''),
    pageId: 'templates',
    event: E.VIEW_TEMPLATE,
    body,
    hasSticky,
    sheet: t.isFree,
    ld: [ld, breadcrumbLd([['書式', 'templates/index.html'], [t.title, path]])],
  }));
}

/* ================================================================
   記事一覧
   ================================================================ */
{
  const root = '../';
  const cats = CATEGORIES.filter((c) => arts.some((a) => a.categoryId === c.id));
  const body = `
${breadcrumbs(root, [['記事', null]])}
<div class="wrap page-head flat">
  <h1>記事一覧</h1>
  <p class="lead">進め方を、結論と確認先から短く書いています。</p>
</div>
<div class="wrap">
  <div class="acats" role="group" aria-label="テーマで絞り込む">
    <button class="fchip" data-acat="all" aria-pressed="true">すべて</button>
    ${cats.map((c) => `<button class="fchip" data-acat="${c.id}" aria-pressed="false">${esc(c.short)}</button>`).join('')}
  </div>
  <div class="li" id="artList">
    ${arts.map((a) => artCard(a, root)).join('\n    ')}
  </div>
</div>`;
  out('articles/index.html', page({
    path: 'articles/index.html',
    title: '記事一覧',
    description: '医療管理職向けの実務記事一覧。クリニック統合・管理医師変更・電子カルテ移行・新任事務長の初動などを、結論と確認先から解説します。',
    pageId: 'articles',
    event: E.VIEW_ARTICLE,
    body,
    ld: [breadcrumbLd([['記事', 'articles/index.html']])],
  }));
}

/* ================================================================
   記事詳細
   ================================================================ */
for (const a of arts) {
  const root = '../../';
  const path = `articles/${a.slug}/index.html`;
  /* 管理台帳の欄(docs/articles.md)。欄のない記事では、どれも空の文字になる */
  const sources = a.sources || [];
  const revisions = a.revisions || [];
  const tocItems = a.body.map((s, i) => [`sec-${i + 1}`, s.h])
    .concat(sources.length ? [['sources', '出典']] : [], revisions.length ? [['revisions', '更新の記録']] : []);
  const toc = tocItems.map(([id, h]) => `<li><a href="#${id}">${esc(h)}</a></li>`).join('');
  const useTpls = (a.relatedTemplateIds || []).map(tplById).filter(Boolean).slice(0, 2);
  const sys = a.system;
  const sysNote = sys ? `
  <p class="sys-note">この記事は、${esc(sys.name)}(${esc(sys.revision)}、${dateJp(sys.asOf)} 時点)の内容です。${sys.effectiveFrom ? `適用開始は ${dateJp(sys.effectiveFrom)} です。` : ''}改定で内容が変わることがあります。</p>` : '';
  const reviewed = (a.reviewedBy || []).map((r) => `
    <span>${esc(r.role)} <b>${dateJp(r.on)}</b></span>`).join('');
  const sourcesHtml = sources.length ? `
      <h2 id="sources">出典</h2>
      <ol class="sources">
        ${sources.map((s) => `<li>${esc(s.issuer)}「${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title)}」${s.issued ? `(${esc(s.issued)})` : ''}${s.locator ? ` ${esc(s.locator)}` : ''}${s.checkedOn ? `<span class="chk">確認日 ${dateJp(s.checkedOn)}</span>` : ''}</li>`).join('\n        ')}
      </ol>` : '';
  const revisionsHtml = revisions.length ? `
      <h2 id="revisions">更新の記録</h2>
      <ul class="revisions">
        ${revisions.map((r) => `<li><b>${dateJp(r.date)} ${r.type === 'correction' ? '訂正' : '改訂'}</b> — ${esc(r.summary)}</li>`).join('\n        ')}
      </ul>` : '';
  const seidoNote = a.kind === 'seido'
    ? `<p>個別の算定・届出の判断は、原文と所管の地方厚生局で確かめてください。くわしくは<a href="${root}legal/disclaimer.html" style="text-decoration:underline">免責事項</a>をご覧ください。</p>` : '';
  const body = `
${breadcrumbs(root, [['記事', 'articles/index.html'], [a.title, null]])}
<div class="wrap page-head flat">
  ${a.kind ? `<p><span class="chip">${esc(KINDS[a.kind])}</span></p>` : ''}
  <h1>${esc(a.title)}</h1>
  <div class="meta-bar">
    <span>公開 <b>${dateJp(a.publishedAt)}</b></span>
    <span>更新 <b>${dateJp(a.updatedAt)}</b></span>
    ${a.effectiveDate ? `<span>制度基準日 <b>${dateJp(a.effectiveDate)}</b></span>` : ''}
    <span>執筆 <b>${esc(a.author)}</b></span>${reviewed}
  </div>${sysNote}
</div>
<div class="wrap" style="padding-bottom:50px">
  <div class="text-wrap">
    <p class="for">${esc(a.lead.audience)}</p>
    ${useTpls.length ? `<div class="use"><h2>使う書式</h2><ul>${useTpls.map((t) => `<li><a href="${root}templates/${t.slug}/index.html">${esc(t.title)}</a></li>`).join('')}</ul></div>` : ''}
    ${tocItems.length > 6 ? `<details class="toc"><summary>目次</summary><ol>${toc}</ol></details>` : ''}
    <div class="prose">
      ${a.introHtml ? a.introHtml + '\n      ' : ''}${a.body.map((s, i) => `<h2 id="sec-${i + 1}">${esc(s.h)}</h2>\n${s.html}`).join('\n      ')}${sourcesHtml}${revisionsHtml}
      <div class="notice"><div class="h">注意事項</div>${esc(a.legalNotice)}${seidoNote}</div>
    </div>
  </div>
</div>${toolsNote(root, a)}
${relatedSection(root, [], articleRelatedIds(a))}`;
  out(path, page({
    path,
    title: a.seoTitle || a.title,
    description: a.seoDescription || a.description,
    pageId: 'articles',
    event: E.VIEW_ARTICLE,
    ogType: 'article',
    body,
    ld: [{
      '@context': 'https://schema.org', '@type': 'Article',
      headline: a.title, description: a.description, inLanguage: 'ja',
      datePublished: a.publishedAt, dateModified: a.updatedAt,
      /* 見た目の「執筆」と同じ人。表示名の末尾の(BRIDGE)は外す */
      author: { '@type': 'Person', name: String(a.author || '橋本渉').replace(/\s*[((][^))]*[))]\s*$/, '') },
      publisher: { '@type': 'Organization', name: SITE.parent.name },
      mainEntityOfPage: SITE.baseUrl + path.replace(/index\.html$/, ''),
    }, breadcrumbLd([['記事', 'articles/index.html'], [a.title, path]])],
  }));
  if (a.updatedOn) lastmodOf.set(SITE.baseUrl + path.replace(/index\.html$/, ''), a.updatedOn);
}

/* ================================================================
   カテゴリ詳細(公開コンテンツのあるカテゴリのみ生成 — 第14条)
   ================================================================ */
for (const c of CATEGORIES) {
  if (catCount(c.id) === 0) continue;
  const root = '../../';
  const path = `categories/${c.slug}/index.html`;
  const ct = tpls.filter((t) => t.categoryId === c.id);
  const ca = arts.filter((a) => a.categoryId === c.id);
  const others = CATEGORIES.filter((x) => x.id !== c.id && catCount(x.id) > 0);
  const body = `
${breadcrumbs(root, [['実務テーマ', 'index.html#themes'], [c.name, null]])}
<div class="wrap page-head flat">
  <h1>${esc(c.name)}</h1>
  <p class="lead">${esc(c.description)}</p>
</div>
<div class="wrap doc">
  ${ct.length ? `<section><h2>書式</h2><div class="li">${ct.map((t) => tplCard(t, root)).join('')}</div></section>` : ''}
  ${ca.length ? `<section><h2>記事</h2><div class="li">${ca.map((a) => artCard(a, root)).join('')}</div></section>` : ''}
  ${c.faq && c.faq.length ? `<section><h2>よくある質問</h2><dl class="qa">${c.faq.map((f) => `<div><dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd></div>`).join('')}</dl></section>` : ''}
  <section><h2>ほかのテーマ</h2><p class="chips">${others.map((o) => `<a class="fchip" href="${root}categories/${o.slug}/index.html">${esc(o.short)}</a>`).join('')}</p></section>
</div>${toolsNote(root, c)}`;
  out(path, page({
    path,
    title: c.name,
    description: c.description,
    pageId: 'templates',
    event: E.VIEW_CATEGORY,
    body,
    ld: [
      breadcrumbLd([['実務テーマ', 'index.html#themes'], [c.name, path]]),
      c.faq && c.faq.length ? {
        '@context': 'https://schema.org', '@type': 'FAQPage',
        mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      } : null,
    ],
  }));
}

/* ================================================================
   使い方
   ================================================================ */
{
  const root = '../';
  const body = `
${breadcrumbs(root, [['使い方', null]])}
<div class="wrap page-head">
  <h1>使い方</h1>
  <p class="lead">書式の開き方、記入した内容の置き場所、期限と根拠の見方をまとめています。</p>
</div>
<div class="wrap text-wrap prose" style="padding-bottom:50px">
  <h2>書式の使い方</h2>
  <ol>
    <li><a href="${root}index.html#themes">用事の一覧</a>から、いまの状況に近い書式を開く</li>
    <li>廃止日や入職日などの基準の日を入れる。各行の期限に日付が入ります。自分たちの予定に合わせて直せます</li>
    <li>担当とメモを書き、済んだ行に印を付ける。書いた内容は、その端末に自動で残ります</li>
    <li>会議に出すときは「印刷・PDF」、表計算で続けるときは「CSV」、メールに貼るときは「文字でコピー」を使う</li>
  </ol>
  <p>分からない欄は空けておいてください。空いた欄が、次に確かめることの一覧になります。</p>
  <h2>記入した内容の置き場所</h2>
  <p>記入した内容は、使っている端末のブラウザの中だけに残り、こちらへは届きません。別の端末や、ほかの人とは共有されません。ブラウザの閲覧データを消すと、一緒に消えます。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。</p>
  <p>大事な記入は、書式の下の「控えを書き出す」で残してください。同じ書式の「控えを読み込む」で元に戻せます。別の端末へも、この控えで移せます。CSV と PDF からは戻せません。</p>
  <p>患者の氏名や病名は書かないでください。共用の PC で使い終わったら「記入を消す」を押します。</p>
  <h2>期限と根拠の見方</h2>
  <ul>
    <li>「10日以内」のように書いた行は、法令か通知で確かめた期限です。根拠の条文へのリンクと、確かめた日を付けています</li>
    <li>「(目安)」と書いた行は、段取りのための提案です。案件に合わせて動かしてください</li>
    <li>「管轄に確認」と書いた行は、自治体や地方厚生局で異なるもの、または確かめきれなかったものです</li>
  </ul>
  <h2>できないこと</h2>
  <p>届出の要否や、労務・契約・税務の判断は代わりにできません。公式の様式も置いていません。所管の窓口、社会保険労務士、税理士、弁護士に確認してください。個別の相談も受けていません。</p>
  <h2>料金</h2>
  <p>${paidTpls.length ? '有料のパックのほかは、無料で使えます。' : 'いま公開しているものは、すべて無料です。'}<a href="${root}pricing/index.html">料金の考え方</a></p>
</div>`;
  out('guide/index.html', page({
    path: 'guide/index.html',
    title: '使い方',
    description: SITE.name + 'の使い方。書式の記入と持ち出し、記入した内容の置き場所、期限と根拠の見方をまとめています。',
    pageId: 'guide',
    body,
    ld: [breadcrumbLd([['使い方', 'guide/index.html']])],
  }));
}

/* ================================================================
   料金・プラン(ナビ非掲載。テンプレ詳細・ガイドからの導線のみ)
   ================================================================ */
{
  const root = '../';
  const plans = SITE.pricing.plans;
  const body = `
${breadcrumbs(root, [['プランと料金', null]])}
<div class="wrap page-head">
  <h1>プランと料金の考え方</h1>
  <p class="lead">${paidTpls.length ? '現在は無料コンテンツと有料テンプレートの単品販売(決済準備中)のみです。' : '現在公開しているのは無料コンテンツのみです。有料テンプレートの単品販売と'}会員プランは構想の段階で、内容も価格もまだ決めていません。</p>
</div>
<div class="wrap" style="padding-bottom:50px">
  <div class="plans" style="margin-top:10px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));max-width:680px">
    ${plans.map((p) => `
    <div class="plan${p.id === 'personal' ? ' hl' : ''}">
      <div class="pn">${esc(p.name)}</div>
      <div class="pp">${p.price === 0 ? '0円' : fmtPrice(p.price) + `<small> / ${esc(p.unit)}</small>`}</div>
      ${p.yearly ? `<div style="font-size:11.5px;color:var(--ink-3)">年払い ${fmtPrice(p.yearly)}(想定)</div>` : ''}
      <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <p class="note">${esc(p.note)}</p>
    </div>`).join('')}
  </div>
  <div class="text-wrap" style="margin-top:30px">
    <div class="notice">
      <div class="h">会員プランは構想の段階です</div>
      いま使える資料は、${paidTpls.length ? `無料テンプレートと有料パック(<a href="${root}templates/${paidTpls[0].slug}/index.html" style="text-decoration:underline">${esc(paidTpls[0].shortTitle)}</a>)` : `<a href="${root}templates/index.html" style="text-decoration:underline">無料テンプレート</a>`}です。会員プランへの関心は、<a href="${root}../community/index.html" style="text-decoration:underline">お問い合わせ</a>からお知らせください。始めるときの参考にします。個別の業務改善のご相談はお受けしていません。
    </div>
  </div>
</div>`;
  out('pricing/index.html', page({
    path: 'pricing/index.html',
    title: 'プランと料金',
    description: SITE.name + 'の料金の考え方。いま公開しているのは無料コンテンツです。会員プランは構想の段階です。',
    pageId: '',
    event: E.VIEW_PRICING,
    body,
    ld: [breadcrumbLd([['プランと料金', 'pricing/index.html']])],
  }));
}

/* ================================================================
   運営者について
   ================================================================ */
{
  const root = '../';
  const exps = [
    ['医療現場', '理学療法士として病院で臨床・チームマネジメント・教育を経験。現場の業務がどう回っているかを、中から知っています。'],
    ['医療機関の経営支援', '医療機関の経営支援に携わっています。'],
    ['クリニック統合・PMI', 'クリニック統合や承継の実務支援。行政手続き・職員対応・システム移行を含む段取り全体を扱います。'],
    ['行政手続き・施設基準', '管理医師変更、標榜時間変更、施設基準・診療報酬の整理など、保健所・厚生局への対応を実務として行っています。'],
    ['採用・面接設計', '医師・看護師・医療事務などの採用。求人票の設計、面接評価、採用フローの整理を担当しています。'],
    ['システム移行', '電子カルテ・ORCA・レセプトの移行管理。ベンダー調整と現場の運用設計の間をつなぐ役回りです。'],
  ];
  const body = `
${breadcrumbs(root, [['運営者について', null]])}
<div class="wrap page-head">
  <h1>運営者について</h1>
  <p class="lead">${esc(SITE.name)}は、${esc(SITE.parent.name)}(運営: 橋本渉)が個人で運営しています。</p>
</div>
<div class="wrap text-wrap" style="padding-bottom:50px">
  <div class="prose">
    <p>私は理学療法士として病院で働いたあと、いまは医療機関の経営支援を仕事にしています。このサイトでは、クリニックの統合、管理医師の変更、採用、電子カルテの移行など、医療機関の管理の実務で多くの人がつまずく場面を扱っています。</p>
    <h2>経験している領域</h2>
  </div>
  <div class="rows" style="margin:14px 0 26px">
    ${exps.map(([t, d]) => `<div class="row" style="flex-direction:column;gap:3px"><span style="font-weight:700;font-size:13.5px">${esc(t)}</span><span class="b" style="font-size:12.5px">${esc(d)}</span></div>`).join('\n    ')}
  </div>
  <div class="prose">
    <h2>このサイトを作った理由</h2>
    <p>医療の管理業務には、制度の解説はたくさんあります。一方で、「では明日、誰が何をするのか」まで書いた資料は、見つけにくいと感じています。統合を任されて検索しても、出てくるのは制度の説明が中心です。そのまま埋められる工程表にはなかなか当たらず、結局、Excel をゼロから作ることになります。</p>
    <p>同じ場面で困っている人が、資料を一から作らずに使える形に整えて公開する。それがこのサイトです。</p>
    <h2>AIの使い方について</h2>
    <p>資料の作成に生成AIも使っています。ただし、AIの出力は一般論になりやすく、そのままでは現場で使えません。項目を現場で使う単位に分け、確認先を足し、法令や届出の期限は条文と通知の原文で確かめてから公開しています。確かめきれないものは「管轄に確認」と書いています。</p>
    <h2>${esc(SITE.parent.name)}について</h2>
    <p>${esc(SITE.parent.name)}は「人が、自ら選び、納得して生きられる社会をつくる」ための個人プロジェクトです。このサイトはその道具のひとつで、医療管理職が自分で段取りを組み、納得して進められる状態をつくることを目指しています。<a href="${root}../about/index.html">プロジェクト全体について</a>もご覧ください。</p>
  </div>
</div>`;
  out('about/index.html', page({
    path: 'about/index.html',
    title: '運営者について',
    description: SITE.name + 'の運営者について。理学療法士としての医療現場経験をもとに資料を作っています。',
    pageId: 'about',
    body,
    ld: [breadcrumbLd([['運営者について', 'about/index.html']])],
  }));
}

/* ================================================================
   よくある質問
   ================================================================ */
{
  const root = '../';
  const faqs = [
    ['記入した内容はどこに残りますか', '使っている端末のブラウザの中だけに残ります。こちらへは届かず、ほかの端末とも共有されません。ブラウザの閲覧データを消すと、一緒に消えます。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。大事な記入は、書式の下の「控えを書き出す」で残してください。同じ書式の「控えを読み込む」で元に戻せます。CSV と PDF からは戻せません。'],
    ['項目を書き換えられますか', '画面では、担当・期限・メモと、表の行を書き換えられます。項目そのものを直したいときは、CSV を表計算ソフトで開くか、文字でコピーして編集してください。'],
    ['Excel や Word で使えますか', 'CSV を書き出すと、Excel や Google スプレッドシートで開けます。Word には「文字でコピー」で貼り付けてください。Excel・Word 形式のファイルそのものは置いていません。'],
    ['行政への提出書類そのものですか', '違います。このサイトの資料は、検討・管理・確認のための実務資料です。届出の公式様式は所管の保健所・厚生局・自治体で入手してください。'],
    ['内容は法的判断を保証しますか', '保証しません。一般的な進め方の整理であり、個別案件の要否・要件は所管窓口や専門家への確認が必要です。資料には確認先を明記するようにしています。'],
    ['最新の制度に対応していますか', '期限や届出を書いた書式には、出典と確認日を付けています。確認日より後の改正は反映されていないことがあります。使う前に、根拠のリンクと窓口で確かめてください。'],
    ['購入後に更新版は利用できますか', 'その方針です。同一バージョン系列の更新版は追加費用なしで提供する予定です。具体的な提供方法は販売開始時に案内します。'],
    ['テンプレートを法人内で共有できますか', '無料テンプレートは院内・法人内で自由に共有できます。今後販売する有料パックは、1法人内での共有・複数拠点での利用を想定しています。いずれも法人外への配布・転売はできません。'],
    ['再配布はできますか', 'できません。購入者の法人内利用に限ります。SNSやブログへの転載もご遠慮ください(記事へのリンクは歓迎です)。'],
    ['返金はできますか', 'デジタル資料の性質上、提供後の返金は原則お受けしない方針です。有料テンプレートの販売開始時に、サンプルと「解決できないこと」を購入前に確認できるようにし、正式な返金条件を利用規約に明記します。'],
    ['法人契約はできますか', '法人会員プランは構想の段階で、内容も価格もまだ決めていません。法人での利用に関心がある場合は、お問い合わせからその旨をお知らせください。'],
    ['患者の情報を書いてもよいですか', '書かないでください。記入した内容は端末のブラウザに暗号化されずに残ります。患者ごとの記録は、電子カルテなど自院で決めた場所に書いてください。'],
    ['コンサルティングは受けられますか', '受けていません。このサイトが届けるのは資料までです。職場の規程と実態に合わせて編集して使ってください。'],
  ];
  const body = `
${breadcrumbs(root, [['よくある質問', null]])}
<div class="wrap page-head">
  <h1>よくある質問</h1>
</div>
<div class="wrap text-wrap" style="padding-bottom:50px">
  <div class="faq">
    ${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="a">${esc(a)}</div></details>`).join('\n    ')}
  </div>
  <p style="margin-top:22px;font-size:13px">解決しない場合は<a href="${root}../community/index.html" style="text-decoration:underline">お問い合わせ</a>からご連絡ください。</p>
</div>`;
  out('faq/index.html', page({
    path: 'faq/index.html',
    title: 'よくある質問',
    description: SITE.name + 'のよくある質問。記入した内容の置き場所・Excel での使い方・法人内の共有・制度対応・再配布の可否などをまとめています。',
    pageId: 'faq',
    body,
    ld: [breadcrumbLd([['よくある質問', 'faq/index.html']]), {
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }],
  }));
}

/* ================================================================
   法務ページ(利用規約 / プライバシー / 免責)
   特定商取引法に基づく表記は決済開始時に必須(台帳のnote参照)。
   ================================================================ */
const legalPage = (file, title, description, bodyHtml, revised = '2026年12月10日') => {
  const root = '../';
  out(`legal/${file}`, page({
    path: `legal/${file}`,
    title,
    description,
    pageId: '',
    body: `
${breadcrumbs(root, [[title, null]])}
<div class="wrap page-head"><h1>${esc(title)}</h1></div>
<div class="wrap text-wrap prose" style="padding-bottom:50px">
<!-- 仮文面。本番公開(決済開始)前に弁護士等の専門家確認が必要 -->
${bodyHtml}
<p style="font-size:12px;color:var(--ink-3)">制定日: 2026年7月18日 / 改定日: ${revised}</p>
</div>`,
    ld: [breadcrumbLd([[title, `legal/${file}`]])],
  }));
};

legalPage('terms.html', '利用規約',
  SITE.name + 'の利用規約。コンテンツの利用条件、禁止事項、免責について定めています。', `
<p>この利用規約(以下「本規約」)は、${esc(SITE.parent.name)}(以下「当方」)が提供する「${esc(SITE.name)}」(以下「本サービス」)の利用条件を定めるものです。本サービスを利用した時点で、本規約に同意したものとみなします。</p>
<h2>第1条(本サービスの内容)</h2>
<p>本サービスは、医療機関の管理業務に関する記事・テンプレート等の資料を提供するものです。資料は一般的な実務の整理であり、法的・医療的・行政的な判断を提供するものではありません。</p>
<h2>第2条(知的財産権と利用範囲)</h2>
<ul>
<li>本サービスのコンテンツの著作権は当方に帰属します。</li>
<li>無料テンプレートは、利用者の所属する施設・法人内での業務利用の範囲で、複製・編集して利用できます。</li>
<li>有料テンプレートは、購入した法人(個人購入の場合は購入者の所属施設)内での業務利用の範囲で、複製・編集して利用できます。</li>
<li>形式を問わず、第三者への再配布・転売・公衆送信(SNS・ブログ等への転載を含む)はできません。</li>
</ul>
<h2>第3条(禁止事項)</h2>
<ul>
<li>コンテンツの再配布・転売・翻案物の販売</li>
<li>本サービスの運営を妨害する行為</li>
<li>法令または公序良俗に反する利用</li>
</ul>
<h2>第4条(有料コンテンツ)</h2>
<p>有料コンテンツの価格・提供方法・返金条件は、各商品ページおよび決済時の案内に定めます。オンライン決済の開始時に、特定商取引法に基づく表記を本サービス上に掲載します。</p>
<h2>第5条(免責)</h2>
<p>当方は、コンテンツの正確性・最新性・特定目的への適合性を保証しません。コンテンツの利用により生じた損害について、当方は故意または重過失がある場合を除き責任を負いません。くわしくは<a href="disclaimer.html">免責事項</a>をご覧ください。</p>
<h2>第6条(規約の変更)</h2>
<p>本規約は必要に応じて変更することがあります。重要な変更は本サービス上で告知します。</p>`);

legalPage('privacy.html', 'プライバシーポリシー',
  SITE.name + 'のプライバシーポリシー。取得する情報と利用目的について定めています。', `
<p>${esc(SITE.parent.name)}(以下「当方」)は、「${esc(SITE.name)}」(以下「本サービス」)における利用者の情報を、次のとおり取り扱います。</p>
<h2>1. 端末の中にだけ置くもの</h2>
<ul>
<li><strong>表示設定(ライト/ダークテーマ等)</strong> — お使いの端末のローカルストレージにのみ保存され、外部には送信されません。</li>
<li><strong>このサイトを開いた日</strong> — いちばん最近に開いた日付だけを、端末のローカルストレージに残します。外部には送信されません。</li>
<li><strong>書式に記入した内容</strong> — 担当・期限・メモなど、書式に記入した内容と、最後に直した日時を、端末のローカルストレージに保存します。続きから使えるようにするためで、外部には送信されません。書式の「記入を消す」か、ブラウザの閲覧データの削除で消えます。iPhone・iPad・Mac の Safari では、7日ほど開かないと、自動で消えることがあります。暗号化はしていないため、患者の氏名や病名は書かないでください。</li>
</ul>
<h2>2. ページを開くと外部へ届くもの</h2>
<ul>
<li><strong>訪問者数の計測(GoatCounter)</strong> — どのページが何回読まれたかを知り、資料の改善に使うために、アクセス解析サービス GoatCounter を利用しています。届くのは、見たページ・参照元・ブラウザと OS の種類・画面の幅・言語と、IP アドレスです。GoatCounter は IP アドレスからおおよその地域を割り出すだけで、IP アドレスそのものは保存せず、Cookie も使いません(<a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noopener noreferrer">GoatCounter の説明 ↗</a>)。数えているのは、ページが読まれた回数と、下の「数えている操作」の回数だけです。検索した言葉、絞り込みの選択、テンプレートに記入した内容は送りません。</li>
<li><strong>数えている操作</strong> — 次の2つの操作は、行われた回数を数えています。送るのは、あらかじめ決めてある操作の名前(例: <code>medops-template-inquiry-letters</code>、<code>medops-to-rehaboard</code>)と、その題だけです。コピーした中身、入力した内容、リンク先のアドレスは送りません。ブラウザの種類や画面の幅など、ページの計測と同じ情報は同じように届きます。
<ul>
<li>無料テンプレートの「コピー」のボタンを押したこと(どのテンプレートかが分かる名前)</li>
<li>記事やページの「関連する道具」の案内から、${esc(SITE.parent.name)}のほかの道具や商品の紹介ページへ進むリンクを押したこと(どの行き先へ進んだかが分かる名前。管理番号のある記事では、どの記事からかも分かります)</li>
</ul></li>
<li><strong>どこから来たかの印(utm)</strong> — 当方が note や X などに貼るリンクには、どこから来たかの印(<code>utm_source</code>・<code>utm_medium</code>・<code>utm_campaign</code>)を付けることがあります。印の付いたリンクでこのサイトを開くと、その印も参照元として記録されます。印が表すのは、リンクを置いた場所と投稿の番号で、開いた人を見分けるものではありません。これ以外の、アドレスの「?」より後ろの部分は送りません。</li>
<li><strong>書体の読み込み(Google Fonts)</strong> — 書体を Google のサーバーから読み込んでいます。そのとき、IP アドレスやブラウザの種類などが Google に届きます。</li>
<li><strong>サイトの配信(GitHub Pages)</strong> — このサイトは GitHub Pages から配信しています。GitHub は、安全のために訪問者の IP アドレスを記録します。</li>
</ul>
<p>当方が見られるのは、GoatCounter の画面に出る、ページごとの読まれた回数、上の操作の回数と、参照元・ブラウザ・地域などの内訳です。氏名や連絡先は含まれず、誰が読んだかは分かりません。Google・GitHub に届いたものを、当方が受け取ることはありません。</p>
<h2>3. お問い合わせ</h2>
<p>お問い合わせは${esc(SITE.parent.name)}の窓口を通じて受け付けます。内容の扱いは、<a href="../../legal/site-privacy.html">${esc(SITE.parent.name)}のプライバシーポリシー</a>に記載しています。</p>
<p>本サービスは現時点で、広告配信・会員登録・決済の仕組みを導入していません。</p>
<h2>4. 変更する場合の方針</h2>
<p>計測の内容や送り先を変える場合、会員機能・決済を導入する場合は、取得する情報・利用目的・委託先を本ポリシーに追記してから運用を開始します。</p>
<h2>5. 利用者への注意</h2>
<p>書式に、患者の氏名や病名を書く必要はありません。職員の情報を書くときは、共用の端末に残さないようにしてください。生成AIと組み合わせて利用する場合は、個人情報を入力しないでください。</p>
<h2>6. 本ポリシーに関する連絡</h2>
<p>本ポリシーに関する連絡は、<a href="../../community/index.html">${esc(SITE.parent.name)}のお問い合わせ</a>からお願いします。</p>`, '2026年12月24日');

legalPage('disclaimer.html', '免責事項',
  SITE.name + 'の免責事項。情報の性質と、利用にあたって確認が必要な事項をまとめています。', `
<h2>1. 情報の性質</h2>
<p>本サービスの記事・テンプレートは、医療機関の管理業務に関する一般的な進め方を整理したものです。法的助言・医学的助言・行政手続きの代行ではなく、内容の正確性・完全性・最新性を保証するものでもありません。</p>
<h2>2. 個別案件の確認</h2>
<p>行政手続きの要否・期限・様式は、自治体・厚生局によって取り扱いが異なる場合があります。個別の案件については、必ず所管の保健所・厚生局・自治体、または弁護士・社会保険労務士・税理士等の専門家に確認してください。</p>
<h2>3. 制度の変更</h2>
<p>診療報酬・施設基準・各種手続きは改定されます。制度を扱う資料には、制度基準日や出典の確認日を書いていますが、利用時点の制度と異なる場合があります。</p>
<h2>4. テンプレートの利用</h2>
<p>テンプレートは編集して利用する前提のひな形です。利用の結果について、当方は故意または重過失がある場合を除き責任を負いません。</p>
<h2>5. 生成AIの利用について</h2>
<p>本サービスの資料を生成AIと組み合わせて利用する場合、患者情報・個人情報・機微な経営情報を入力しないでください。入力した情報の取り扱いは各AIサービスの規約に依存します。</p>`);

/* ================================================================
   sitemap.xml のマーカー区間を更新
   ================================================================ */
{
  const sitemapPath = join(repo, 'sitemap.xml');
  let xml = readFileSync(sitemapPath, 'utf8');
  const START = '  <!-- medops:auto:start (scripts/medops/build.mjs が生成。手で編集しない) -->';
  const END = '  <!-- medops:auto:end -->';
  const urls = written
    .filter((p) => p.endsWith('.html'))
    .map((p) => SITE.baseUrl + p.replace(/index\.html$/, ''))
    // lastmod は scripts/sitemap-lastmod.mjs が git から入れる。作り直しても消さないよう、いまの値を持ち越す
    .map((u) => [u, (xml.match(new RegExp('<loc>' + u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc><lastmod>([^<]+)</lastmod>')) || [])[1]])
    .map(([u, lm]) => [u, lastmodOf.get(u) || lm])
    .map(([u, lm]) => `  <url><loc>${u}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}<changefreq>weekly</changefreq><priority>0.6</priority></url>`)
    .join('\n');
  const block = `${START}\n${urls}\n${END}`;
  if (xml.includes(START)) {
    xml = xml.replace(new RegExp(START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), block);
  } else {
    xml = xml.replace('</urlset>', block + '\n</urlset>');
  }
  writeFileSync(sitemapPath, xml);
}

console.log(`medops: ${written.length}ページを生成しました`);
written.forEach((p) => console.log('  medops/' + p));
console.log('sitemap.xml のmedops区間を更新しました');
