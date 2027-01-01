#!/usr/bin/env node
/* ================================================================
   専門記事の取り込み — 承認済みの編集原本(Markdown)とメタデータ(JSON)から、
   data/articles.mjs に貼れる記事オブジェクトを作る。依存パッケージなし。

   使い方:
     node scripts/articles/import.mjs --src <原本.md> --meta <メタ.json> [--section medops] [--out <出力先>]
   - 原本とメタの正本は非公開の bridge-hq(ops/articles/)。このリポジトリに下書きを置かない。
   - 出力は標準出力(--out があればそのファイル)。data/articles.mjs の ARTICLES の配列に手で貼り、build を走らせる。
   - 次のときは取り込まない(終了コード 1): 原本に open_questions が残る / 本文に「要確認」が残る /
     メタに approvalRef がない / 対応していない記法がある / 公開の門(validate.mjs)を通らない。
   - 出力しない欄: open_questions・visual・status・main_keyword・checked_on(原本の作業用の欄)。
   - 本文の「出典」「関連する道具」の節は出力しない。メタの sources・relatedTools・relatedProducts から描く(二重に持たない)。
   記事の一生と欄の定義は docs/articles.md。
   ================================================================ */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateArticle } from './validate.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/* 区画ごとの決まり。up は記事のページ(<区画>/articles/<slug>/index.html)からサイトの根までの道 */
export const SECTIONS = {
  medops: { up: '../../../', data: 'medops/data/articles.mjs' },
  'manager-starter': { up: '../../../', data: 'manager-starter/data/articles.mjs' },
};
/* 自分のサイトの URL。本文の中のこの頭の URL は、相対リンクに直す */
const SITE_ORIGINS = ['https://bridge-med.jp/', 'https://bridge-med.github.io/bridge-lp/'];
/* メタから本文の代わりに描く節(原本の本文からは落とす) */
const META_SECTIONS = new Set(['出典', '関連する道具']);
const FRONT_KEYS = new Set(['title', 'meta_description', 'slug', 'main_keyword', 'readers', 'status', 'checked_on', 'visual', 'open_questions']);
const META_KEYS = ['articleId', 'kind', 'categoryId', 'tags', 'targetRoles', 'targetProfessions', 'grounding', 'author', 'reviewedBy',
  'publishedOn', 'updatedOn', 'system', 'sources', 'revisions', 'relatedTemplateIds', 'relatedArticleIds', 'relatedTools', 'relatedProducts',
  'approvalRef', 'legalNotice', 'slug', 'isFeatured'];

