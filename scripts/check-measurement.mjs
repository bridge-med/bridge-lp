#!/usr/bin/env node
/* ================================================================
   計測の規約の検査(docs/analytics.md「イベント名と utm の規約」)。
     a. data-goatcounter-click の値が規約の形か: 英小文字・数字をハイフンでつないだ 2 語以上(<面>-<操作>)、40 字以内。
        値は HTML に書いた固定の文字列だけ(空・大文字・空白・アンダースコア・スラッシュ・組み立ての跡は落ちる)
     b. サイト内リンク(相対の道と、自サイトのホストへの絶対 URL)に utm_ が付いていないか。
        サイト内で付けると、外から来たときの印(どこから来たか)が上書きされる
   check-site.mjs から呼ばれる(13)。見るのは HTML の属性だけで、JS が実行時に作る値は見ない。
   テスト: node --test scripts/tests/check-measurement.test.mjs
   ================================================================ */
export const EVENT_NAME = /^[a-z0-9]+(-[a-z0-9]+)+$/;
export const EVENT_NAME_MAX = 40;
/* 自サイトのホスト(別リポジトリのアプリ bridge-med.github.io/<app>/ も同じ計測の中なので含める) */
export const OWN_HOSTS = new Set(['bridge-med.jp', 'www.bridge-med.jp', 'bridge-med.github.io']);

const strip = (html) => html.replace(/<!--[\s\S]*?-->/g, '');
const decode = (s) => s.replace(/&amp;/g, '&');

/* 違反を [{ ref, message }] で返す(なければ空) */
export function checkEventNames(html) {
  const out = [];
  for (const m of strip(html).matchAll(/\bdata-goatcounter-click\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/gi)) {
    const v = m[1] ?? m[2] ?? m[3] ?? '';
    if (!EVENT_NAME.test(v)) out.push({ ref: `data-goatcounter-click="${v}"`, message: '操作の計測の名前が規約の形でない(英小文字・数字をハイフンでつないだ <面>-<操作>。docs/analytics.md)' });
    else if (v.length > EVENT_NAME_MAX) out.push({ ref: `data-goatcounter-click="${v}"`, message: `操作の計測の名前が ${EVENT_NAME_MAX} 字を超える(${v.length} 字)` });
  }
  return out;
}

export function isOwnLink(href) {
  if (!href || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(href)) return false;
  const abs = href.match(/^(?:https?:)?\/\/([^/?#]+)/i);
  if (abs) return OWN_HOSTS.has(abs[1].toLowerCase());
  return !/^[a-z][a-z0-9+.-]*:/i.test(href); // 残りは相対の道(サイト内)
}

export function checkInternalUtm(html) {
  const out = [];
  for (const m of strip(html).matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = decode(m[1] ?? m[2] ?? '');
    if (/[?&#]utm_[a-z]+=/i.test(href) && isOwnLink(href)) out.push({ ref: href, message: 'サイト内リンクに utm_ が付いている(外から来たときの印が上書きされる。utm は外に貼るリンクにだけ付ける。docs/analytics.md)' });
  }
  return out;
}

export function checkMeasurement(html) {
  return [...checkEventNames(html), ...checkInternalUtm(html)];
}
