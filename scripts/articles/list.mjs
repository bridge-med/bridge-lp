#!/usr/bin/env node
/* ================================================================
   専門記事の一覧 — 制度改定のときに、直す記事を洗い出す。依存パッケージなし。読むだけで、何も書き換えない。
   使い方:
     node scripts/articles/list.mjs                           公開中の記事をすべて
     node scripts/articles/list.mjs --revision 令和8年度改定   system.revision が一致する記事だけ
     node scripts/articles/list.mjs --kind seido              種類で絞る(seido / jitsumu / gakushu)
     node scripts/articles/list.mjs --no-sources              出典(sources)のない記事だけ
     node scripts/articles/list.mjs --section manager-starter 区画を替える(既定は medops)
     node scripts/articles/list.mjs --all                     下書き(status: draft)も含める
   出る欄: 管理番号 / slug / 種類 / 制度と改定 / 時点 / 更新日 / 出典の数と最も古い確認日 / 題
   欄の定義は docs/articles.md。
   ================================================================ */
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { updatedDate } from './validate.mjs';

export function selectArticles(articles, { revision, kind, noSources = false, all = false } = {}) {
  return articles.filter((a) =>
    (all || a.status === 'published') &&
    (!revision || (a.system && a.system.revision === revision)) &&
    (!kind || a.kind === kind) &&
    (!noSources || !(a.sources && a.sources.length)));
}

export function row(a) {
  const src = a.sources || [];
  const oldest = src.map((s) => s.checkedOn).filter(Boolean).sort()[0];
  return [
    a.articleId || '-', a.slug, a.kind || '-',
    a.system ? `${a.system.name}(${a.system.revision})` : '-',
    a.system ? a.system.asOf : (a.effectiveDate || '-'),
    updatedDate(a) || '-',
    src.length ? `${src.length} 件(最も古い確認日 ${oldest || '-'})` : 'なし',
    a.title,
  ].join(' | ');
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const section = arg('--section') || 'medops';
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { ARTICLES } = await import(pathToFileURL(join(repo, section, 'data', 'articles.mjs')).href);
  const hits = selectArticles(ARTICLES, {
    revision: arg('--revision'), kind: arg('--kind'), noSources: argv.includes('--no-sources'), all: argv.includes('--all'),
  });
  console.log('管理番号 | slug | 種類 | 制度(改定) | 時点 | 更新日 | 出典 | 題');
  hits.forEach((a) => console.log(row(a)));
  console.error(`${section}: ${hits.length} 件`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
