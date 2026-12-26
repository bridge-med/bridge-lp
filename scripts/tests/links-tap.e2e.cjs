/* 見えているリンクとボタンが、本当に指で押せるかを確かめる。書いてあるのに押せない(上に何かが重なる、指を受け付けない)を見つける。
   2026-12-16〜26 に、トップの下の「道の先」の5つのリンクが押せないまま公開されていた。その再発を止める。
   node scripts/tests/links-tap.e2e.cjs [頁 …](頁を書かなければ、トップと NAV の頁) */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const PAGES = process.argv.length > 2 ? process.argv.slice(2) : ['index.html', ...['products', 'philosophy', 'projects', 'insights', 'about', 'journal', 'stories', 'community'].map(d => d + '/index.html')];
const server = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}/`, b = await engine.launch(), bad = []; let seen = 0;
  const jobs = PAGES.flatMap(pg => [[390, 844], [1280, 800]].map(size => [pg, size]));
  try {
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let j; (j = jobs.shift());) {
        const [pg, [width, height]] = j;
        const c = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
        await c.route(u => u.hostname !== '127.0.0.1', x => x.abort());
        const p = await c.newPage(); await p.goto(origin + pg, { waitUntil: 'load' }); await p.waitForTimeout(1500);
        const got = await p.evaluate(async () => {
          document.documentElement.style.scrollBehavior = 'auto';
          const out = []; let n = 0;
          for (const e of document.querySelectorAll('main a[href], main button, section a[href], section button, footer a[href], header a[href], header button')) {
            if (e.matches('html.live .hit')) continue;   // 町の建物。立体が動いている間は、絵のほうが指を受ける(下で、押して開くかを見る)
            if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[inert],[aria-hidden="true"]') || e.disabled) continue;
            e.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const q = [...e.getClientRects()].find(r => r.width > 8 && r.height > 8); if (!q) continue;
            const x = q.x + q.width / 2, y = q.y + q.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
            n++; const h = document.elementFromPoint(x, y);
            if (!(h && (e.contains(h) || h.closest('a,button') === e))) out.push(`「${(e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 24)}」(手前は ${h ? h.tagName + '.' + h.className : 'なし'})`);
          }
          return { out, n };
        });
        if (pg === 'index.html') for (const id of await p.$$eval('html.live .hit', l => l.map(e => e.dataset.id))) {
          await p.evaluate(() => scrollTo(0, 0));
          // 閉じたあと、視点が戻りきるまで建物は動く。人と同じく、止まってから押す
          const at = () => p.locator(`.hit[data-id="${id}"]`).boundingBox(); let r = await at();
          for (let k = 0, still = 0; k < 60 && still < 3; k++) { await p.waitForTimeout(120); const q = await at(); still = q && r && Math.hypot(q.x - r.x, q.y - r.y) < 1 ? still + 1 : 0; r = q; }
          if (!r || r.x + r.width / 2 > width) continue;
          await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); got.n++;
          // 遅い検査機では開くまで数秒かかるので、時間でなく、開いたことを待つ
          if (!await p.waitForFunction(i => location.hash === '#town/' + i, id, { timeout: 10000 }).then(() => true, () => false)) got.out.push(`町の建物 ${id}(押しても何も開かない)`);
          await p.keyboard.press('Escape'); await p.waitForFunction(() => !location.hash && !document.documentElement.classList.contains('opened'), null, { timeout: 10000 });
        }
        seen += got.n; for (const t of got.out) bad.push(`${pg} ${width}×${height} 押せない ${t}`);
        await c.close();
      }
    }));
    assert.ok(seen > PAGES.length, '確かめたリンクが少なすぎる');
    assert.deepEqual(bad.sort(), []);
    console.log(`links-tap.e2e: 合格(${seen} 個)`);
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
