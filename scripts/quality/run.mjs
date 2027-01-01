#!/usr/bin/env node
// 公開中の製品と公式サイトを、ブラウザで横断して確かめる。
//   node scripts/quality/run.mjs                      このリポジトリの中身を全部の検査で
//   node scripts/quality/run.mjs --only keiji,compass 製品をしぼる
//   node scripts/quality/run.mjs --suite fault        検査をしぼる(load / fault / egress / layout / nojs / a11y / weight / claims)
//   node scripts/quality/run.mjs --live               公開中のサイト(別リポジトリの製品も。読むだけ)
//   node scripts/quality/run.mjs --at study-board=http://127.0.0.1:8080/   製品の場所を差し替える
//   BROWSER=webkit で WebKit、firefox で Firefox。playwright が要る(a11y は axe-core も)。
// 失敗があれば終了コード 1。外への通信(計測を含む)は止めるか、読み込みだけを通す。
import { createServer } from 'node:http';
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, PAGES, HOSTS } from './products.mjs';
import { carries, isFalseSuccess, overlaps } from './rules.mjs';

const require = createRequire(import.meta.url);
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const LIVE = process.argv.includes('--live');
const ROOT = resolve(arg('--root') || join(dirname(fileURLToPath(import.meta.url)), '../..'));
const OUT = arg('--out');
const only = arg('--only')?.split(',');
const suites = (arg('--suite') || 'load,fault,egress,layout,nojs,a11y,weight,claims').split(',');
const at = Object.fromEntries(process.argv.flatMap((a, i) => (a === '--at' ? [process.argv[i + 1].split(/=(.*)/s).slice(0, 2)] : [])));
const NAME = process.env.BROWSER || 'chromium';
const WIDTHS = [[320, 640], [375, 667], [390, 844], [402, 874], [430, 932], [768, 1024], [844, 390], [1280, 800], [1920, 1080]];
const CTYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

const server = LIVE ? null : createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/bridge-lp(?=\/)/, '');
  let f = resolve(ROOT, '.' + p);
  if (f !== ROOT && !f.startsWith(ROOT + sep)) { r.writeHead(403); return r.end(); }
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f) && existsSync(`${f}.html`)) f += '.html';   // GitHub Pages と同じく、拡張子のない道は .html を返す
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

async function open(t, { init, js = true, size = [390, 844], ctx = {}, count, tell } = {}) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', javaScriptEnabled: js, serviceWorkers: 'block', ...ctx });
  const page = await c.newPage();
  const log = { errors: [], hosts: new Set(), missing: [], bytes: 0, sent: [] };
  const host = new URL(t.url).host;
  await c.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (!/^https?:$/.test(u.protocol)) return route.continue();
    const q = route.request();
    log.sent.push({ to: u.host, how: q.method(), text: [q.url(), JSON.stringify(q.headers()), q.postDataBuffer()?.toString('utf8') || ''].join('\n') });
    if (count && u.host === 'gc.zgo.at') return route.fulfill({ contentType: 'text/javascript', body: count });
    if (u.host !== own && u.host !== host) {
      log.hosts.add(u.host);
      // 計測は止める。書体は手元の検査では止める(届かないときの見え方も兼ねる)。目印を入れて回る egress と、読むだけでない要求は、公開中のサイトでも必ず止める
      if (!LIVE || count || q.method() !== 'GET' || /goatcounter|zgo\.at/.test(u.host)) return route.abort();
    }
    return route.continue();
  });
  if (count) await c.routeWebSocket(/./, (w) => {   // つないだ振りだけをして、流れた文を記録する
    const say = (text) => log.sent.push({ to: new URL(w.url()).host, how: 'WebSocket', text });
    say(w.url()); w.onMessage((m) => say(String(m)));
  });
  page.on('pageerror', (e) => log.errors.push(e.message.split('\n')[0]));
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && (u.host === own || u.host === host)) log.missing.push(`${r.status()} ${u.pathname}`);
    if (suites.includes('weight')) { try { log.bytes += (await r.body()).length; } catch { /* 転送の途中で閉じた */ } }
  });
  if (tell) await c.exposeFunction('__tell', tell);   // init より先に置く。画面が替わっても、Node の側に残る
  await page.addInitScript(() => { window.print = () => {}; });   // 印刷の窓は、画面のない Firefox で検査を止める
  if (init) await page.addInitScript(init);
  await page.goto(t.url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(t.webgl ? 900 : 350);
  return { page, log, close: () => c.close() };
}

