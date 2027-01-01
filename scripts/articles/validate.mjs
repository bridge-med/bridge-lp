/* ================================================================
   専門記事 — 公開の門(検査)と、欄の読み方の共通部品。依存パッケージなし。
   使う所: scripts/medops/build.mjs(満たさなければ build が失敗する)、
           scripts/articles/import.mjs(取り込みの出力を同じ検査に通す)、scripts/articles/list.mjs。
   欄の定義と記事の一生は docs/articles.md。管理台帳と編集原本の正本は bridge-hq の ops/articles/。
   ================================================================ */

export const KINDS = { seido: '制度の解説', jitsumu: '実務', gakushu: '学習' };
/* 計測の名前の規約(docs/analytics.md): 英小文字・数字・ハイフン。HTML に固定の文字列として書く */
export const EVENT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
export const EVENT_MAX = 40; /* scripts/check-measurement.mjs と同じ上限 */
export const isEventName = (s) => typeof s === 'string' && EVENT_RE.test(s) && s.length <= EVENT_MAX;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const ARTICLE_ID_RE = /^A\d{3,}$/;
/* 関連する道具は、道具と商品を合わせて 2 行まで(売り込みにしない) */
export const MAX_TOOL_LINES = 2;
/* 役割の欄に AI や製品の名を書かない(権威づけに使わない) */
const AI_NAME_RE = /claude|chatgpt|gpt|gemini|copilot|\bAI\b|人工知能/i;

/* 日付の欄: 管理台帳の名(publishedOn / updatedOn)と、既存記事の名(publishedAt / updatedAt)のどちらでも読む */
export const publishedDate = (a) => a.publishedOn || a.publishedAt || '';
export const updatedDate = (a) => a.updatedOn || a.updatedAt || publishedDate(a);

