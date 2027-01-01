/* 下層9ページを実際のブラウザで確かめる: 印刷で段が透明のまま残らない・JS なしで中身が読める・320px で横にはみ出さない・Insights の検索。
   node scripts/tests/site-pages.e2e.cjs(playwright が要る。CI の node --test では走らない) */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const PAGES = ['insights', 'projects', 'philosophy', 'about', 'community', 'research', 'journal', 'stories', 'starter-kits'];
const hidden = () => [...document.querySelectorAll('[data-reveal]')].filter(e => +getComputedStyle(e).opacity < 1).length;
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}/`, b = await engine.launch(), bad = [];
  try {
    for (const n of PAGES) {
      const p = await b.newPage({ viewport: { width: 320, height: 640 } });
      p.on('pageerror', e => bad.push(n + ' ' + e.message));
      await p.goto(base + n + '/index.html'); await p.waitForTimeout(300);
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push(n + ' 320px で横にはみ出す');
      /* 印刷は、開いた頁の media を途中で切り替えずに、print にした新しい頁を開いて数える。
         Firefox の CI では、途中の切り替えの後、matchMedia は print なのに、画面の外の段の見た目が 4 秒たっても古いままのことがあった。
         画面に入っていない段は、印刷の規則がなければ透明のままなので、見つける力は同じ */
      const q = await b.newPage({ viewport: { width: 320, height: 640 } });
      q.on('pageerror', e => bad.push(n + ' ' + e.message));
      await q.emulateMedia({ media: 'print' });
      await q.goto(base + n + '/index.html'); await q.waitForTimeout(300);
      const k = await q.evaluate(hidden);
      if (k) bad.push(`${n} 印刷で ${k} 段が透明のまま(${await q.evaluate(() => `print=${matchMedia('print').matches} html=${document.documentElement.className} css=${[...document.styleSheets].map(x => { try { return x.cssRules.length; } catch { return '?'; } }).join('/')}`)})`);
      await q.close();
      await p.close();
    }
    const p = await b.newPage({ locale: 'ja-JP' }); await p.goto(base + 'insights/index.html');
    const count = async (q) => { await p.fill('#be-q', q); return p.$$eval('.be-article', l => l.filter(x => !x.hidden).length); };
    for (const q of ['面談', 'めんだん', '１ｏｎ１', '承継', 'KPI', '部下', '最初の30日']) if (!await count(q)) bad.push('Insights「' + q + '」が0件');
    if (await count('レントゲン') || !await p.isVisible('#be-none')) bad.push('Insights 0件のときの行き先が出ない');
    // Journal: 一覧の読み込みに失敗しても 0 件でも、取った高さを保ち、下の節が跳ね上がらない
    if (NAME === 'chromium') for (const [what, reply] of [['失敗', { status: 404, body: '' }], ['0 件', { status: 200, contentType: 'application/json', body: '{"items":[]}' }]]) {
      const j = await b.newPage({ viewport: { width: 390, height: 844 } });
      await j.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
      await j.route(/feed\.json/, async r => { await new Promise(ok => setTimeout(ok, 600)); return r.fulfill(reply); });
      await j.goto(base + 'journal/index.html'); await j.waitForFunction(() => !/読み込んでいます/.test(document.getElementById('jState').textContent)); await j.waitForTimeout(300);
      const cls = await j.evaluate(() => window.__cls); if (cls >= 0.1) bad.push(`journal ${what} のとき、ずれ ${cls.toFixed(3)}`);
      const h = await j.$eval('#jState', e => e.getBoundingClientRect().height); if (h > 844 * 0.46) bad.push(`journal ${what} のとき、空きが ${Math.round(h)}px(45vh まで)`);
      await j.close();
    }
    // メニューを開いている間、Tab は覆われた本文へ出ない。閉じれば戻る。動きを減らす設定では、すぐ開く
    const m = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); await m.goto(base + 'about/index.html');
    await m.focus('#navBurger'); await m.keyboard.press('Enter');
    for (let i = 0; i < 16; i++) {
      await m.keyboard.press('Tab');
      if (await m.evaluate(() => { const a = document.activeElement; return a !== document.body && !a.closest('.site-nav,.nav-drawer'); })) { bad.push('メニューを開いた後の Tab が、覆われた本文へ出る'); break; }
    }
    if (await m.$eval('.drawer-item', e => getComputedStyle(e).transitionDuration) !== '0s') bad.push('動きを減らす設定でも、メニューが動く');
    await m.keyboard.press('Escape');
    if (await m.$$eval('[inert]', l => l.length)) bad.push('メニューを閉じても、本文が止まったまま');
    assert.deepEqual(bad, []);
    console.log('site-pages.e2e: 合格');
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
