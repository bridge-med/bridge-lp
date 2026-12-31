/* Products の「探す」を、実際のブラウザで打って確かめる(日本語変換の途中・0件・Enter・再読み込み)。
   node scripts/tests/products-find.e2e.cjs(playwright が要る。CI の node --test では走らない) */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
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
    await p.fill('#findQ', 'ぬ'.repeat(300)); assert.equal((await p.textContent('#emptyT')).replace(/\u200b/g, '').split('ぬ').length - 1, 40, '0件の文は、長い入力の先頭40字まで返す');
    await p.click('#emptyEx button'); assert.deepEqual(await names(), ['掲示じたく']);

    // 高さは 0.1px で丸めて比べる(Firefox は 44px の行を 43.99997px と返す)
    // 道具の中の書式まで案内する(訪問診療の事務長。前は「道具はありません」だった)。スマートフォンの最初の画面に、書式への入口が入る
    await p.evaluate(() => scrollTo(0, 0)); await p.fill('#findQ', '訪問診療');
    assert.equal(await zero(), false); assert.deepEqual(await names(), ['医療管理実務ライブラリ']);
    const link = p.locator('#results .it-in a').first(), box = await link.boundingBox();
    assert.ok(box && box.y + box.height <= 844 && Math.round(box.height * 10) >= 440, '書式への入口が最初の画面にあり、押せる大きさ ' + JSON.stringify(box));
    assert.match(await p.textContent('#findN'), /^道具 1点・書式 1件$/);
    await Promise.all([p.waitForURL(/medops\/templates\/homecare-operation-check\//), link.tap()]);
    await p.goBack(); await p.waitForSelector('#results .it-in a'); assert.equal(await p.inputValue('#findQ'), '訪問診療', '戻ると、探した言葉が残っている');
    // 題に当たった書式は行の上、探すときの語に当たっただけの書式は行の下。どちらも、読む順と見た目の順が同じ
    for (const [q, id, above] of [['会議', 'manager-starter', true], ['事務長', 'medops', true], ['保健所', 'medops', false]]) {
      await p.fill('#findQ', q); const it = p.locator('#results .it').first(); assert.equal(await it.getAttribute('data-id'), id, q);
      const [a, b] = await it.evaluate(e => ['.it-in', '.item'].map(s => e.querySelector(s).getBoundingClientRect().top)); assert.equal(a < b, above, `「${q}」の書式の位置`);
      assert.equal(await it.evaluate(e => e.firstElementChild.classList.contains('it-in')), above, `「${q}」の読む順`);
    }
    await p.fill('#findQ', '保健所'); await p.click('#results .it-in li:last-child a'); await p.waitForURL(/medops\/templates\/index\.html/);
    await p.waitForFunction(() => document.querySelector('#fQ')?.value, null, { timeout: 5000 }).catch(() => {});
    assert.equal(await p.inputValue('#fQ'), '保健所', '「ほか○件も見る」は、ライブラリの中で同じ言葉を探した状態で開く');

    // 窓と札は最初から HTML にある。JavaScript が描いたあとに、下の一覧を押し下げない(前は 390px で 0.177 ずれていた)
    if (NAME === 'chromium') for (const [width, height] of [[390, 844], [1280, 800]]) {
      const q = await b.newPage({ viewport: { width, height } });
      await q.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
      await q.goto(`http://127.0.0.1:${server.address().port}/products/index.html`, { waitUntil: 'load' }); await q.waitForTimeout(700);
      const cls = await q.evaluate(() => window.__cls); assert.ok(cls < 0.05, `${width}px で開いたあとのずれ ${cls.toFixed(3)}`); await q.close();
    }
    // 1つの条件と道具の名前を、語の途中で割らない。語の区切りの指定(auto-phrase)が効かない Safari と同じ状態で、
    // 書体が届く前(代わりの書体)と届いた後の両方を見る。名前は、空白と <wbr>(漢字と片仮名の間)でだけ折ってよい
    const torn = l => l.filter(e => { const w = document.createTreeWalker(e, 4), r = document.createRange(); let bad = false;
      for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of n.nodeValue.matchAll(/\S+/g)) { r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); bad ||= new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1; }
      return bad; }).map(e => e.textContent);
    for (const width of [320, 390]) for (const face of ['代わりの書体', '読み込んだ書体']) {
      const at = `${width}px・${face}`, q = await b.newPage({ viewport: { width, height: 844 }, locale: 'ja-JP' });
      if (face === '代わりの書体') await q.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
      await q.route(/\.(css|html)$/, async r => { const res = await r.fetch(); return r.fulfill({ response: res, body: (await res.text()).replace(/word-break:\s*auto-phrase/g, '--off:0') }); });
      await q.goto(`http://127.0.0.1:${server.address().port}/products/index.html`); await q.waitForSelector('#catalog .item .facts li'); await q.evaluate(() => document.fonts.ready.then(() => true));
      const cut = await q.$$eval('#catalog .item .facts li', l => l.filter(e => { const w = e.parentElement.clientWidth, r = document.createRange(); r.selectNodeContents(e); const c = getComputedStyle(e);
        return e.getBoundingClientRect().height > parseFloat(c.lineHeight) * 1.5 && [...e.textContent.replace(/\u200b/g, '')].length * parseFloat(c.fontSize) < w; }).map(e => e.textContent));
      assert.deepEqual(cut, [], `${at}: 1行に収まる長さの条件が、途中で割れている`);
      assert.equal(await q.isVisible('#plainNote'), true); assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at} で横にはみ出さない`);
      const NAMES = '#catalog .item-name > span:first-child'; assert.equal(await q.$$eval(NAMES, l => l.length), 28);
      assert.deepEqual(await q.$$eval(NAMES, torn), [], `${at}: 道具の名前が、語の途中で割れている`);
      await q.addStyleTag({ content: '.item-name{font-size:18px!important}' });   // 字の幅が広い書体の代わり。1行に入らない名前が出る
      assert.deepEqual(await q.$$eval(NAMES, torn), [], `${at}: 字が広いとき、道具の名前が語の途中で割れている`);
      await q.fill('#findQ', '面接'); await q.waitForSelector('#results .item'); assert.equal(await q.isVisible('#plainNote'), true, '探した結果の上でも、省いた条件が読める');
      await q.click('#findView'); assert.equal(await q.isVisible('#plainNote'), false, '条件を全部書く表では、1行を出さない'); await q.close();
    }
    // find.js が読めないときは、動かない窓を見せず、一覧だけを使える
    { const q = await b.newPage({ viewport: { width: 390, height: 844 } }); await q.route(/products\/find\.js/, r => r.abort());
      await q.goto(`http://127.0.0.1:${server.address().port}/products/index.html`); await q.waitForTimeout(300);
      assert.equal(await q.isVisible('#findQ'), false, 'find.js がないときは窓を出さない'); assert.equal(await q.$$eval('#catalog .it', l => l.length), 28); await q.close(); }
    // 職種・費用で絞ると、用途の節に残るのは合う行だけ(数と、見えている行が同じ)
    { const q = await b.newPage({ viewport: { width: 390, height: 844 } });
      await q.goto(`http://127.0.0.1:${server.address().port}/products/index.html`); await q.waitForSelector('#findFee');
      const seen = () => q.$$eval('#catalog .it', l => l.filter(e => e.getClientRects().length).map(e => e.dataset.id));
      await q.selectOption('#findFee', 'mail'); assert.deepEqual(await seen(), ['reha-checklist'], '費用で絞ると、合わない行は見えない');
      await q.selectOption('#findFee', 'paid'); assert.deepEqual(await seen(), ['rehaboard']);
      await q.selectOption('#findFee', ''); await q.selectOption('#findWho', 'office');
      const n = +(await q.textContent('#findN')).replace(/\D/g, ''); assert.equal((await seen()).length, n, '職種で絞った数と、見えている行の数が合う');
      await q.selectOption('#findWho', ''); assert.equal((await seen()).length, 28);
      // 先頭の節が絞り込みで消えても、注記の下の余白は広がらない。費用の選択肢は、選んだあと途中で切れない
      const gap = () => q.evaluate(() => { const s = [...document.querySelectorAll('.cat-sec')].find(e => !e.hidden); return getComputedStyle(s).paddingTop; });
      const top = await gap(); await q.selectOption('#findFee', 'mail'); assert.equal(await gap(), top, '見えている最初の節の上の余白');
      for (const [w, v] of [[320, 'mail'], [390, 'mail'], [390, 'demo'], [390, 'paid']]) {
        await q.setViewportSize({ width: w, height: 844 }); await q.selectOption('#findFee', v);
        assert.ok(await q.$eval('#findFee', e => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(e); c.font = s.font; return c.measureText(e.selectedOptions[0].text).width <= e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); }), `${w}px の費用「${v}」が切れる`);
      }
      await q.setViewportSize({ width: 390, height: 844 }); await q.selectOption('#findFee', '');
      const who = await q.$$eval('#findWho option', l => l.filter(o => o.value).reduce((a, o) => o.text.length > a.text.length ? { v: o.value, text: o.text } : a, { text: '' }));
      await q.selectOption('#findWho', who.v);
      assert.ok(await q.$eval('#findWho', e => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(e); c.font = s.font; return c.measureText(e.selectedOptions[0].text).width <= e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); }), `390px の職種「${who.text}」が切れる`);
      await q.close(); }
    assert.deepEqual(errs, []);
    console.log('products-find.e2e: 合格');
  } finally { await b.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
