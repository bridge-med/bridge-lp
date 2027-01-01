#!/usr/bin/env node
/* ================================================================
   sitemap.xml の各 URL に <lastmod> を入れる。日付は手で書かず、そのページの HTML の最後のコミット日(git)から作る。
   使い方: node scripts/sitemap-lastmod.mjs          sitemap.xml を書き換える
           node scripts/sitemap-lastmod.mjs --check  書き換えずに、ずれている URL を挙げる(ずれがあれば終了コード 1)
   - 日付は日本時間の YYYY-MM-DD。
   - まだコミットしていない変更があるページ(未追跡を含む)は、今日の日付にする(これからのコミットが最後の変更になるため)。
     コミットが翌日以降にずれたら、コミットの前にもう一度走らせる。
   - 履歴が浅い clone(shallow)では、最後のコミット日が正しく取れない。何も書かずに失敗する(誤った日付を入れない)。
     先に `git fetch --unshallow`(または十分な --depth)で履歴を取る。
   - manager-starter・medops の区間は各 build.mjs が作り直す。build.mjs はいまの lastmod を持ち越すので、
     順は「build.mjs → このスクリプト」。このスクリプトは区間の印(コメント)と並びを変えず、<lastmod> だけを足す・直す。
   テスト: node --test scripts/tests/sitemap-pages.test.mjs
   ================================================================ */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const TZ = 'Asia/Tokyo';

/* <loc> からリポジトリの中のファイルの道へ */
export const fileOf = (loc) => {
  const p = new URL(loc).pathname.replace(/^\/bridge-lp\/?/, '').replace(/^\//, '');
  return p === '' || p.endsWith('/') ? p + 'index.html' : p;
};

/* ブログの日付は scripts/blog/build.mjs が原稿の updatedOn から入れる。ここで git の日付に変えると、原稿と生成物の検査が落ちる */
export const ownsLastmod = (loc) => !fileOf(loc).startsWith('blog/');

/* xml の各 <url> に dateOf(loc) の日付を入れる(null なら触らない)。<lastmod> は <loc> の直後に 1 つだけ */
export function applyLastmod(xml, dateOf) {
  return xml.replace(/<url><loc>([^<]+)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?/g, (all, loc) => {
    const d = dateOf(loc);
    return d ? `<url><loc>${loc}</loc><lastmod>${d}</lastmod>` : all;
  });
}

function main() {
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', env: { ...process.env, TZ } }).trim();
  if (git('rev-parse', '--is-shallow-repository') !== 'false') {
    console.error('NG — 履歴が浅い clone(shallow)なので、最後のコミット日が正しく取れない。sitemap.xml は書き換えていない。');
    process.exit(1);
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
  const missing = [];
  const dateOf = (loc) => {
    if (!ownsLastmod(loc)) return null;
    const file = fileOf(loc);
    if (!existsSync(join(repo, file))) { missing.push(`${loc}(実ファイルがない)`); return null; }
    if (git('status', '--porcelain', '--', file)) return today;
    const d = git('log', '-1', '--date=format-local:%Y-%m-%d', '--format=%cd', '--', file);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { missing.push(`${loc}(コミットが見つからない)`); return null; }
    return d;
  };
  const path = join(repo, 'sitemap.xml');
  const before = readFileSync(path, 'utf8');
  const after = applyLastmod(before, dateOf);
  if (missing.length) {
    console.error(`NG — 日付を取れない URL が ${missing.length} 件。sitemap.xml は書き換えていない。\n  ` + missing.join('\n  '));
    process.exit(1);
  }
  const total = (after.match(/<lastmod>/g) || []).length;
  if (process.argv.includes('--check')) {
    if (after === before) { console.log(`OK — lastmod ${total} 件は git の最後のコミット日と同じ`); return; }
    const a = before.split('\n'), b = after.split('\n');
    const diff = b.filter((l, i) => l !== a[i]).map((l) => (l.match(/<loc>([^<]+)<\/loc><lastmod>([^<]+)/) || []).slice(1).join(' → '));
    console.error(`NG — lastmod がずれている URL が ${diff.length} 件(node scripts/sitemap-lastmod.mjs で直す)\n  ` + diff.join('\n  '));
    process.exit(1);
  }
  if (after !== before) writeFileSync(path, after);
  console.log(`sitemap.xml: lastmod ${total} 件(${after === before ? '変更なし' : '更新した'})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
