/* トップ(町)を実際のブラウザで確かめる: JS なし・WebGL なし・動きを減らす設定で、言葉とボタンが重ならず、見えている建物を押すとその建物がひらく。
   node scripts/tests/town.e2e.cjs(playwright が要る。CI の node --test では走らない) */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const SIZES = [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [768, 1024], [960, 540], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]];
const PARTS = ['.logo', '#h1', '.mobile-deck', '.lead', '.copy .eyebrow', '.cta', '#ctaMeta', '.town-principles'];
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/index.html?tod=day`;
  const b = await engine.launch(NAME === 'chromium' ? { args: ['--disable-gpu', '--disable-3d-apis'] } : {});
  const bad = [];
  try {
    for (const mode of ['JSなし', 'WebGLなし', '動きを減らす', '外の書体なし']) for (const [width, height] of SIZES) {
      const c = await b.newContext({ viewport: { width, height }, javaScriptEnabled: mode !== 'JSなし', reducedMotion: mode === '動きを減らす' ? 'reduce' : 'no-preference', hasTouch: true });
      // Chromium の外では、起動の設定で立体を止められないので、画面の側で使えなくする
      if (NAME !== 'chromium') await c.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
      // 院内の回線などで外の書体が読めないとき。代わりの書体は端末で違うので、字の幅も広げて行を増やす
      if (mode === '外の書体なし') await c.route(u => u.hostname !== '127.0.0.1', x => x.abort());
      const p = await c.newPage(); await p.goto(url); await p.waitForTimeout(500);
      if (mode === '外の書体なし') { await p.addStyleTag({ content: '.lead,.mobile-deck{letter-spacing:.08em!important}' }); await p.waitForTimeout(100); }
      const box = [];
      for (const s of PARTS) { const r = await p.locator(s).first().boundingBox(); if (r && r.width && r.height && await p.locator(s).first().isVisible()) box.push([s, r]); }
      for (let i = 0; i < box.length; i++) {
        const [s, r] = box[i];
        if (r.x < -1 || r.x + r.width > width + 1) bad.push(`${mode} ${width}×${height} ${s} が横にはみ出す`);
        for (const [t, q] of box.slice(i + 1)) if (Math.min(r.x + r.width, q.x + q.width) - Math.max(r.x, q.x) > 2 && Math.min(r.y + r.height, q.y + q.height) - Math.max(r.y, q.y) > 2) bad.push(`${mode} ${width}×${height} ${s} と ${t} が重なる`);
      }
      if (!box.some(([s, r]) => s === '.cta' && r.y + r.height <= height)) bad.push(`${mode} ${width}×${height} 主ボタンが最初の画面にない`);
      const at = s => (box.find(([t]) => t === s) || [])[1], lead = at('.lead'), cta = at('.cta'), more = at('.town-principles');
      if (width > 920 && lead && cta && cta.y - (lead.y + lead.height) < 16) bad.push(`${mode} ${width}×${height} 導入文と主ボタンの間が狭い`);
      if (mode !== '外の書体なし' && (!more || more.y + more.height > height)) bad.push(`${mode} ${width}×${height} 「BRIDGEを探索する」が最初の画面に入らない`);
      if (mode === 'WebGLなし' && width !== 1024 && width !== 1920 && width !== 1440) for (const id of await p.$$eval('.hit', l => l.map(a => a.dataset.id))) {
        const r = await p.locator(`.hit[data-id="${id}"]`).boundingBox();
        await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(250);
        const got = await p.evaluate(() => location.hash);
        if (got !== '#town/' + id) bad.push(`${width}×${height} ${id} を押すと ${got || '何も起きない'}`);
        await p.keyboard.press('Escape'); await p.waitForTimeout(250);
      }
      await c.close();
    }
    assert.deepEqual(bad, []);
    console.log('town.e2e: 合格');
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
