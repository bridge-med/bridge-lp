#!/usr/bin/env node
/* ================================================================
   Products の一覧の静的な写し。products/index.html の PRODUCTS・USES・STATUS(唯一の情報源)から、
   JavaScript が描くのと同じ形の一覧を作り、同じファイルの #catalog の中(印の間)に書き込む。
   JavaScript を実行しない取得(検索の巡回・読み上げの一部・JS を切った閲覧)でも、
   各道具の名前と行き先の <a href> が HTML に在るようにするため(2026-12-15)。
   ページの JavaScript は、読み込んだら #catalog を空にして描き直す(見た目は同じ。絞り込みはその後に付く)。
   使い方: node scripts/products-static.mjs          products/index.html の印の間を書き換える
           node scripts/products-static.mjs --check  書き換えずに、ずれていれば終了コード 1
   PRODUCTS を変えたら必ず走らせる。check-site.mjs(14)が、ずれを違反として止める。
   描く形を変えるときは、ページの JavaScript(USES.forEach の中)とここの両方を直す。
   テスト: node --test scripts/tests/products-static.test.mjs
   ================================================================ */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const START = '<!-- products:static:start (scripts/products-static.mjs が PRODUCTS から生成。手で編集しない) -->';
export const END = '<!-- products:static:end -->';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

/* ページの中の const NAME = [...]; / {...}; を読む(値はリテラルだけ) */
export function readData(html) {
  const lit = (name, open, close) => {
    const m = html.match(new RegExp(`const ${name}\\s*=\\s*(\\${open}[\\s\\S]*?\\n?\\s*\\${close});`));
    if (!m) throw new Error(`products/index.html の ${name} が読めない`);
    return vm.runInNewContext('(' + m[1] + ')');
  };
  return { PRODUCTS: lit('PRODUCTS', '[', ']'), USES: lit('USES', '[', ']'), STATUS: lit('STATUS', '{', '}'), PLAIN: lit('PLAIN', '[', ']'), EXTRA: lit('EXTRA', '[', ']') };
}

/* 行に出す条件。どの道具にも当てはまる条件(PLAIN)と、条件ではないもの(EXTRA)を除く(ページの condOf と同じ) */
export const condOf = (p, { PLAIN, EXTRA }) => p.facts.filter((f) => !PLAIN.includes(f) && !EXTRA.includes(f));

/* 名前が1行に入らないときに折ってよい所を、漢字・英字と片仮名の間に置く(ページの nameOf と同じ) */
const nameOf = (p) => `<span>${esc(p.name).replace(/([一-龥々A-Za-z])(?=[ァ-ヴー]{3})/g, '$1<wbr>')}</span>`;

/* 使い方の案内。紹介 LP を持つ2点は LP の中の操作例(ページの GUIDE_AT と同じ) */
const GUIDE_AT = { rehaboard: '../rehaboard/index.html#screen-walk', 'consult-simulator': '../consult-simulator/index.html#queue-guide' };
const guideOf = (p) => GUIDE_AT[p.id] || `guide/${p.id}/index.html`;

/* ページの JavaScript が描くのと同じ並び・同じクラス */
export function renderCatalog({ PRODUCTS, USES, STATUS, PLAIN, EXTRA }) {
  const out = [];
  for (const u of USES) {
    const items = PRODUCTS.filter((p) => p.use === u.id);
    if (!items.length) continue;
    out.push(`<section class="sec cat-sec" id="${esc(u.id)}" data-use="${esc(u.id)}" aria-labelledby="cat-${esc(u.id)}">` +
      `<div class="cat-head"><div><span class="n">${items.length}点</span><h2 id="cat-${esc(u.id)}">${esc(u.t)}</h2></div><p>${esc(u.p)}</p></div>` +
      '<div class="items">');
    for (const p of items) {
      const cond = condOf(p, { PLAIN, EXTRA });
      out.push(`<div class="it" data-id="${esc(p.id)}"><a class="item" href="${esc(p.href)}" data-use="${esc(p.use)}"${p.ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>` +
        `<img class="item-shot" src="../images/products/thumbs/${esc(p.img.replace('.png', '.webp'))}" alt="${esc(p.name)}の画面" loading="lazy" width="880" height="550" decoding="async">` +
        '<span class="item-main">' +
        `<span class="item-name">${nameOf(p)}${p.en ? `<small>${esc(p.en)}</small>` : ''}${p.ext ? '<small>外部サイト</small>' : ''}${p.status ? `<span class="chip">${esc(STATUS[p.status] || p.status)}</span>` : ''}</span>` +
        `<span class="item-t">${esc(p.t)}</span>` +
        (p.for ? `<span class="item-for">${esc(p.for)}</span>` : '') +
        (cond.length ? `<ul class="facts" aria-label="利用条件">${cond.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '') +
        '</span>' +
        `<span class="item-cta">${esc(p.cta)}${p.ext ? ' ↗' : ' <span class="ar" aria-hidden="true">→</span>'}</span></a>` +
        `<a class="item-guide" href="${esc(guideOf(p))}" aria-label="${esc(p.name)}の使い方を見る">使い方を見る</a></div>`);
    }
    out.push('</div></section>');
  }
  return out.join('\n');
}

/* html の印の間を、いまの PRODUCTS から作った一覧に置き換えた文字列を返す。印がなければ投げる */
export function applyStatic(html) {
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error('products/index.html に一覧の印(products:static:start / end)がない');
  return html.slice(0, a + START.length) + '\n' + renderCatalog(readData(html)) + '\n' + html.slice(b);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'products', 'index.html');
  const before = readFileSync(path, 'utf8');
  const after = applyStatic(before);
  if (process.argv.includes('--check')) {
    if (after !== before) { console.error('NG — products/index.html の静的な一覧が PRODUCTS とずれている(node scripts/products-static.mjs で直す)'); process.exit(1); }
    console.log('OK — 静的な一覧は PRODUCTS と同じ');
  } else {
    if (after !== before) writeFileSync(path, after);
    console.log(`products/index.html: 静的な一覧 ${readData(after).PRODUCTS.length} 点(${after === before ? '変更なし' : '更新した'})`);
  }
}
