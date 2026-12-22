#!/usr/bin/env node
// 変更の前と後で、画面がどこまで変わったかを画像で比べる。
//   node scripts/quality/shots.mjs --before <前の版のフォルダ> --after <後の版のフォルダ> --out <置き場所>
// 変わった画面だけ before / after の画像と一覧(index.html)を残す。合否は付けない(見て判断するため)。
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';
import { PRODUCTS, PAGES } from './products.mjs';

const require = createRequire(import.meta.url);
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const out = resolve(arg('--out') || 'shots'); const only = arg('--only')?.split(',');
if (!arg('--before') || !arg('--after')) { console.error('--before と --after が要る'); process.exit(2); }
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm' };
const serve = (dir) => new Promise((ok) => {
  const root = resolve(dir);
  const s = createServer((q, r) => {
    let f = resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/bridge-lp(?=\/)/, ''));
    if (f !== root && !f.startsWith(root + sep)) { r.writeHead(403); return r.end(); }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
  }).listen(0, '127.0.0.1', () => ok(s));
});
const [a, b] = [await serve(arg('--before')), await serve(arg('--after'))];
const browser = await require('playwright')[process.env.BROWSER || 'chromium'].launch();
const judge = await browser.newPage();
const targets = [...PRODUCTS.filter((p) => p.path).map((p) => p.path), ...PAGES].filter((p) => !only || only.includes(p.replaceAll('/', '')) || only.includes(p));
mkdirSync(out, { recursive: true });

async function shot(server, path, w) {
  const c = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 800 }, locale: 'ja-JP', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p = await c.newPage(); const host = `127.0.0.1:${server.address().port}`;
  await p.route('**/*', (r) => { const u = new URL(r.request().url()); return /^https?:$/.test(u.protocol) && u.host !== host ? r.abort() : r.continue(); });
  try {
    const res = await p.goto(`http://${host}${path}`, { waitUntil: 'load', timeout: 20000 });
    if (!res.ok()) return null;
    await p.addStyleTag({ content: '[data-reveal],[data-reveal] *{opacity:1!important;transform:none!important}' });
    await p.waitForTimeout(500);
    return await p.screenshot({ type: 'jpeg', quality: 72, fullPage: path !== '/', ...(path !== '/' && { clip: { x: 0, y: 0, width: w, height: Math.min(2400, await p.evaluate(() => document.documentElement.scrollHeight)) } }) });
  } finally { await c.close(); }
}
const diff = (x, y) => judge.evaluate(async ([m, n]) => {
  const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/jpeg;base64,' + s; });
  const [i, j] = [await load(m), await load(n)]; const w = i.width; const h = Math.max(i.height, j.height);
  const px = (im) => { const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(im, 0, 0); return c.getImageData(0, 0, w, h).data; };
  const [p, q] = [px(i), px(j)]; let d = 0;
  for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 60) d++;
  return (d / (w * h)) * 100;
}, [x.toString('base64'), y.toString('base64')]);

const jobs = targets.flatMap((p) => [390, 1280].map((w) => [p, w])); const rows = [];
await Promise.all([0, 1, 2].map(async () => {
  for (let j; (j = jobs.shift());) {
    const [p, w] = j; const [x, y] = [await shot(a, p, w).catch(() => null), await shot(b, p, w).catch(() => null)];
    if (!y) { rows.push([p, w, '後の版が開けない']); continue; }
    const pct = x ? await diff(x, y) : 100;
    if (pct < 0.2) continue;
    const name = `${p.replaceAll('/', '_') || '_'}-${w}`;
    if (x) writeFileSync(join(out, `${name}-before.jpg`), x); writeFileSync(join(out, `${name}-after.jpg`), y);
    rows.push([p, w, pct.toFixed(1), name, !!x]);
  }
}));
await browser.close(); a.close(); b.close();
rows.sort((m, n) => (m[0] + m[1] < n[0] + n[1] ? -1 : 1));
writeFileSync(join(out, 'index.html'), `<!doctype html><html lang="ja"><meta charset="utf-8"><title>画面の前と後</title><style>body{font:15px sans-serif;margin:24px}figure{display:inline-block;margin:0 16px 32px 0;vertical-align:top}img{max-width:600px;border:1px solid #ccc}</style><h1>画面の前と後</h1>${rows.filter((r) => r[3]).map(([p, w, d, n, x]) => `<h2>${p} ${w}px(違い ${d}%)</h2>${x ? `<figure><img src="${n}-before.jpg" alt="前"><figcaption>前</figcaption></figure>` : ''}<figure><img src="${n}-after.jpg" alt="後"><figcaption>後</figcaption></figure>`).join('')}`);
console.log(`見た画面 ${targets.length * 2}、変わった画面 ${rows.length}`); rows.forEach((r) => console.log(`${r[0]} ${r[1]}px ${r[2]}${r[3] ? '%' : ''}`));
