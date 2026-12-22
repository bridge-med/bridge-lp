#!/usr/bin/env node
// 公開中の製品と公式サイトを、ブラウザで横断して確かめる。
//   node scripts/quality/run.mjs                      このリポジトリの中身を全部の検査で
//   node scripts/quality/run.mjs --only keiji,compass 製品をしぼる
//   node scripts/quality/run.mjs --suite fault        検査をしぼる(load / fault / layout / nojs / a11y / weight / claims)
//   node scripts/quality/run.mjs --live               公開中のサイト(別リポジトリの製品も。読むだけ)
//   node scripts/quality/run.mjs --at study-board=http://127.0.0.1:8080/   製品の場所を差し替える
//   BROWSER=webkit で WebKit、firefox で Firefox。playwright が要る(a11y は axe-core も)。
// 失敗があれば終了コード 1。外への通信(計測を含む)は止めるか、読み込みだけを通す。
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, PAGES, HOSTS } from './products.mjs';
import { isFalseSuccess, overlaps } from './rules.mjs';

const require = createRequire(import.meta.url);
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const LIVE = process.argv.includes('--live');
const ROOT = resolve(arg('--root') || join(dirname(fileURLToPath(import.meta.url)), '../..'));
const OUT = arg('--out');
const only = arg('--only')?.split(',');
const suites = (arg('--suite') || 'load,fault,layout,nojs,a11y,weight,claims').split(',');
const at = Object.fromEntries(process.argv.flatMap((a, i) => (a === '--at' ? [process.argv[i + 1].split(/=(.*)/s).slice(0, 2)] : [])));
const NAME = process.env.BROWSER || 'chromium';
const WIDTHS = [[320, 640], [375, 667], [390, 844], [402, 874], [430, 932], [768, 1024], [844, 390], [1280, 800], [1920, 1080]];
const CTYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

const server = LIVE ? null : createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/bridge-lp(?=\/)/, '');
  let f = resolve(ROOT, '.' + p);
  if (f !== ROOT && !f.startsWith(ROOT + sep)) { r.writeHead(403); return r.end(); }
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': CTYPE[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
if (server) await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = LIVE ? 'https://bridge-med.jp' : `http://127.0.0.1:${server.address().port}`;
const own = new URL(base).host;

const targets = [];
for (const p of PRODUCTS) {
  const url = at[p.id] || (LIVE ? p.live : p.path && base + p.path);
  if (url && (!only || only.includes(p.id))) targets.push({ ...p, url, product: true });
}
const held = PRODUCTS.filter((p) => p.frozen).map((p) => p.intro);   // 統合中の製品の紹介は、別の担当が直す
for (const p of PAGES) if (!only || only.includes(p)) targets.push({ id: p, name: p, url: base + p, webgl: p === '/', frozen: held.includes(p) });

const problems = []; const notes = []; const knowns = new Set(); const weights = {};
// 統合中(frozen)の製品は、合否に入れずに参考へ書く
// known は、いま直せない問題を理由つきで分けておくもの。保存の偽の成功は、known に書いても合格にしない
const fail = (t, suite, msg) => {
  const k = (t.known?.items || []).find((x) => x.suite === suite && x.has.test(msg));
  if (k && !isFalseSuccess(msg) && !msg.includes('成功の知らせ')) return void knowns.add(`${t.id}: ${suite} ${msg.slice(0, 120)}(${t.known.why})`);
  return (t.frozen ? notes.push(`${t.id}(統合中): ${suite} ${msg}`) : problems.push({ id: t.id, suite, msg }));
};
const browser = await require('playwright')[NAME].launch();

async function open(t, { init, js = true, size = [390, 844], ctx = {} } = {}) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', javaScriptEnabled: js, serviceWorkers: 'block', ...ctx });
  const page = await c.newPage();
  const log = { errors: [], hosts: new Set(), missing: [], bytes: 0 };
  const host = new URL(t.url).host;
  await c.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (!/^https?:$/.test(u.protocol)) return route.continue();
    if (u.host !== own && u.host !== host) {
      log.hosts.add(u.host);
      // 計測は止める。書体は手元の検査では止める(届かないときの見え方も兼ねる)
      if (!LIVE || /goatcounter|zgo\.at/.test(u.host)) return route.abort();
    }
    return route.continue();
  });
  page.on('pageerror', (e) => log.errors.push(e.message.split('\n')[0]));
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && (u.host === own || u.host === host)) log.missing.push(`${r.status()} ${u.pathname}`);
    if (suites.includes('weight')) { try { log.bytes += (await r.body()).length; } catch { /* 転送の途中で閉じた */ } }
  });
  await page.addInitScript(() => { window.print = () => {}; });   // 印刷の窓は、画面のない Firefox で検査を止める
  if (init) await page.addInitScript(init);
  await page.goto(t.url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(t.webgl ? 900 : 350);
  return { page, log, close: () => c.close() };
}