// 保存できない端末。成功の知らせが出たら記録する。
// 数と知らせは、その場で Node へ送る(open の tell)。画面の中に溜めると、ボタンで別の画面へ移ったときに、移る前の分が消える
const FULL = () => {
  const real = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (window.__allow) return real.call(this, k, v);
    window.__tell({ write: 1 });
    throw new DOMException('quota', 'QuotaExceededError');
  };
  const hear = (n) => { const s = (n.textContent || '').trim(); if (s && s.length < 140) window.__tell({ said: s }); };
  const start = () => new MutationObserver((l) => l.forEach((m) => { m.addedNodes.forEach(hear); if (m.type === 'characterData') hear(m.target); }))
    .observe(document, { childList: true, subtree: true, characterData: true });
  start();
};
const DENIED = () => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); };
const BROKEN = () => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return g.call(this, k) === null && this === window.localStorage ? '{"broken":' : g.call(this, k); }; };

// 計測の count.js の代わり。本物と同じ項目(画面の道・題・参照元・URL の「?」以降・押したものの名前)を、同じ宛先へ送ろうとする。届く前に open が止める
const COUNT_JS = `(function () {
  var g = window.goatcounter = window.goatcounter || {};
  var tag = document.querySelector('script[data-goatcounter]'), to = tag ? tag.dataset.goatcounter : 'https://bridgemed.goatcounter.com/count';
  g.count = function (v) {
    v = v || {};
    var c = document.querySelector('link[rel="canonical"][href]'), at = c ? new URL(c.href, location) : location;
    new Image().src = to + '?' + new URLSearchParams({ p: v.path || at.pathname + at.search, t: v.title || document.title, r: v.referrer || document.referrer, e: !!v.event, q: location.search });
  };
  g.bind_events = function () {
    document.querySelectorAll('[data-goatcounter-click]').forEach(function (e) {
      e.addEventListener('click', function () { g.count({ event: true, path: e.dataset.goatcounterClick || e.name || e.id, title: e.dataset.goatcounterTitle || e.title || (e.innerHTML || '').slice(0, 200) }); });
    });
  };
  if (!g.no_onload) g.count();
  if (!g.no_events) g.bind_events();
})();`;
// 目印。英数字の部分は、URL・JSON・フォームのどの形でも変わらず残る。20 字より長くする(短い文を送らない作りがある)
const MARK = 'KANARI7Q', MARK_N = '7305119', MARKED = `${MARK} 目印の架空の文章です。二十文字より長く書いた記録`;

/** 入力欄を埋め、見えているボタンを順に押す。marked なら、どの欄も目印で上書きし、div で作ったボタンと画面の中のリンクも押す。
 *  質問が続く画面を先へ進めるように、見出しが変われば同じ名前のボタンも押し、「次へ」は先に、戻る・消すはほかに押すものがなくなってから押す */
