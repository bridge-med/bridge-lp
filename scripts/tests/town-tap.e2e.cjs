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
const READY = 90000;    // 立体の準備を待つ上限(準備の速さは合否に含めない。混んだ機械では 30 秒を超える)
const FIRST = 10000;    // 準備ができてから、最初の建物を押すまでの上限(手元は Chromium 2〜4 秒、WebKit 1 秒未満。「準備の直後は開かない」を見逃さないため)
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const b = await engine.launch(), bad = [], times = []; let n = 0, live = 0;
  try {
    for (const [width, height] of [[390, 844], [1280, 800]]) {   // 1 つずつ(2 つ同時だと、準備の直後の頁が重くなり、最初の 1 回が遅れる)
      const c = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      await c.route(u => u.hostname !== '127.0.0.1', x => x.abort());
      const p = await c.newPage();
      await p.addInitScript(() => addEventListener('hiraku:live', () => { window.__liveAt = performance.now(); }));   // 町が準備できたときに自分で出す印
      const t0 = Date.now(); await p.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'domcontentloaded' });
      let first = true;
      for (const id of await p.$$eval('.hit', l => l.map(e => e.dataset.id))) {
        // 準備ができたら、どの建物も最初の 1 回で、その場で開くこと(閉じた直後で視点が戻る途中でも)。待つのは、建物が見えていない間だけ
        // (画面の外か、見出しと導入の文の下)。見えた瞬間に測って同じ瞬間に押すので、測ってから押すまでに建物はずれない
        // 最初の建物は、準備を待つところからページの中で行う(準備ができた直後に押す。試験の側の往復を挟まない)
        const r = await p.evaluate(([i, wait]) => new Promise(ok => {
          const e = document.querySelector(`.hit[data-id="${i}"]`), asked = performance.now(); let began = 0;
          (function f() {
            if (!window.__liveAt) return performance.now() - asked < wait ? setTimeout(f, 50) : ok({ notLive: document.documentElement.className });
            began = began || performance.now();
            const q = e.getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2, top = document.elementFromPoint(x, y);
            const hidden = !top || top.closest('.copy, .cta-wrap, .hint');
            if (hidden && performance.now() - began < 90000) return setTimeout(f, 120);   // 遅い検査機では、戻りきるのに 1 分を超える
            if (hidden) return ok({ hidden: true });
            const at = performance.now(), o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 };
            top.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 })); top.dispatchEvent(new PointerEvent('pointerup', o)); top.dispatchEvent(new MouseEvent('click', o));
            // 開くのは押した処理の中。あとから開くのは、待たせているので不合格
            ok({ opened: location.hash === '#town/' + i, covered: Math.round(at - began), sinceLive: Math.round(began - window.__liveAt),
              state: `手前は ${top.tagName}.${top.className}・印 ${location.hash || 'なし'}・選ぶ建物 ${window.__ctl ? window.__ctl.pickAt(x, y) : '立体なし'}・html ${document.documentElement.className}・点 ${Math.round(x)},${Math.round(y)}` });
          })();
        }), [id, NAME === 'firefox' ? 30000 : READY]);
        if (r.notLive !== undefined) {
          if (NAME === 'chromium') bad.push(`${width}×${height} 立体の準備が ${Math.round((Date.now() - t0) / 1000)} 秒で終わらなかった(押す前の段階。html ${r.notLive})`);
          break;
        }
        n++;
        if (r.hidden) { bad.push(`${width}×${height} ${id} が 90 秒たっても見えない(画面の外か文の下)`); continue; }
        if (first) { first = false; live++; times.push(`${width}×${height} 開き始めから ${Math.round((Date.now() - t0) / 1000)} 秒・準備から最初の 1 回まで ${r.sinceLive}ms`); if (!(r.sinceLive <= FIRST)) bad.push(`${width}×${height} 準備から最初の 1 回まで ${r.sinceLive}ms(上限 ${FIRST}ms。開く前の段階で、検査機が遅い)`); }
        if (!r.opened) { bad.push(`${width}×${height} ${id} が最初の 1 回で開かない(準備から ${r.sinceLive}ms・${r.state})`); break; }   // あとから開くと次の建物の確認が崩れるので、この幅はここで終える
        await p.keyboard.press('Escape'); await p.waitForFunction(() => !location.hash, null, { timeout: 15000 });
      }
      await c.close();
    }
    assert.deepEqual(bad.sort(), []);
    if (NAME === 'chromium') assert.equal(live, 2, '立体の町が動かなかった');
    assert.equal(n, live * 8, '押して確かめた建物の数が足りない');
    console.log(`town-tap.e2e: 合格(建物 ${n} 回${live ? '。' + times.join(' / ') : '。立体が動かないブラウザ'})`);
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
