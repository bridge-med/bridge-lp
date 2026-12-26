/* トップの町の建物を押すと、その建物が開くか。立体が動いている間は、絵が指を受けて建物を開く。
   立体が動かないブラウザでは、建物はふつうのリンクになる(links-tap.e2e.cjs が見る)ので、ここでは数えない。
   node scripts/tests/town-tap.e2e.cjs */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const b = await engine.launch(), bad = []; let n = 0, live = 0;
  try {
    await Promise.all([[390, 844], [1280, 800]].map(async ([width, height]) => {
      const c = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      await c.route(u => u.hostname !== '127.0.0.1', x => x.abort());
      const p = await c.newPage(); await p.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
      if (!await p.waitForSelector('html.live', { timeout: 30000 }).then(() => true, () => false)) return;
      live++;
      for (const id of await p.$$eval('.hit', l => l.map(e => e.dataset.id))) {
        // 閉じたあと、視点が戻りきるまで建物は動く。人と同じく、止まってから押す
        const at = await p.evaluate(i => new Promise(ok => {
          const e = document.querySelector(`.hit[data-id="${i}"]`); let a = e.getBoundingClientRect(), still = 0, k = 0;
          (function f() { const q = e.getBoundingClientRect(); still = Math.hypot(q.x - a.x, q.y - a.y) < 1 ? still + 1 : 0; a = q; if (still > 3 || ++k > 100) ok({ x: q.x + q.width / 2, y: q.y + q.height / 2 }); else setTimeout(f, 120); })();
        }), id);
        if (at.x < 0 || at.x > width || at.y < 0 || at.y > height) { bad.push(`${width}×${height} ${id} が画面の外にある`); continue; }
        await p.mouse.click(at.x, at.y); n++;
        // 遅い検査機では開くまで数秒かかるので、時間でなく、開いたことを待つ
        if (!await p.waitForFunction(i => location.hash === '#town/' + i, id, { timeout: 15000 }).then(() => true, () => false)) bad.push(`${width}×${height} ${id} を押しても開かない`);
        await p.keyboard.press('Escape'); await p.waitForFunction(() => !location.hash, null, { timeout: 15000 });
      }
      await c.close();
    }));
    assert.deepEqual(bad.sort(), []);
    if (NAME === 'chromium') assert.equal(live, 2, '立体の町が動かなかった');
    console.log(`town-tap.e2e: 合格(建物 ${n} 回${live ? '' : '。立体が動かないブラウザ'})`);
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
