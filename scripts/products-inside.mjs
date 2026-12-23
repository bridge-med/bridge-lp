#!/usr/bin/env node
/* ================================================================
   Products の「探す」が、道具の中の書式・記事まで案内するための索引(products/inside.js)を作る。
   「訪問診療」で探した人に「道具はありません」と返していた。ライブラリの中には、訪問診療の運用点検表がある(2026-12-23)。
   元のデータは、医療管理実務ライブラリと医療管理職スターターの data/(公開中のものだけ)。ここには写さず、毎回作り直す。
   使い方: node scripts/products-inside.mjs          products/inside.js を書き換える
           node scripts/products-inside.mjs --check  書き換えずに、ずれていれば終了コード 1
   書式・記事を足したり名前を変えたりしたら走らせる。ずれは scripts/tests/products-find.test.mjs が落とす。
   ================================================================ */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = [
  { id: 'medops', kind: '書式', dir: 'medops/templates', file: 'medops/data/templates.mjs', name: 'TEMPLATES' },
  { id: 'medops', kind: '記事', dir: 'medops/articles', file: 'medops/data/articles.mjs', name: 'ARTICLES' },
  { id: 'manager-starter', kind: '書式', dir: 'manager-starter/templates', file: 'manager-starter/data/templates.mjs', name: 'TEMPLATES' },
  { id: 'manager-starter', kind: '記事', dir: 'manager-starter/articles', file: 'manager-starter/data/articles.mjs', name: 'ARTICLES' },
];
const keys = (x) => (Array.isArray(x) ? x : String(x || '').split(/\s+/)).filter(Boolean);

/* 公開中のものだけ。ページのないもの(下書き・パック収録品)は入れない */
export async function readInside(root = ROOT) {
  const out = [];
  for (const g of FROM) {
    const list = (await import(pathToFileURL(join(root, g.file)).href))[g.name].filter((t) => t.status === 'published');
    for (const t of list) if (!existsSync(join(root, g.dir, t.slug, 'index.html'))) throw new Error(`${g.dir}/${t.slug} のページがない(先に ${g.id} の build.mjs を走らせる)`);
    out.push({ id: g.id, kind: g.kind, dir: g.dir, items: list.map((t) => [t.title.replace(/\s+—\s+.*$/, ''), t.slug, keys(t.keywords || t.tags).join(' ')]) });
  }
  return out;
}

export const render = (groups) => `/* 道具の中の書式・記事の索引。scripts/products-inside.mjs が作る(手で編集しない)。1件は [名前, 置き場所, 探すときの語] */
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.BRIDGE_INSIDE = data;
})(typeof self !== 'undefined' ? self : this, function () {
  return [
${groups.map((g) => `    { id: ${JSON.stringify(g.id)}, kind: ${JSON.stringify(g.kind)}, dir: ${JSON.stringify(g.dir)}, items: [\n${g.items.map((i) => '      ' + JSON.stringify(i)).join(',\n')},\n    ] }`).join(',\n')},
  ];
});
`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = join(ROOT, 'products', 'inside.js'), before = existsSync(path) ? readFileSync(path, 'utf8') : '', groups = await readInside(), after = render(groups);
  const n = groups.reduce((a, g) => a + g.items.length, 0);
  if (process.argv.includes('--check')) {
    if (after !== before) { console.error('NG — products/inside.js が、書式・記事のデータとずれている(node scripts/products-inside.mjs で直す)'); process.exit(1); }
    console.log(`OK — 書式・記事 ${n} 件の索引は、元のデータと同じ`);
  } else {
    if (after !== before) writeFileSync(path, after);
    console.log(`products/inside.js: 書式・記事 ${n} 件(${after === before ? '変更なし' : '更新した'})`);
  }
}