export class ImportError extends Error {}
const fail = (m) => { throw new ImportError(m); };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---- front matter(先頭の --- から --- まで。`key: value` と、`key:` の下の `  - value` の並びだけ) ---- */
export function parseFrontMatter(text, keys = FRONT_KEYS) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[0].trim() !== '---') fail('原本の先頭に front matter(--- で囲んだ key: value)がない');
  const end = lines.indexOf('---', 1);
  if (end < 0) fail('front matter の終わりの --- がない');
  const unq = (v) => {
    const s = v.trim();
    const m = s.match(/^"((?:[^"\\]|\\.)*)"$/) || s.match(/^'([^']*)'$/);
    return m ? m[1].replace(/\\(["\\])/g, '$1') : s;
  };
  const fm = {};
  let listKey = null;
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item) {
      if (!listKey) fail(`front matter の ${i + 1} 行目: 並びの項目の前に key: がない`);
      fm[listKey].push(unq(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
    if (!kv) fail(`front matter の ${i + 1} 行目を読めない(key: value の形で書く): ${line}`);
    const [, key, raw] = kv;
    if (!keys.has(key)) fail(`front matter に知らない欄「${key}」がある(使える欄: ${[...keys].join(', ')})`);
    if (key in fm) fail(`front matter の欄「${key}」が 2 回ある`);
    if (raw.trim() === '' || raw.trim() === '[]') { fm[key] = []; listKey = raw.trim() === '' ? key : null; }
    else { fm[key] = unq(raw); listKey = null; }
  }
  return { fm, body: lines.slice(end + 1).join('\n') };
}

/* ---- 行の中の記法(強調・リンクだけ) ---- */
function inline(src, ctx) {
  const at = `${ctx.where}: `;
  if (/`/.test(src)) fail(at + 'コードの記法(`)には対応していない');
  if (/!\[/.test(src)) fail(at + '画像の記法(![...])には対応していない');
  if (/\[\^/.test(src)) fail(at + '脚注の記法([^...])には対応していない');
  if (/<\/?[a-zA-Z!][^>]*>/.test(src)) fail(at + 'HTML のタグは書けない');
  if (/~~/.test(src)) fail(at + '打ち消しの記法(~~)には対応していない');
  /* リンクを先に外へ出し、残りを強調に変える */
  const links = [];
  let s = src.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
    links.push(linkHtml(text, url, ctx));
    return `\u0000${links.length - 1}\u0000`;
  });
  if (/\]\(/.test(s) || /\[[^\]]*\]\[/.test(s)) fail(at + 'リンクは [文字](https://...) の形だけに対応している');
  if (/[!!]/.test(s)) fail(at + '「!」は使わない(憲法第19条)');
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>');
  if (/\*/.test(s)) fail(at + '強調の印(*)が閉じていない');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => links[+i]);
}

function linkHtml(text, url, ctx) {
  const at = `${ctx.where}: `;
  if (/[!!]/.test(text)) fail(at + '「!」は使わない(憲法第19条)');
  const label = esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  /* ブログ(scripts/blog/build.mjs)だけが渡す。広告リンクなら HTML を、違えば null を返す */
  const special = ctx.link ? ctx.link(url, label, at) : null;
  if (special) return special;
  const origin = SITE_ORIGINS.find((o) => url.startsWith(o));
  if (origin) {
    let path = url.slice(origin.length);
    const hash = (path.match(/#.*$/) || [''])[0];
    path = path.replace(/[#?].*$/, '');
    if (path === '' || path.endsWith('/')) path += 'index.html';
    if (path.split('/').includes('..')) fail(at + `リンク先「${url}」を読めない`);
    if (ctx.exists && !ctx.exists(path)) fail(at + `サイトの中のリンク先「${path}」がない`);
    return `<a href="${esc(ctx.up + path + hash)}">${label}</a>`;
  }
  if (!/^https:\/\/[^\s"'<>]+$/.test(url)) fail(at + `リンク先「${url}」は https:// で始まる URL だけに対応している`);
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

/* 見出しの文字(記法なし。句点と「!」は不可) */
export function headingText(s, ctx) {
  const t = s.trim();
  if (/[*`\[\]<>]/.test(t)) fail(`${ctx.where}: 見出しに記法やリンクを入れない: ${t}`);
  if (/。$/.test(t)) fail(`${ctx.where}: 見出しに句点を付けない(憲法第19条): ${t}`);
  if (/[!!]/.test(t)) fail(`${ctx.where}: 「!」は使わない(憲法第19条): ${t}`);
  return t;
}

/* ---- 本文を塊に分ける ---- */
export function parseBlocks(body, ctx) {
  const lines = body.split('\n');
  const blocks = [];
  let i = 0;
  const where = (n) => ({ ...ctx, where: `本文 ${n + 1} 行目` });
  /* 日本語どうしの改行は詰め、英数字どうしは空白でつなぐ */
  const joinLines = (arr) => arr.reduce((a, b) => a + (/[A-Za-z0-9,.;:)]$/.test(a) && /^[A-Za-z0-9(]/.test(b) ? ' ' : '') + b);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const w = where(i);
    if (/^\s*```|^\s*~~~/.test(line)) fail(`${w.where}: コードの塊(\`\`\`)には対応していない`);
    if (/^( {4,}|\t)/.test(line)) fail(`${w.where}: 字下げ(入れ子の箇条書き・コードの塊)には対応していない`);
    if (/^\s+\S/.test(line)) fail(`${w.where}: 行の頭の空白は使わない(入れ子の箇条書きには対応していない)`);
    if (/^(-{3,}|\*{3,}|_{3,}|={3,})\s*$/.test(line)) fail(`${w.where}: 区切り線・下線の見出しには対応していない`);
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (h) {
      if (h[1].length > 3) fail(`${w.where}: 見出しは h2(##)と h3(###)まで`);
      blocks.push({ type: 'h' + h[1].length, text: headingText(h[2], w), line: i });
      i++; continue;
    }
    if (/^#/.test(line)) fail(`${w.where}: 見出しの # の後に空白が要る`);
    if (/^\|/.test(line)) {
      const rows = [];
      const start = i;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = (r, n) => {
        if (/\\\|/.test(r)) fail(`本文 ${n + 1} 行目: 表の中の \\| には対応していない`);
        if (!/\|\s*$/.test(r)) fail(`本文 ${n + 1} 行目: 表の行は | で閉じる`);
        return r.trim().slice(1, -1).split('|').map((c) => c.trim());
      };
      if (rows.length < 3 || !cells(rows[1], start + 1).every((c) => /^:?-{3,}:?$/.test(c))) fail(`${w.where}: 表は「見出しの行・|---| の行・本体の行」の形で書く`);
      const head = cells(rows[0], start);
      const bodyRows = rows.slice(2).map((r, k) => {
        const c = cells(r, start + 2 + k);
        if (c.length !== head.length) fail(`本文 ${start + 3 + k} 行目: 表の列の数が見出しと違う`);
        return c;
      });
      blocks.push({ type: 'table', head, rows: bodyRows, line: start });
      continue;
    }
    if (/^>/.test(line)) {
      const q = [];
      const start = i;
      while (i < lines.length && /^>/.test(lines[i])) {
        const t = lines[i].replace(/^>\s?/, '');
        if (/^(>|#|[-*+]\s|\d+[.)]\s|\|)/.test(t)) fail(`本文 ${i + 1} 行目: 引用の中は段落だけに対応している`);
        q.push(t); i++;
      }
      const paras = q.join('\n').split(/\n\s*\n/).map((p) => p.split('\n').filter((x) => x.trim())).filter((p) => p.length);
      blocks.push({ type: 'quote', paras: paras.map(joinLines), line: start });
      continue;
    }
    const ul = /^[-*+]\s+/;
    const ol = /^\d+[.)]\s+/;
    if (ul.test(line) || ol.test(line)) {
      const re = ul.test(line) ? ul : ol;
      const items = [];
      const start = i;
      while (i < lines.length && re.test(lines[i])) {
        const t = lines[i].replace(re, '');
        if (/^\[[ xX]\]\s/.test(t)) fail(`本文 ${i + 1} 行目: チェックボックスの箇条書きには対応していない`);
        items.push(t); i++;
        if (i < lines.length && /^\s+\S/.test(lines[i])) fail(`本文 ${i + 1} 行目: 箇条書きの続きの行・入れ子には対応していない(1 項目は 1 行で書く)`);
      }
      blocks.push({ type: re === ul ? 'ul' : 'ol', items, line: start });
      continue;
    }
    const para = [];
    const start = i;
    while (i < lines.length && lines[i].trim() && !/^(#|\||>|[-*+]\s|\d+[.)]\s|\s)/.test(lines[i])) { para.push(lines[i].trim()); i++; }
    if (!para.length) fail(`${w.where}: この行を読めない: ${line}`);
    blocks.push({ type: 'p', text: joinLines(para), line: start });
  }
  return blocks;
}

export function blockHtml(b, ctx) {
  const w = { ...ctx, where: `本文 ${b.line + 1} 行目` };
  switch (b.type) {
    case 'p': return `<p>${inline(b.text, w)}</p>`;
    case 'h3': return `<h3>${esc(b.text)}</h3>`;
    case 'ul': return `<ul>${b.items.map((t) => `<li>${inline(t, w)}</li>`).join('')}</ul>`;
    case 'ol': return `<ol>${b.items.map((t) => `<li>${inline(t, w)}</li>`).join('')}</ol>`;
    case 'quote': return `<blockquote>${b.paras.map((t) => `<p>${inline(t, w)}</p>`).join('')}</blockquote>`;
    case 'table': return `<table><thead><tr>${b.head.map((c) => `<th scope="col">${inline(c, w)}</th>`).join('')}</tr></thead><tbody>${
      b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, w)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    default: return fail(`${w.where}: 対応していない塊`);
  }
}

/* ---- 原本とメタから記事オブジェクトを作る ----
   opts: section、exists(サイトの根からの道 → 在るか。省くとリンク先の有無を見ない)、sellable(販売中の商品の紹介ページ)
   返り値: { article, notes }(notes は人が読む注記) */
export function importArticle(mdText, meta, opts = {}) {
  const section = opts.section || 'medops';
  const conf = SECTIONS[section] || fail(`知らない区画「${section}」(使える区画: ${Object.keys(SECTIONS).join(', ')})`);
  const notes = [];
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) fail('メタデータは JSON のオブジェクト(管理台帳の 1 件)で渡す');
  if (typeof meta.approvalRef !== 'string' || !meta.approvalRef.trim()) fail('メタに approvalRef(経営者の承認の記録の番号)がない。承認のない記事は取り込まない');

  const { fm, body } = parseFrontMatter(mdText);
  const open = Array.isArray(fm.open_questions) ? fm.open_questions : (fm.open_questions ? [fm.open_questions] : []);
  if (open.length) fail(`原本に open_questions が ${open.length} 件残っている。確かめて原本から消すまで取り込まない`);
  if (/要確認/.test(body)) fail('本文に「要確認」が残っている。確かめて原本を直すまで取り込まない');
  for (const k of ['title', 'meta_description', 'slug', 'readers']) if (typeof fm[k] !== 'string' || !fm[k].trim()) fail(`front matter に ${k} がない`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.slug)) fail(`slug「${fm.slug}」は英小文字・数字・ハイフンで書く`);
  if (meta.slug && meta.slug !== fm.slug) fail(`メタの slug「${meta.slug}」と原本の slug「${fm.slug}」が違う`);
  const title = headingText(fm.title, { where: 'front matter の title' });
  if (/[!!]/.test(fm.meta_description)) fail('meta_description に「!」を使わない(憲法第19条)');
  const unknown = Object.keys(meta).filter((k) => !META_KEYS.includes(k));
  if (unknown.length) notes.push(`メタの次の欄は出力していない: ${unknown.join(', ')}`);

  const ctx = { up: conf.up, exists: opts.exists };
  const blocks = parseBlocks(body, ctx);
  let rest = blocks;
  if (rest[0] && rest[0].type === 'h1') {
    if (rest[0].text !== title) fail(`本文の最初の見出し(# ${rest[0].text})が front matter の title と違う`);
    rest = rest.slice(1);
  }
  if (rest.some((b) => b.type === 'h1')) fail('# の見出し(h1)は、本文の頭の題の 1 つだけ');
  const firstH2 = rest.findIndex((b) => b.type === 'h2');
  if (firstH2 < 0) fail('本文に ## の見出しが 1 つもない');
  const pre = rest.slice(0, firstH2);
  const learnAt = pre.findIndex((b) => b.type === 'ul');
  if (learnAt < 0) fail('最初の ## の前に、「この記事で分かること」になる箇条書き(- で 2〜4 行)が要る');
  const learn = pre[learnAt].items.map((t) => {
    if (/\]\(|[`<>]/.test(t)) fail(`本文 ${pre[learnAt].line + 1} 行目からの箇条書き: 「この記事で分かること」にはリンクや記法を入れない`);
    if (/[!!]/.test(t)) fail('「!」は使わない(憲法第19条)');
    return t.replace(/\*\*?/g, '').replace(/。$/, '').trim();
  });
  const introHtml = pre.filter((_, k) => k !== learnAt).map((b) => blockHtml(b, ctx)).join('');

  const sections = [];
  for (const b of rest.slice(firstH2)) {
    if (b.type === 'h2') sections.push({ h: b.text, blocks: [] });
    else sections[sections.length - 1].blocks.push(b);
  }
  const bodyOut = [];
  for (const s of sections) {
    if (META_SECTIONS.has(s.h)) {
      if (s.h === '出典') {
        const n = s.blocks.filter((b) => b.type === 'ol' || b.type === 'ul').reduce((a, b) => a + b.items.length, 0);
        const m = Array.isArray(meta.sources) ? meta.sources.length : 0;
        if (!m) fail('原本に「出典」の節があるのに、メタに sources がない(出典はメタから描く)');
        if (n !== m) notes.push(`原本の「出典」は ${n} 項目、メタの sources は ${m} 件。数が違う。台帳を確かめる`);
      } else if (!(meta.relatedTools || []).length && !(meta.relatedProducts || []).length) {
        notes.push('原本に「関連する道具」の節があるが、メタに relatedTools / relatedProducts がない(この節は出力していない)');
      }
      notes.push(`本文の「${s.h}」の節は出力していない(メタから描く)`);
      continue;
    }
    if (!s.blocks.length) fail(`見出し「${s.h}」の下に本文がない`);
    bodyOut.push({ h: s.h, html: s.blocks.map((b) => blockHtml(b, ctx)).join('') });
  }
  if (!bodyOut.length) fail('取り込める本文の節がない');

  const pick = (k) => (meta[k] !== undefined ? { [k]: meta[k] } : {});
  const article = {
    id: fm.slug,
    slug: fm.slug,
    ...pick('articleId'),
    ...pick('kind'),
    title,
    description: fm.meta_description.trim(),
    ...pick('categoryId'),
    ...pick('targetRoles'),
    ...pick('targetProfessions'),
    tags: meta.tags || [],
    ...pick('publishedOn'),
    updatedOn: meta.updatedOn || meta.publishedOn,
    ...pick('system'),
    ...pick('author'),
    ...pick('grounding'),
    ...pick('reviewedBy'),
    approvalRef: meta.approvalRef.trim(),
    legalNotice: meta.legalNotice !== undefined ? meta.legalNotice : RAW_NOTICE,
    relatedTemplateIds: meta.relatedTemplateIds || [],
    relatedArticleIds: meta.relatedArticleIds || [],
    ...pick('relatedTools'),
    ...pick('relatedProducts'),
    ...pick('isFeatured'),
    status: 'published',
    lead: { learn, audience: fm.readers.trim() },
    ...(introHtml ? { introHtml } : {}),
    body: bodyOut,
    ...pick('sources'),
    ...pick('revisions'),
  };
  if (!article.categoryId) fail('メタに categoryId(カテゴリー)がない');
  const errs = validateArticle(article, { section, sellable: opts.sellable || [], exists: opts.exists });
  if (errs.length) fail('公開の門を通らない:\n  - ' + errs.join('\n  - '));
  return { article, notes };
}

/* legalNotice は、data/articles.mjs の頭にある定数 NOTICE を指す(文を二重に持たない) */
export const RAW_NOTICE = Symbol('NOTICE');

/* ---- 記事オブジェクトを、data/articles.mjs に貼れる文字にする ---- */
const str = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const key = (k) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : str(k));
const lit = (v) => {
  if (v === RAW_NOTICE) return 'NOTICE';
  if (typeof v === 'string') return str(v);
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v);
  if (Array.isArray(v)) return `[${v.map(lit).join(', ')}]`;
  if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${key(k)}: ${lit(x)}`).join(', ')} }`;
  return fail(`出力できない値: ${String(v)}`);
};
const ROWS = new Set(['body', 'sources', 'revisions', 'reviewedBy', 'relatedTools', 'relatedProducts']);
export function formatArticle(a) {
  const out = ['  {'];
  for (const [k, v] of Object.entries(a)) {
    if (k === 'lead') {
      out.push('    lead: {', `      learn: ${lit(v.learn)},`, `      audience: ${lit(v.audience)},`, '    },');
    } else if (ROWS.has(k) && Array.isArray(v) && v.length) {
      out.push(`    ${key(k)}: [`, ...v.map((x) => `      ${lit(x)},`), '    ],');
    } else {
      out.push(`    ${key(k)}: ${lit(v)},`);
    }
  }
  out.push('  },');
  return out.join('\n') + '\n';
}

/* ---- コマンド ---- */
async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const src = arg('--src');
  const metaPath = arg('--meta');
  const section = arg('--section') || 'medops';
  const outPath = arg('--out');
  if (!src || !metaPath) {
    console.error('使い方: node scripts/articles/import.mjs --src <原本.md> --meta <メタ.json> [--section medops] [--out <出力先>]');
    return 2;
  }
  try {
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
    let sellable = [];
    try { sellable = (await import(pathToFileURL(join(REPO, section, 'data', 'site.mjs')).href)).SITE.sellableProducts || []; } catch (e) { /* 区画に一覧がなければ空 */ }
    const { article, notes } = importArticle(readFileSync(src, 'utf8'), meta, {
      section, sellable, exists: (p) => existsSync(join(REPO, p)),
    });
    const text = formatArticle(article);
    if (outPath) writeFileSync(outPath, text); else process.stdout.write(text);
    notes.forEach((n) => console.error('注記: ' + n));
    console.error(`取り込みました: ${article.articleId} ${article.slug}(${article.body.length} 節)。${SECTIONS[section].data} の ARTICLES に貼り、build を走らせてください。`);
    return 0;
  } catch (e) {
    if (e instanceof ImportError || e instanceof SyntaxError || e.code === 'ENOENT') {
      console.error('取り込みません — ' + e.message);
      return 1;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