const isDate = (s) => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const isText = (s) => typeof s === 'string' && s.trim() !== '';
/* サイトの根からの相対の道(例 'rehaboard/index.html')。外部の URL・絶対の道・上へ出る道は不可 */
const isSitePath = (s) => isText(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith('/') && !s.split('/').includes('..') && !/[\s"'<>]/.test(s);

/* 案内の 1 行({label, href, event, note})の検査。who は誤りの文の頭に付ける名、prefix は計測の名の頭 */
export function validateToolLinks(who, tools, products, { prefix, sellable = [], exists } = {}) {
  const errs = [];
  const t = tools || [];
  const p = products || [];
  if (!Array.isArray(t) || !Array.isArray(p)) return [`${who}: relatedTools / relatedProducts は配列で書く`];
  if (t.length + p.length > MAX_TOOL_LINES) errs.push(`${who}: 関連する道具は合わせて ${MAX_TOOL_LINES} 行まで(いま ${t.length + p.length} 行)`);
  const each = (x, name, isProduct) => {
    if (!x || typeof x !== 'object') { errs.push(`${who}: ${name} の中身が {label, href, event, note} の形でない`); return; }
    if (!isText(x.label)) errs.push(`${who}: ${name} に label がない`);
    const onSale = isProduct && /^https:\/\//.test(x.href || '') && sellable.includes(x.href); // 外の販売ページ(BOOTH など)。一覧にある URL だけ
    if (onSale) { /* 一覧と一致 */ } else if (!isSitePath(x.href)) errs.push(`${who}: ${name} の href「${x.href}」は、サイトの根からの相対の道で書く(例 rehaboard/index.html)`);
    else if (exists && !exists(x.href.replace(/[#?].*$/, ''))) errs.push(`${who}: ${name} の href「${x.href}」のファイルがない`);
    if (!isEventName(x.event)) errs.push(`${who}: ${name} の event「${x.event}」は英小文字・数字をハイフンでつないだ 2 語以上、${EVENT_MAX} 字までで書く`);
    else if (prefix && !x.event.startsWith(prefix)) errs.push(`${who}: ${name} の event「${x.event}」は「${prefix}」で始める`);
    if (isProduct && isSitePath(x.href) && !sellable.includes(x.href)) errs.push(`${who}: ${name} の href「${x.href}」は販売中の商品の紹介ページの一覧にない(未完成の商品を載せない。一覧は data/site.mjs の sellableProducts)`);
    if (x.note !== undefined && !isText(x.note)) errs.push(`${who}: ${name} の note が空`);
  };
  t.forEach((x, i) => each(x, `relatedTools[${i}]`, false));
  p.forEach((x, i) => each(x, `relatedProducts[${i}]`, true));
  return errs;
}

/* 記事 1 件の検査。違反の文の配列を返す(空なら通過)。
   opts: section(区画の名。計測の名の頭になる)、sellable(販売中の商品の紹介ページ)、exists(サイトの根からの道 → 在るか) */
export function validateArticle(a, opts = {}) {
  const { section = 'medops', sellable = [], exists } = opts;
  const errs = [];
  const who = `記事 ${a.articleId || a.id || a.slug || '(id なし)'}`;
  const e = (m) => errs.push(`${who}: ${m}`);
  const published = a.status === 'published';

  /* 形の検査(欄があるときだけ) */
  if (a.articleId !== undefined && !ARTICLE_ID_RE.test(String(a.articleId))) e(`articleId「${a.articleId}」は A001 の形で書く`);
  if (a.kind !== undefined && !KINDS[a.kind]) e(`kind「${a.kind}」は ${Object.keys(KINDS).join(' / ')} のどれか`);
  for (const k of ['publishedOn', 'updatedOn']) if (a[k] !== undefined && !isDate(a[k])) e(`${k}「${a[k]}」は YYYY-MM-DD で書く`);
  if (a.publishedOn && a.updatedOn && a.updatedOn < a.publishedOn) e('updatedOn が publishedOn より前');
  if (a.tags !== undefined && (!Array.isArray(a.tags) || a.tags.some((t) => !isText(t)))) e('tags は文字列の配列で書く');

  if (a.sources !== undefined) {
    if (!Array.isArray(a.sources)) e('sources は配列で書く');
    else a.sources.forEach((s, i) => {
      if (!s || typeof s !== 'object') { e(`sources[${i}] が {title, issuer, issued, locator, url, checkedOn} の形でない`); return; }
      if (!isText(s.title)) e(`sources[${i}] に title(資料名)がない`);
      if (!isText(s.issuer)) e(`sources[${i}] に issuer(発出元)がない`);
      if (s.url !== undefined && !/^https:\/\/[^\s"'<>]+$/.test(String(s.url))) e(`sources[${i}] の url は https:// で始まる URL で書く`);
      if (s.checkedOn !== undefined && !isDate(s.checkedOn)) e(`sources[${i}] の checkedOn は YYYY-MM-DD で書く`);
    });
  }
  if (a.system !== undefined) {
    const s = a.system;
    if (!s || typeof s !== 'object') e('system は {name, revision, effectiveFrom, asOf} の形で書く');
    else {
      if (!isText(s.name)) e('system に name(制度の名)がない');
      if (!isText(s.revision)) e('system に revision(例 令和8年度改定)がない');
      if (!isDate(s.asOf)) e('system の asOf(いつの時点の内容か)は YYYY-MM-DD で書く');
      if (s.effectiveFrom !== undefined && !isDate(s.effectiveFrom)) e('system の effectiveFrom は YYYY-MM-DD で書く');
    }
  }
  if (a.reviewedBy !== undefined) {
    if (!Array.isArray(a.reviewedBy)) e('reviewedBy は [{role, on}] の配列で書く');
    else a.reviewedBy.forEach((r, i) => {
      if (!r || !isText(r.role) || !isDate(r.on)) e(`reviewedBy[${i}] は {role, on: YYYY-MM-DD} の形で書く`);
      else if (AI_NAME_RE.test(r.role)) e(`reviewedBy[${i}] の role に AI や製品の名を書かない(役割と日付だけを出す)`);
    });
  }
  if (a.revisions !== undefined) {
    if (!Array.isArray(a.revisions)) e('revisions は [{date, summary, type}] の配列で書く');
    else a.revisions.forEach((r, i) => {
      if (!r || !isDate(r.date) || !isText(r.summary)) e(`revisions[${i}] は {date: YYYY-MM-DD, summary} の形で書く`);
      else if (r.type !== undefined && !['correction', 'revision'].includes(r.type)) e(`revisions[${i}] の type は correction(訂正)か revision(改訂)`);
    });
  }
  errs.push(...validateToolLinks(who, a.relatedTools, a.relatedProducts, {
    prefix: `${a.articleId ? String(a.articleId).toLowerCase() : section}-to-`, sellable, exists,
  }));

  /* 公開の門 */
  if (published && a.articleId) {
    if (!isText(a.approvalRef)) e('approvalRef(経営者の承認の記録の番号)がない。承認のない記事は公開しない');
    if (!isDate(publishedDate(a))) e('publishedOn(公開日)がない');
    if (!isText(a.author)) e('author(表示名)がない');
    if (!a.kind) e('kind(seido / jitsumu / gakushu)がない');
  }
  if (published && a.kind === 'seido') {
    if (!Array.isArray(a.sources) || a.sources.length < 1) e('制度の解説(kind: seido)には sources(出典)が 1 件以上要る');
    else a.sources.forEach((s, i) => { if (!s || !isDate(s.checkedOn)) e(`制度の解説の sources[${i}] に checkedOn(確認日)がない`); });
    if (!a.system) e('制度の解説(kind: seido)には system(制度の名・改定・時点)が要る');
  }
  return errs;
}

/* 記事の一覧の検査。articleId の重なりも見る */
export function validateArticles(articles, opts = {}) {
  const errs = articles.flatMap((a) => validateArticle(a, opts));
  const seen = new Map();
  for (const a of articles) {
    if (!a.articleId) continue;
    if (seen.has(a.articleId)) errs.push(`articleId ${a.articleId} が重なっている(${seen.get(a.articleId)} と ${a.id || a.slug})`);
    else seen.set(a.articleId, a.id || a.slug);
  }
  return errs;
}
