#!/usr/bin/env node
/* ================================================================
   配信物の後処理(書き出しの生成物に足す題・説明・canonical・noindex)。
   daily-app/ は Expo の書き出し(mobile/ から手で入れ直す生成物)で、題が空・lang="en"・説明なしで出てくる。
   原稿に手で書いても次の書き出しで消えるので、配信物を作るとき(scripts/prepare-pages.mjs)に足す。
   検査(scripts/check-site.mjs の 12)も同じ関数を通した後の HTML を見る。
   テスト: node --test scripts/tests/sitemap-pages.test.mjs
   ================================================================ */

/* 題と説明は products/index.html の PRODUCTS の daily-app の行(name・t・for・facts)にある事実だけで書く。行を変えたらここも直す */
export const DAILY_APP_HOME = {
  title: 'キャリアログ — 日々の仕事と学びを記録して、キャリアの言葉に / BRIDGE',
  description: '日々の仕事を記録して、面接や1on1に使いたい人に。登録不要の Web版(スマホ向けアプリのプレビュー)。記録は端末内に残り、AI機能は停止中、アプリの更新は休止しています。',
  canonical: 'https://bridge-med.github.io/bridge-lp/daily-app/',
};

/* パンくずの構造化データ(ほかの製品の画面と同じ型)。名前は products/index.html の行と同じ */
const dailyAppCrumbs = () => JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', ''], ['Products', 'products/'], ['キャリアログ', 'daily-app/']]
  .map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: 'https://bridge-med.github.io/bridge-lp/' + path })) });

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/* path はリポジトリの根からの道(/ 区切り)。対象でなければ source をそのまま返す */
export function adaptHtml(path, source) {
  if (!/^daily-app\/.+\.html$/.test(path)) return source;
  if (path !== 'daily-app/index.html') {
    // 入口のほかの画面(hub.html など)は、題のないまま検索に載せない
    if (/<meta\s+name="robots"/i.test(source)) return source;
    return source.replace(/<head>/i, '<head><meta name="robots" content="noindex">');
  }
  const m = DAILY_APP_HOME;
  let s = source.replace(/<html\s+lang="en">/, '<html lang="ja">');
  s = s.replace(/<title([^>]*)>\s*<\/title>/, (_, a) => `<title${a}>${attr(m.title)}</title>`);
  const add = [];
  if (!/<meta\s+name="description"/i.test(s)) add.push(`<meta name="description" content="${attr(m.description)}">`);
  if (!/<link\s+rel="canonical"/i.test(s)) add.push(`<link rel="canonical" href="${m.canonical}">`);
  for (const [key, value] of [['title', m.title], ['description', m.description], ['url', m.canonical], ['type', 'website']]) {
    if (!new RegExp(`<meta\\s+property="og:${key}"`, 'i').test(s)) add.push(`<meta property="og:${key}" content="${attr(value)}">`);
  }
  if (!s.includes('application/ld+json')) add.push(`<script type="application/ld+json">${dailyAppCrumbs()}</script>`);
  return add.length ? s.replace(/<\/title>/, '</title>' + add.join('')) : s;
}
