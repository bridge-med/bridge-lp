#!/usr/bin/env node
// 製品ごとの通しのテスト(<製品>/tests/*.e2e.cjs)をまとめて走らせる。BROWSER で chromium / firefox / webkit。
import { readdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const files = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'tests')))
  .flatMap((d) => readdirSync(join(root, d.name, 'tests')).filter((f) => f.endsWith('.e2e.cjs')).map((f) => join(d.name, 'tests', f)));
const queue = [...files]; const bad = [];
const run = (f) => new Promise((ok) => {
  const c = spawn(process.execPath, [f], { cwd: root, timeout: 120000 }); let out = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => { if (code !== 0) bad.push(f); console.log(`${code === 0 ? '合格' : '不合格'} ${f}${code === 0 ? '' : '\n' + out.slice(-3000)}`); ok(); });
});
await Promise.all([0, 1].map(async () => { for (let f; (f = queue.shift());) await run(f); }));
console.log(`${files.length} 本のうち不合格 ${bad.length} 本`);
process.exitCode = bad.length ? 1 : 0;
