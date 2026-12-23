#!/usr/bin/env node
// 製品ごとの通しのテスト(*.e2e.cjs)を、リポジトリから全部見つけて走らせる。BROWSER で chromium / firefox / webkit。
// 用意が足りずに走れないテストは、終了コード 3 で「見送り」と出し、合格には数えない。CI では見送りも不合格にする(走っていないことに誰も気づけないため)。
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { ROOT, SEPARATE, e2eTests } from './files.mjs';

// 1 本の上限。混んだ機械では 100 秒近くかかるテストがある
const LIMIT = 300_000;

if (import.meta.filename === resolve(process.argv[1] || '')) {
  const at = process.argv.indexOf('--root'), root = at < 0 ? ROOT : resolve(process.argv[at + 1]);
  const files = e2eTests(root); const queue = [...files]; const bad = []; const skip = [];
  const run = (f) => new Promise((ok) => {
    const started = Date.now(); const c = spawn(process.execPath, [f], { cwd: root, timeout: LIMIT }); let out = '';
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => {
      const s = Math.round((Date.now() - started) / 1000), word = code === 0 ? '合格' : code === 3 ? '見送り' : s * 1000 >= LIMIT ? `不合格(上限の ${LIMIT / 1000} 秒で止めました)` : '不合格';
      if (code === 3) skip.push(f); else if (code !== 0) bad.push(f);
      console.log(`${word} ${f} ${s}秒${code === 0 ? '' : '\n' + out.slice(-3000)}`); ok();
    });
  });
  await Promise.all([0, 1].map(async () => { for (let f; (f = queue.shift());) await run(f); }));
  console.log(`${files.length} 本のうち不合格 ${bad.length} 本、見送り ${skip.length} 本`);
  for (const [f, cmd] of Object.entries(SEPARATE)) console.log(`ここでは走らせないもの(quality.yml の別の仕事): ${cmd}`);
  process.exitCode = !files.length || bad.length || (process.env.CI && skip.length) ? 1 : 0;
}