async function fillAndPress(page, rounds = 28, marked = false) {
  page.on('dialog', (d) => d.accept('検査').catch(() => {}));
  const home = page.url().split('#')[0];
  const seen = new Set(); let filled = 0, idle = 0;
  for (let n = 0; n < rounds; n++) {
    const [label, more] = await page.evaluate(([pressed, text, num, patient]) => {
      let marked = 0;
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && !e.disabled; };
      for (const e of document.querySelectorAll('input,textarea,select')) {
        if (!vis(e) || e.dataset.qa) continue; e.dataset.qa = 1;
        if (e.type === 'checkbox' || e.type === 'radio') { if (!e.checked) e.click(); continue; }
        if (e.type === 'file' || e.type === 'button' || e.type === 'submit') continue;
        if (text && /^(text|search|url|email|tel|number|textarea)$/.test(e.type)) {
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, e.type === 'number' ? num : e.type === 'email' ? `${text.split(' ')[0]}@example.invalid` : text);
          e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
          marked++; continue;
        }
        const v = e.tagName === 'SELECT' ? [...e.options].map((o) => o.value).filter(Boolean).pop() : e.type === 'date' ? '2026-12-22' : e.type === 'month' ? '2026-12' : e.type === 'time' ? '09:30' : /number|range/.test(e.type) ? '12' : '検査の入力';
        if (v === undefined || e.value) continue;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const head = text ? [...document.querySelectorAll('h1,h2,[role=heading]')].filter(vis).map((e) => e.textContent.trim()).join('/').slice(0, 80) + '|' : '';
      const key = (e) => head + (e.id || '') + '|' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40);
      const left = [...document.querySelectorAll(`button,[role=button],input[type=submit]${text ? ',[tabindex="0"],a[href^="#"]' : ''}`)].filter(vis).filter((e) => !pressed.includes(key(e)));
      const says = (re) => (e) => re.test(key(e).slice(head.length)), late = says(/戻る|閉じる|前へ|やめる|キャンセル|消す|削除|リセット|はじめから/);
      const b = text ? left.find(says(/次へ|進む|スキップ/)) || left.find((e) => !late(e)) || (patient ? left[0] : undefined) : left[0];
      if (!b) return [null, marked];
      b.click(); return [key(b), marked];
    }, [[...seen], marked && MARKED, MARK_N, idle > 0]).catch(() => ['moved', 0]);
    filled += more;
    if (label === null) { if (!marked || ++idle > 2) break; await page.waitForTimeout(500); continue; }   // 画面の切り替わりの途中かもしれない
    idle = 0; seen.add(label);
    await page.waitForTimeout(70);
    if (page.url().split('#')[0] !== home) {
      if (!marked) break;
      // 移った先から戻って、残りのボタンも押す。押した後の移動がまだ続いていて重なったら、1 回だけやり直す(2 回目も失敗したら、検査の失敗)
      const back = () => page.goto(home, { waitUntil: 'load' });
      await page.waitForTimeout(250); await back().catch(async () => { await page.waitForTimeout(700); await back(); }); await page.waitForTimeout(350);
    }
  }
  return { pressed: seen.size, filled };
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
    const said = []; let writes = 0;
    const { page, log, close } = await open(t, { init: FULL, tell: (m) => { if (m.write) writes += m.write; if (m.said) said.push(m.said); } });
    page.on('dialog', (d) => said.push(d.message()));   // 知らせの窓(alert)の文も見る。閉じるのは fillAndPress
    // 送られている途中の分が届くのを待つ。押した先で別のページへ移る製品では、移った先に出る知らせも聞く
    // (待たないと、Firefox で「失敗 → 移動 → 移った先で『保存しました』」を時々見逃す。qa 2026-12-27)
    const hear = async () => { await page.waitForTimeout(300); await page.waitForLoadState('load').catch(() => 0); await page.evaluate(() => 0).catch(() => 0); };
    let { pressed } = await fillAndPress(page); await hear();
    // 順に押すだけでは保存に届かない製品は、products.mjs の steps の画面で、書いて押す
    if (t.steps) await page.addInitScript((seed) => { window.__allow = true; for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); window.__allow = false; }, t.seed || {});
    for (const [p, button] of t.steps || []) {
      await page.goto(new URL(p, t.url).href, { waitUntil: 'load' }); await page.waitForTimeout(900);
      const fields = page.locator('input:visible,textarea:visible');
      for (let i = 0, n = await fields.count(); i < n; i++) await fields.nth(i).fill('検査の入力').catch(() => {});
      await page.getByText(button, { exact: true }).last().click(); pressed++;
      await page.waitForTimeout(900); await hear();
    }
    if (!writes) fail(t, 'fault', '一度も保存を試していないので、検査が効いていない(products.mjs の steps に、保存に届く画面とボタンを書く)');
    [...new Set(said.filter(isFalseSuccess))].slice(0, 4).forEach((s) => fail(t, 'fault', `保存できないのに成功の知らせ: 「${s.slice(0, 80)}」`));
    log.errors.forEach((e) => fail(t, 'fault', `保存できないとき、JavaScript のエラー: ${e}`));
    notes.push(`${t.id}: ボタン ${pressed} 個、失敗させた保存 ${writes} 回`);
    await close();
  },
  // 書いた文が、どこへも出ていかないか。目印を入れて回り、出ていくすべてのリクエスト(URL・ヘッダー・本文)と読み上げに目印がないことを見る。
  // 自分のサイトへ向かうものも見る(URL に載せれば、置き場の会社の記録に残る)
  async egress(t) {
    if (!t.product) return;
    const name = (h) => (h === own ? '自分のサイトの URL' : h.replace(/^[a-z0-9]{16,}\./, '…'));   // 番号のような接続先の名前は、記録に残さない
    const dir = !at[t.id] && t.path && join(ROOT, t.path);
    const all = t.pages || (dir ? readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.html') && !/^(tests|worker)|[[(+]|404/.test(f)).map((f) => f.replace(/(^|\/)index\.html$/, '$1')).sort() : ['']);
    const step = t.pages || process.argv.includes('--all-pages') ? 1 : Math.max(1, all.length / 8);   // 同じ部品の画面が並ぶ製品は、8 枚を等間隔に選ぶ
    const pick = all.filter((_, i) => Math.floor(i / step) !== Math.floor((i - 1) / step));
    const { page, log, close } = await open(t, { count: COUNT_JS });
    await page.addInitScript((seed) => {
      for (const [k, v] of Object.entries(seed)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      if (window.speechSynthesis) window.speechSynthesis.speak = (u) => { fetch('https://speech.invalid/', { method: 'POST', body: u.text }).catch(() => {}); };   // 声の種類によっては外部で合成される
    }, t.seed || {});
    page.context().on('page', (p) => p.waitForLoadState().then(() => p.close()).catch(() => {}));   // 別のタブで開くもの。リクエストは同じ網で見える
    let filled = 0, pressed = 0; const links = new Set();
    const look = async () => {
      const hosts = await page.evaluate((m) => [...document.querySelectorAll('a[href]')].filter((a) => /^(https?|mailto):/.test(a.href) && a.host !== location.host && a.href.includes(m)).map((a) => a.host || 'メール'), MARK).catch(() => []);
      hosts.forEach((h) => links.add(h));
    };
    for (const [p, button] of [...(t.steps || []), ...pick.map((x) => [x])]) {
      await page.goto(new URL(p, t.url).href, { waitUntil: 'load' }); await page.waitForTimeout(t.webgl ? 900 : 500);
      if (button) {
        const fields = page.locator('input:visible,textarea:visible');
        for (let i = 0, n = await fields.count(); i < n; i++) await fields.nth(i).fill(MARKED).then(() => { filled++; }, () => {});
        await look();
        await page.getByText(button, { exact: true }).last().click(); pressed++;
        await page.waitForTimeout(2500);
      } else { const r = await fillAndPress(page, 80, true); pressed += r.pressed; filled += r.filled; await look(); }
      await page.waitForTimeout(400);   // 少し待ってから送る作りも拾う
    }
    await page.goto('about:blank'); await page.waitForTimeout(300);   // 閉じるときに送る作りも拾う
    const out = log.sent.filter((s) => s.to !== own && s.to !== new URL(t.url).host);
    for (const s of new Set(log.sent.filter((x) => carries(x.text, MARK) || carries(x.text, MARK_N)).map((x) => `${x.how} ${name(x.to)}`))) fail(t, 'egress', `書いた文が外へ出る: ${s}`);
    if (filled && t.typed === false) fail(t, 'egress', `書く欄がない製品のはずが、${filled} か所に書けた(products.mjs の typed: false を消す)`);
    if (!filled && t.typed !== false) fail(t, 'egress', '目印を入れられる欄に届かず、検査が効いていない(書く欄がない製品なら、products.mjs に typed: false)');
    notes.push(`${t.id}: egress 画面 ${pick.length + (t.steps?.length || 0)} 枚(全 ${all.length} 枚)、目印 ${filled} か所、ボタン ${pressed} 個、外部へのリクエスト ${out.length} 件(${[...new Set(out.map((s) => name(s.to)))].join('・') || 'なし'})${links.size ? `、押すと書いた文が渡るリンク: ${[...links].join('・')}` : ''}`);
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
    const max = s === 'egress' ? 240 : 90;
    const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${max}秒で打ち切り`)), max * 1000); });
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