// 保存できない端末。成功の知らせが出たら記録する。
const FULL = () => {
  const real = Storage.prototype.setItem;
  window.__said = [];
  Storage.prototype.setItem = function (k, v) {
    if (window.__allow) return real.call(this, k, v);
    window.__writes = (window.__writes || 0) + 1;
    throw new DOMException('quota', 'QuotaExceededError');
  };
  const hear = (n) => { const s = (n.textContent || '').trim(); if (s && s.length < 140) window.__said.push(s); };
  const start = () => new MutationObserver((l) => l.forEach((m) => { m.addedNodes.forEach(hear); if (m.type === 'characterData') hear(m.target); }))
    .observe(document, { childList: true, subtree: true, characterData: true });
  start();
};
const DENIED = () => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); };
const BROKEN = () => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return g.call(this, k) === null && this === window.localStorage ? '{"broken":' : g.call(this, k); }; };

async function fillAndPress(page, rounds = 28) {
  page.on('dialog', (d) => d.accept('検査').catch(() => {}));
  const home = page.url().split('#')[0];
  const seen = new Set();
  for (let n = 0; n < rounds; n++) {
    const label = await page.evaluate((pressed) => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && !e.disabled; };
      for (const e of document.querySelectorAll('input,textarea,select')) {
        if (!vis(e) || e.dataset.qa) continue; e.dataset.qa = 1;
        if (e.type === 'checkbox' || e.type === 'radio') { if (!e.checked) e.click(); continue; }
        if (e.type === 'file' || e.type === 'button' || e.type === 'submit') continue;
        const v = e.tagName === 'SELECT' ? [...e.options].map((o) => o.value).filter(Boolean).pop() : e.type === 'date' ? '2026-12-22' : e.type === 'month' ? '2026-12' : e.type === 'time' ? '09:30' : /number|range/.test(e.type) ? '12' : '検査の入力';
        if (v === undefined || e.value) continue;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const key = (e) => (e.id || '') + '|' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40);
      const b = [...document.querySelectorAll('button,[role=button],input[type=submit]')].filter(vis).find((e) => !pressed.includes(key(e)));
      if (!b) return null;
      b.click(); return key(b);
    }, [...seen]).catch(() => 'moved');
    if (label === null) break;
    seen.add(label);
    await page.waitForTimeout(70);
    if (page.url().split('#')[0] !== home) break;
  }
  return seen.size;
}

// 文字が出るまで5秒は待つ。描くのに時間のかかる製品を、真っ白と取り違えない
const blank = async (page) => {
  for (const end = Date.now() + 5000; ;) {   // 描画の回数で待つ waitForFunction は、立体の重い面で進まない
    if ((await page.evaluate(() => document.body.innerText.trim().length)) >= 40) return false;
    if (Date.now() > end) return true;
    await page.waitForTimeout(250);
  }
};

