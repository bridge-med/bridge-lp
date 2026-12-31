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
        // 閉じたあと、視点が戻りきるまで建物は動く。戻る途中の建物は、見出しや導入の文の下を通ることも、ボタンの真ん中に手前の別の建物が
        // 重なることもある(どちらも、見えている物が押されるのが正しい)。その建物がいま押せる(文の下でなく、絵がその点でこの建物を選ぶ)
        // 瞬間を待ち、同じ瞬間に押す(確かめてから押すまでに建物がずれない)。90 秒たっても押せなければ、押して落とす。
        // 遅い検査機では戻るのに 1 分を超えるので、止まるのは待たない
        const hit = await p.evaluate(i => new Promise(ok => {
          const R = document.documentElement, e = document.querySelector(`.hit[data-id="${i}"]`), began = performance.now(); let k = 0;
          (function f() {
            const q = e.getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2, top = document.elementFromPoint(x, y);
            if (!top) return ++k > 100 ? ok('') : setTimeout(f, 120);   // まだ画面の外
            const picked = window.__ctl && top.tagName === 'CANVAS' ? window.__ctl.pickAt(x, y) : i;
            const blocked = top.closest('.copy, .cta-wrap, .hint') || picked !== i || /\b(scrub|akon)\b/.test(R.className);
            if (blocked && performance.now() - began < 90000) return setTimeout(f, 120);
            const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 };
            top.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 })); top.dispatchEvent(new PointerEvent('pointerup', o)); top.dispatchEvent(new MouseEvent('click', o));
            // 開くのは押した処理の中。開かなければ、その場の様子を残す(あとから調べられるように)
            ok(top.tagName + '.' + top.className + (location.hash === '#town/' + i ? '' : ` 直後の印 ${location.hash || 'なし'}・選ぶ建物 ${picked}・html ${R.className}・scrollY ${Math.round(scrollY)}・点 ${Math.round(x)},${Math.round(y)}・待ち ${Math.round(performance.now() - began)}ms・立体 ${!!window.__ctl}`));
          })();
        }), id);
        n++; if (!hit) { bad.push(`${width}×${height} ${id} が画面の外にある`); continue; }
        // 遅い検査機では開くまで数秒かかるので、時間でなく、開いたことを待つ
        if (!await p.waitForFunction(i => location.hash === '#town/' + i, id, { timeout: 15000 }).then(() => true, () => false)) bad.push(`${width}×${height} ${id} を押しても開かない(手前は ${hit})`);
        await p.keyboard.press('Escape'); await p.waitForFunction(() => !location.hash, null, { timeout: 15000 });
      }
      await c.close();
    }));
    assert.deepEqual(bad.sort(), []);
    if (NAME === 'chromium') assert.equal(live, 2, '立体の町が動かなかった');
    assert.equal(n, live * 8, '押して確かめた建物の数が足りない');
    console.log(`town-tap.e2e: 合格(建物 ${n} 回${live ? '' : '。立体が動かないブラウザ'})`);
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
