/* Products の「探す」を、実際のブラウザで打って確かめる(日本語変換の途中・0件・Enter・再読み込み)。
   node scripts/tests/products-find.e2e.cjs(playwright が要る。CI の node --test では走らない) */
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
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const b = await engine.launch();
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(NAME === 'firefox' ? {} : { isMobile: true }), locale: 'ja-JP' });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/products/index.html`);
    await p.waitForSelector('#findQ', { state: 'visible' });
    const c = NAME === 'chromium' && await p.context().newCDPSession(p);   // 日本語変換の途中を作れるのは Chromium だけ
    const names = () => p.$$eval('#results .item-name', l => l.map(x => x.firstChild.textContent));
    const zero = () => p.isVisible('#findEmpty');
    await p.tap('#findQ');
    for (const t of ['k', 'き', 'きゅ', 'きゅうsh', 'きゅうし', 'きゅうしん', '休診']) {
      if (c) await c.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
      else await p.$eval('#findQ', (e, v) => { e.dispatchEvent(new Event('compositionstart')); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, t);   // fill は Firefox では変換の確定になる
      assert.equal(await zero(), false, `変換の途中「${t}」で0件と言わない`);
      if (/しん|休診|きゅうし$/.test(t)) assert.deepEqual(await names(), ['掲示じたく'], t);
    }
    if (c) await c.send('Input.insertText', { text: '休診' }); else await p.dispatchEvent('#findQ', 'compositionend');
    assert.deepEqual(await names(), ['掲示じたく']);
    assert.match(p.url(), /#find\?q=/);
    const y = s => p.$eval(s, e => e.getBoundingClientRect().top);
    assert.ok(await y('#findN') < await y('#findWho'), 'スマートフォンでは、件数が窓のすぐ下');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelector('#results .item').getBoundingClientRect().top < 300, null, { timeout: 5000 }).catch(() => assert.fail('Enter で結果が見える'));   // なめらかに動くので、着くまで待つ
    await p.reload(); await p.waitForSelector('#results .item');
    assert.deepEqual(await names(), ['掲示じたく'], '再読み込みのあとも同じ');

    await p.fill('#findQ', '面接'); await p.selectOption('#findFee', 'paid');
    assert.match((await p.textContent('#emptyT')).replace(/\u200b/g, ''), /「面接」に合う道具は\d点ありますが/);
    await p.click('#emptyFree'); assert.equal((await names())[0], '面接官の手帖');
    await p.fill('#findQ', '<img src=x onerror=alert(1)>不動産'); assert.equal(await zero(), true);
    assert.equal(await p.$$eval('#emptyT img', l => l.length), 0);
    await p.click('#emptyEx button'); assert.deepEqual(await names(), ['掲示じたく']);
    assert.deepEqual(errs, []);
    console.log('products-find.e2e: 合格');
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