const CHECKS = {
  async load(t) {
    const { page, log, close } = await open(t);
    log.errors.forEach((e) => fail(t, 'load', `JavaScript のエラー: ${e}`));
    log.missing.forEach((e) => fail(t, 'load', `読み込めないファイル: ${e}`));
    [...log.hosts].filter((h) => !HOSTS.includes(h)).forEach((h) => fail(t, 'load', `一覧にない外部の送り先: ${h}`));
    if (await blank(page)) fail(t, 'load', '画面に文字がほとんどない');
    await close();
  },
  async fault(t) {
    if (!t.product || !t.saves || t.frozen) return;
    for (const [what, init] of [['保存先に触れない', DENIED], ['保存データが壊れている', BROKEN]]) {
      const { page, log, close } = await open(t, { init });
      log.errors.forEach((e) => fail(t, 'fault', `${what}とき、JavaScript のエラー: ${e}`));
      if (await blank(page)) fail(t, 'fault', `${what}とき、画面が出ない`);
      await close();
    }
    const { page, log, close } = await open(t, { init: FULL });
    const pressed = await fillAndPress(page);
    const r = await page.evaluate(() => ({ said: window.__said || [], writes: window.__writes || 0 })).catch(() => ({ said: [], writes: 0 }));
    [...new Set(r.said.filter(isFalseSuccess))].slice(0, 4).forEach((s) => fail(t, 'fault', `保存できないのに成功の知らせ: 「${s.slice(0, 80)}」`));
    log.errors.forEach((e) => fail(t, 'fault', `保存できないとき、JavaScript のエラー: ${e}`));
    notes.push(`${t.id}: ボタン ${pressed} 個、失敗させた保存 ${r.writes} 回`);
    await close();
  },
  async layout(t) {
    const { page, close } = await open(t);
    for (const [w, h] of WIDTHS) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(60);
      const [over, at] = await page.evaluate(() => {
        const d = document.documentElement, w = d.clientWidth, over = d.scrollWidth - w;
        // はみ出しを作っている一番内側の要素。横に送れる枠の中身は除く
        const inBox = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
        const e = over > 1 && [...document.querySelectorAll('body *')].reverse().find((x) => x.getBoundingClientRect().right > w + 1 && getComputedStyle(x).position !== 'fixed' && !inBox(x));
        return [over, e ? `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}「${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 24)}」` : ''];
      });
      if (over > 1) fail(t, 'layout', `${w}×${h} で横に ${over}px はみ出す ${at}`);
    }
    await close();
  },
  async nojs(t) {
    if (t.product) return;   // 道具は JavaScript が前提。公式サイトの面は、無効でも読めて進めること
    for (const size of [[390, 844], [1280, 800]]) {
      const { page, close } = await open(t, { js: false, size });
      const boxes = await page.locator('h1:visible, header a:visible, main a:visible, .copy p:visible, .cta-wrap a:visible').evaluateAll((l) => l.slice(0, 40).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.textContent || '').trim().slice(0, 16), x: r.x, y: r.y, w: r.width, h: r.height, tag: e.tagName }; }));
      const h1 = boxes.filter((b) => b.tag === 'H1');
      if (!h1.length) fail(t, 'nojs', `${size[0]}px: 大見出しが見えない`);
      for (const a of h1) for (const b of boxes) if (b.tag !== 'H1' && overlaps(a, b)) fail(t, 'nojs', `${size[0]}px: 「${a.t}」と「${b.t}」が重なる`);
      await close();
    }
  },
  async a11y(t) {
    if (t.frozen) return;
    let src; try { src = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { notes.push('axe-core がないので a11y を飛ばした'); return; }
    const { page, close } = await open(t, { ctx: { reducedMotion: 'reduce' } });
    await page.evaluate(src);
    const look = () => page.evaluate(() => window.axe.run({ resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then((r) => r.violations.filter((x) => /critical|serious/.test(x.impact)).map((x) => `${x.id} ${x.nodes.length}か所 ${x.nodes[0].target.join(' ')}`.slice(0, 160))));
    let v = await look();
    if (v.length) { await page.waitForTimeout(1200); v = await look(); }   // 現れる途中の薄い文字を、読みにくい文字と取り違えない
    v.forEach((x) => fail(t, 'a11y', x));
    await close();
  },
  async weight(t) {
    const { log, close } = await open(t);
    weights[t.id] = Math.round(log.bytes / 1024);
    const max = t.webgl ? 6000 : 2500;
    if (weights[t.id] > max) fail(t, 'weight', `最初の読み込みが ${weights[t.id]}KB(上限 ${max}KB)`);
    await close();
  },
  async claims(t) {
    if (!t.claims || !t.intro) return;
    const text = async (url) => { const { page, close } = await open({ url }); const s = await page.evaluate(() => document.documentElement.textContent); await close(); return s; };
    const [a, b] = [await text(base + t.intro), await text(t.url)];
    for (const [x, y] of t.claims) if (a.includes(x) && !b.includes(y)) fail(t, 'claims', `紹介の「${x}」が本体に見当たらない`);
  },
};

const jobs = targets.flatMap((t) => suites.map((s) => [t, s]));
const t0 = Date.now();
await Promise.all(Array.from({ length: Number(arg('--jobs') || 3) }, async () => {
  for (let j; (j = jobs.shift());) {
    const [t, s] = j, from = Date.now(); let timer;
    // 1つの検査が止まっても全体を止めない。遅いものは途中でも名前を出す
    const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('90秒で打ち切り')), 90000); });
    try { await Promise.race([CHECKS[s](t), limit]); } catch (e) { fail(t, s, `検査が終わらなかった: ${e.message.split('\n')[0]}`); }
    clearTimeout(timer);
    const sec = Math.round((Date.now() - from) / 1000);
    if (sec >= 15) console.error(`遅い検査: ${t.id} ${s} ${sec} 秒(残り ${jobs.length})`);
  }
}));
await browser.close(); server?.close();

const lines = [`# 横断検査(${NAME}、${LIVE ? '公開中のサイト' : 'リポジトリの中身'})`, '', `対象 ${targets.length}、検査 ${suites.join('・')}、${Math.round((Date.now() - t0) / 1000)} 秒。問題 ${problems.length} 件。`, ''];
if (problems.length) lines.push('| 対象 | 検査 | 内容 |', '|---|---|---|', ...problems.map((p) => `| ${p.id} | ${p.suite} | ${p.msg.replace(/\|/g, '\\|').replace(/\s+/g, ' ')} |`), '');
if (knowns.size) lines.push('## 既知の問題(理由つきで合否から外したもの)', '', ...[...knowns].map((n) => `- ${n}`), '');
if (notes.length) lines.push('## 参考', '', ...[...new Set(notes)].map((n) => `- ${n}`), '');
if (Object.keys(weights).length) lines.push('## 最初の読み込み(KB)', '', Object.entries(weights).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' / '), '');
const report = lines.join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, report, { flag: 'a' });
if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, `${NAME}.md`), report); }
process.exitCode = problems.length ? 1 : 0;
