#!/usr/bin/env node
// 単体テスト(*.test.mjs)を、リポジトリから全部見つけて走らせる。check.yml も手元も、この 1 本を呼ぶ。
// 最後まで走ったと分かるファイルだけを合格にする。検査を 1 件も報告しないファイルと、途中の process.exit(0) は不合格。
// 使い方: node scripts/quality/unit.mjs             全部
//         node scripts/quality/unit.mjs compass/    道に compass/ を含むものだけ
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { join, resolve } from 'node:path';
import { ROOT, unitTests } from './files.mjs';

/** 自分で数えて最後の行に出すテスト(clinic-flow-3d)の件数。「15 passed / 0 failed」「全61件 合格」「合格」。読めなければ 0 */
export function selfCount(out) {
  const lines = out.trim().split('\n'), last = lines.at(-1).trim();
  const m = /\b(\d+) passed \/ 0 failed$|^全(\d+)件 合格$/.exec(last);
  if (m) return Number(m[1] ?? m[2]);
  return last === '合格' ? lines.filter((l) => /^\s*ok\b/.test(l)).length : 0;
}

if (import.meta.filename === resolve(process.argv[1] || '')) {
  const args = process.argv.slice(2), at = args.indexOf('--root');
  const root = at < 0 ? ROOT : resolve(args.splice(at, 2)[1]);
  const files = unitTests(root).filter((f) => !args.length || args.some((a) => f.includes(a)));
  if (!files.length) { console.error('走らせる *.test.mjs が見つかりません'); process.exit(1); }
  process.chdir(root);

  const out = new Map(), sum = new Map(), failed = new Set();
  const stream = run({ files: files.map((f) => join(root, f)), concurrency: true, timeout: 300_000 });
  stream.on('test:stdout', (e) => out.set(e.file, (out.get(e.file) || '') + e.message));
  stream.on('test:summary', (e) => { if (e.file) sum.set(e.file, e.counts); });
  stream.on('test:fail', (e) => failed.add(e.file));
  const report = stream.compose(spec); report.pipe(process.stdout);
  await new Promise((done) => report.on('end', done));

  let tests = 0, skipped = 0; const bad = [];
  for (const f of files) {
    const path = join(root, f), c = sum.get(path), n = c?.tests || selfCount(out.get(path) || '');
    tests += n; skipped += c?.skipped || 0;
    if (failed.has(path)) bad.push(`${f}: 不合格のテストがあります`);
    else if (!n) bad.push(`${f}: 検査を 1 件も報告していません(空か、途中の process.exit(0))`);
  }
  console.log(`\n*.test.mjs ${files.length} 本、${tests} 件。飛ばした ${skipped} 件(理由は上に出ています)`);
  for (const b of bad) console.log(`不合格 ${b}`);
  process.exitCode = bad.length ? 1 : 0;
}
