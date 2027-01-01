/* 保存の失敗・控えの書き出しと読み込みを、画面を操作して確かめる。 node manager-starter/tests/save.e2e.cjs */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const pw = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const got = []; // サーバーに届いた要求(URL と参照元)
const server = http.createServer((req, res) => {
  got.push(decodeURIComponent(`${req.url} ${req.headers.referer || ''}`));
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  const f = p.endsWith('/') ? p + 'index.html' : p;
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const KEY = 'ms-90days';
let base;
const open = async (ctx, init) => {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
  if (init) await page.addInitScript(init);
  await page.goto(base + '/manager-starter/90days/');
  await page.waitForSelector('#d90.js');
  return page;
};
/* 押して印を付けるシート */
const PRESS = ['first-7days-checklist', 'manager-selfcheck', 'meeting-improvement-checklist', 'pre-promotion-checklist'];
const sheet = async (ctx, slug) => {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
  await page.goto(`${base}/manager-starter/templates/${slug}/`);
  await page.waitForSelector('.cl.press input:enabled');
  return page;
};
const marked = (page) => page.$$eval('.cl.press input', (l) => l.filter((b) => b.checked).length);
const breakSet = (page) => page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
const fixSet = (page) => page.evaluate(() => { Storage.prototype.setItem = window.__set; });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const warned = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
const check = (page, id) => page.check(`#i-${id} input[type=checkbox]`);

const tests = {
  '検索の言葉はサーバーへ送らない。同じ画面で探し直しても、戻っても、前に配った ?q= のリンクでも、同じ一覧になる': async (ctx) => {
    const page = await open(ctx, null); await page.setViewportSize({ width: 390, height: 844 });
    const list = () => page.locator('#tplList > a:visible').count();
    const at = async (word, n) => {
      await page.waitForFunction((w) => document.querySelector('#fQ')?.value === w, word);
      assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('q') || '', word); assert.equal(await list(), n);
    };
    const menu = async (word) => { await page.click('#moBurger'); await page.fill('#dSearch', word); await page.press('#dSearch', 'Enter'); };
    got.length = 0;
    await page.goto(base + '/manager-starter/index.html'); await menu('1on1'); await at('1on1', 2);
    await menu('AI'); await at('AI', 1);
    assert.equal(await page.isVisible('.mo-drawer'), false, 'メニューが、結果の上に開いたまま');
    await page.goBack(); await at('1on1', 2);
    await page.fill('#fQ', 'AI'); await at('AI', 1); await page.reload(); await at('AI', 1);
    await page.fill('#fQ', '１on１'); await at('１on１', 2); assert.equal(await page.locator('#artResults a:visible').count(), 1); await page.fill('#fQ', 'AI'); await at('AI', 1); assert.equal(await page.isVisible('#artResults'), false, '前の言葉の記事が残った');
    const all = await page.locator('#tplList > a').count(); await page.click('#fReset'); await at('', all);
    assert.deepEqual(got.filter((u) => /1on1|AI/.test(u)), [], '言葉がサーバーに届いた');
    await page.goto(`${base}/manager-starter/templates/index.html?q=${encodeURIComponent('1on1')}`); await at('1on1', 2); assert.equal(new URL(page.url()).search, '');
    assert.deepEqual(page.errors, []);
    // 画面の JavaScript が動く前に押されても、送らない
    const off = await ctx.browser().newContext({ javaScriptEnabled: false }); const p = await off.newPage(); await p.route((u) => !u.href.startsWith(base), (r) => r.abort());
    got.length = 0; await p.goto(base + '/manager-starter/articles/index.html'); await p.fill('#hSearch', '1on1'); await p.press('#hSearch', 'Enter'); await p.waitForURL('**/templates/index.html*');
    assert.deepEqual(got.filter((u) => u.includes('1on1')), []); await off.close();
  },
  '保存に失敗したら入力の近くに出て、直ればもう一度保存できる': async (ctx) => {
    const page = await open(ctx);
    await check(page, 'expect');
    await breakSet(page);
    await check(page, 'time');
    assert.equal(await page.isVisible('#dSave'), true);
    assert.match(await page.textContent('#dSave'), /保存できていません/);
    assert.equal(await warned(page), true);
    assert.equal(await page.isChecked('#i-time input[type=checkbox]'), true);
    await fixSet(page);
    await page.click('#dRetry');
    assert.deepEqual(Object.keys((await stored(page)).done).sort(), ['expect', 'time']);
    assert.equal(await page.isVisible('#dSave'), false);
    assert.equal(await warned(page), false);
  },
  '一度失敗しても、空きができれば次の操作から保存される': async (ctx) => {
    const page = await open(ctx);
    await breakSet(page);
    await check(page, 'expect');
    await fixSet(page);
    await check(page, 'time');
    assert.deepEqual(Object.keys((await stored(page)).done).sort(), ['expect', 'time']);
  },
  '消せなかったのに「記録を消しました」と出さない': async (ctx) => {
    const page = await open(ctx);
    await check(page, 'expect');
    await page.evaluate(() => { Storage.prototype.removeItem = () => { throw new DOMException('no', 'SecurityError'); }; });
    await page.click('#dClear');
    assert.doesNotMatch(await page.textContent('#dNotice'), /記録を消しました/);
    assert.match(await page.textContent('#dNotice'), /消せませんでした/);
  },
  'localStorage に触れない端末でも、記入してコピーできる形で残る': async (ctx) => {
    const page = await open(ctx, () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
    await check(page, 'expect');
    assert.equal(await page.isVisible('#dSave'), true);
    assert.match(await page.textContent('#dSummary'), /期待されていること/);
    assert.deepEqual(page.errors, []);
  },
  '書き出して、消して、読み込むと戻る。壊れたファイルと別の道具の控えは何も変えない': async (ctx) => {
    const page = await open(ctx);
    // 開始日は今日から数えて決める。固定の日付だと、31 日目から 1 か月目の印が押せなくなって落ちる
    await page.fill('#dStart', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10));
    await check(page, 'expect');
    await page.fill('#dAsk', '=1+1 😀 <img src=x onerror=alert(1)>\n2行目');
    const before = await stored(page);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    await page.click('#dClear');
    assert.equal(await stored(page), null);
    const load = async (body) => { await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await page.waitForTimeout(200); };
    await load(text);
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.inputValue('#dAsk'), before.ask);
    for (const bad of ['{', 'null', '[]', '{"app":"bridge-medops","state":{}}', JSON.stringify({ ...JSON.parse(text), state: { v: 9 } }), JSON.stringify({ ...JSON.parse(text), state: { v: 1 } })]) {
      await load(bad);
      assert.deepEqual(await stored(page), before, bad.slice(0, 30));
      assert.match(await page.textContent('#dNotice'), /変えていません/);
    }
  },
  '保存できていないタブは、別のタブの変更が届いても自分の記入を失わない': async (ctx) => {
    const a = await open(ctx); const b = await open(ctx);
    await breakSet(a);
    await check(a, 'expect');
    await check(b, 'time'); await a.waitForTimeout(300);
    assert.equal(await a.isChecked('#i-expect input[type=checkbox]'), true);
    assert.equal(await a.isChecked('#i-time input[type=checkbox]'), true);
    await fixSet(a); await a.click('#dRetry');
    assert.deepEqual(Object.keys((await stored(a)).done).sort(), ['expect', 'time']);
  },
  '保存できない間に控えを読み込んでも、元に戻せる': async (ctx) => {
    const page = await open(ctx);
    await page.fill('#dAsk', '控えの内容');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    await breakSet(page);
    await page.fill('#dAsk', '未保存の入力');
    await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.locator('#dUndo').click();
    assert.equal(await page.inputValue('#dAsk'), '未保存の入力');
    await fixSet(page); await page.click('#dRetry');
    assert.equal((await stored(page)).ask, '未保存の入力');
  },
  'もう一度の保存も失敗したら、そう出る': async (ctx) => {
    const page = await open(ctx);
    await breakSet(page);
    await check(page, 'expect');
    await page.click('#dRetry');
    assert.match(await page.textContent('#dSaveText'), /もう一度試しましたが/);
  },
  '保存の失敗中に相手が続けて打っても、回復後は相手の最後の字になる': async (ctx) => {
    const a = await open(ctx); const b = await open(ctx);
    await breakSet(b);
    await check(b, 'expect');
    for (const v of ['ab', 'abc', 'abcd']) { await a.fill('#dAsk', v); await b.waitForFunction((x) => document.querySelector('#dAsk').value === x, v, { timeout: 2000 }).catch(() => {}); }
    await fixSet(b); await b.click('#dRetry');
    assert.equal((await stored(b)).ask, 'abcd');
    assert.ok((await stored(b)).done.expect);
  },
  '読み込みの後に消す・別のタブが直すと、「元に戻す」は出ない': async (ctx) => {
    const page = await open(ctx);
    await page.fill('#dAsk', '前の人の記録');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    const load = async () => { await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await page.locator('#dUndo').waitFor(); };
    await load();
    await page.click('#dClear');
    assert.equal(await page.isVisible('#dUndo'), false);
    assert.equal(await stored(page), null);
    await load();
    const other = await open(ctx);
    await check(other, 'time');
    await page.waitForFunction(() => document.querySelector('#i-time input').checked);
    assert.equal(await page.isVisible('#dUndo'), false);
    await load();
    await other.click('#dClear');
    await page.waitForFunction(() => !document.querySelector('#dAsk').value);
    assert.equal(await page.isVisible('#dUndo'), false);
  },
  '「印を付けて」とあるシートは、画面で押せて、読み直しても残り、控えから戻せて、消せる。印は紙とコピーにも入る': async (ctx) => {
    await ctx.addInitScript(() => { window.__c = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__c.push(t); } } }); });
    const { publishedTemplates } = await import(pathToFileURL(path.join(ROOT, 'manager-starter/data/templates.mjs')).href);
    const press = publishedTemplates().filter((t) => /印を付け|印が付/.test(t.content.intro || ''));
    assert.deepEqual(press.map((t) => t.slug).sort(), PRESS);
    let other = null;
    for (const t of press) {
      const page = await sheet(ctx, t.slug);
      await page.setViewportSize({ width: 390, height: 844 });
      const n = t.content.groups.reduce((s, g) => s + g.items.length, 0);
      const kept = () => page.evaluate((k) => localStorage.getItem(k), `ms-check-${t.id}`);
      const inPaper = () => page.locator('.paper :is(.pp-box.on,.pp-on)').count();
      assert.equal(await page.locator('.cl.press input:enabled').count(), n, t.slug);
      assert.ok(await page.$$eval('.cl.press label', (l) => l.every((x) => Math.round(x.getBoundingClientRect().height * 10) >= 440)), `${t.slug}: 押せる高さが44pxに足りない`);
      // 文を押しても、キーボードでも付く
      await page.locator('.cl.press .tx').first().click();
      await page.locator('.cl.press input').nth(2).focus();
      await page.keyboard.press('Space');
      assert.equal(await marked(page), 2, t.slug);
      assert.equal(await inPaper(), 2, `${t.slug}: 付けた印が、印刷する紙に入らない`);
      assert.ok((await page.textContent('#clCount')).endsWith(` 2 / ${n}`));
      const saved = await kept();
      assert.ok(saved, `${t.slug}: 端末に残っていない`);
      await page.reload();
      await page.waitForSelector('.cl.press input:enabled');
      assert.equal(await marked(page), 2, `${t.slug}: 読み直すと消えた`);
      await page.getByRole('button', { name: 'この内容をテキストでコピー' }).click();
      const text = await page.evaluate(() => window.__c[0]);
      assert.deepEqual([text.split('☑ ').length - 1, text.split('□ ').length - 1], [2, n - 2]);
      assert.doesNotMatch(text, /\d\d\/\d\d/, '印を付けた日が、コピーに混ざる');
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
      const file = fs.readFileSync(await d.path(), 'utf8');
      await page.click('#dClear');
      assert.deepEqual([await kept(), await marked(page), await inPaper()], [null, 0, 0]);
      const load = async (body) => { await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await page.waitForTimeout(200); };
      if (other) {
        await load(other);
        assert.equal(await marked(page), 0);
        assert.match(await page.textContent('#dNotice'), /控えではありません。いまの記録は変えていません/);
      }
      await load(file);
      assert.deepEqual([await kept(), await marked(page)], [saved, 2], `${t.slug}: 控えから戻らない`);
      await page.click('#dUndo');
      assert.equal(await marked(page), 0, `${t.slug}: 読み込みを戻せない`);
      other = file;
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  },
  '印を付けたシートも A4 1枚で刷れて、紙に印が見える。画面の操作は紙に出ない': async (ctx) => {
    const MM = 96 / 25.4;
    for (const slug of PRESS) {
      const page = await sheet(ctx, slug);
      const boxes = await page.$$('.cl.press input');
      for (const b of boxes) await b.check();
      await page.emulateMedia({ media: 'print' });
      await page.setViewportSize({ width: Math.floor(186 * MM), height: 900 });
      const r = await page.evaluate(() => {
        const seen = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length;
        const box = document.querySelector('.pp-box.on');
        return {
          h: document.querySelector('.paper').getBoundingClientRect().height,
          marks: seen('.paper :is(.pp-box.on,.pp-on)'),
          ink: box ? getComputedStyle(box, '::after').content : document.querySelector('.pp-on').textContent,
          ui: seen('.cl-rec,.cl.press,.d-data,.d-save,.tpl-act'),
        };
      });
      assert.ok(r.h <= (273 - 14) * MM, `${slug}: 1枚に収まらない(${Math.round(r.h / MM)}mm)`);
      assert.equal(r.marks, boxes.length, slug);
      assert.match(r.ink, /✓/, slug);
      assert.equal(r.ui, 0, `${slug}: 画面の操作が紙に出る`);
      await page.close();
    }
  },
  'セルフチェックの印は月で分かれ、先月の数と並び、紙の列になる。開いたまま月が替わっても、今月の印になる': async (ctx) => {
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(String(e)));
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await page.clock.setFixedTime(new Date(2026, 10, 25, 9));
    await page.goto(`${base}/manager-starter/templates/manager-selfcheck/`);
    await page.waitForSelector('.cl.press input:enabled');
    for (const k of ['onlyme', 'time', 'boss']) await page.click(`input[data-k="${k}"]`);
    assert.equal(await page.textContent('#clCount'), '印の数 11月 3 / 10');
    await page.clock.setFixedTime(new Date(2026, 11, 25, 9));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await page.textContent('#clMonth'), '12月');
    assert.equal(await marked(page), 0, '先月の印が、今月に残っている');
    await page.click('input[data-k="time"]');
    assert.equal(await page.textContent('#clCount'), '印の数 12月 1 / 10、11月 3 / 10');
    const col = async (s) => page.locator(s).allTextContents();
    assert.deepEqual((await col('.pp-m')).slice(0, 3), ['11月', '12月', '月']);
    assert.deepEqual((await col('.pp-sum td')).slice(1, 4), ['3', '1', '']);
    assert.deepEqual((await col('.paper tr[data-k="time"] td')).slice(1, 4), ['✓', '✓', '']);
    assert.deepEqual(page.errors, []);
  },
  '印を保存できないときは知らせ、直れば保存できる。JavaScript が使えないときは、押せない理由を出す': async (ctx) => {
    const page = await sheet(ctx, PRESS[0]);
    await breakSet(page);
    await page.locator('.cl.press input').first().click();
    assert.match(await page.textContent('#dSaveText'), /保存できていません。閉じる前に、控えを書き出すか、内容をコピー/);
    assert.equal(await warned(page), true);
    await fixSet(page);
    await page.click('#dRetry');
    assert.equal(await page.isVisible('#dSave'), false);
    assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ms-check-first-7days')).marks.all)), ['boss']);
    const off = await ctx.browser().newContext({ javaScriptEnabled: false });
    const p = await off.newPage();
    await p.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await p.goto(`${base}/manager-starter/templates/${PRESS[0]}/`);
    assert.equal(await p.locator('.cl.press input:enabled').count(), 0);
    assert.match(await p.locator('main noscript').first().innerHTML(), /印を残すには JavaScript が必要です/);
    await off.close();
  },
  '無料テンプレートは、どれも書き込む欄のある A4 1枚で刷れる': async (ctx) => {
    const { publishedTemplates } = await import(pathToFileURL(path.join(ROOT, 'manager-starter/data/templates.mjs')).href);
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await page.emulateMedia({ media: 'print' });
    const MM = 96 / 25.4;
    /* 同じ紙が、Firefox では Chromium より 4mm ほど高くなる(CI で 178→182mm)。Chromium だけの手元でも気づけるよう、余分に空ける */
    const spare = (process.env.BROWSER || 'chromium') === 'chromium' ? 10 : 0;
    for (const t of publishedTemplates()) {
      const land = !!t.content.sheet?.land;
      await page.setViewportSize({ width: Math.floor((land ? 273 : 186) * MM), height: 900 });
      await page.goto(`${base}/manager-starter/templates/${t.slug}/`);
      const r = await page.evaluate(() => {
        const p = document.querySelector('.paper');
        const seen = (el) => !!el && el.getClientRects().length > 0;
        const blanks = p && [...p.querySelectorAll('td:empty,i')].filter((e) => e.getBoundingClientRect().height > 20).length;
        return { h: p && p.getBoundingClientRect().height, wide: p && p.scrollWidth > p.clientWidth + 1, blanks, body: seen(document.querySelector('.prose .cl')), head: seen(document.querySelector('.mo-header')) };
      });
      assert.ok(r.h > 0, `${t.slug}: 紙が出ない`);
      assert.ok(r.h <= ((land ? 186 : 273) - 4 - spare) * MM, `${t.slug}: 1枚に収まらない(${Math.round(r.h / MM)}mm)`);
      assert.equal(r.wide, false, `${t.slug}: 横にはみ出す`);
      assert.ok(r.blanks >= 2, `${t.slug}: 書き込む欄が無い`);
      assert.deepEqual([r.body, r.head], [false, false], `${t.slug}: 画面の説明が紙に出る`);
    }
  },
  '上司や相手の目に触れる紙に、本人向けの助言を刷らない': async (ctx) => {
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    for (const [slug, re] of [['boss-report-format', /安心材料|立派な相談|ゼロ報告|逆に組み立てる/], ['first-oneonone-questions', /本音|答えにくそう|約束しない|離れて聞いて/]]) {
      await page.goto(`${base}/manager-starter/templates/${slug}/`);
      assert.doesNotMatch(await page.textContent('.paper'), re, slug);
    }
  },
  '文例はそのまま貼れる形、表の見出しはExcelの列に分かれる形でコピーされる': async (ctx) => {
    await ctx.addInitScript(() => { window.__c = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__c.push(t); } } }); });
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await page.goto(`${base}/manager-starter/templates/boss-report-format/`);
    await page.getByRole('button', { name: '文例をコピー' }).click();
    await page.getByRole('button', { name: 'この内容をテキストでコピー' }).first().click();
    const [sample, all] = await page.evaluate(() => window.__c);
    assert.match(sample, /^【状況】[^\n]+\n【課題】[^\n]+\n【対応】[^\n]+\n【相談】[^\n]+$/);
    assert.doesNotMatch(all, /□/);
    await page.goto(`${base}/manager-starter/templates/team-issue-sheet/`);
    await page.getByRole('button', { name: /表の見出しをコピー/ }).click();
    const cols = (await page.evaluate(() => window.__c[0])).split('\n');
    assert.deepEqual(cols[0].split('\t'), ['課題', '影響', '次の一手', '担当', '期限', '状態']);
    assert.equal(cols[1].split('\t').length, 6);
  },
};

(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT) || 0, r));
  base = `http://localhost:${server.address().port}`;
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  let bad = 0;
  for (const [name, fn] of Object.entries(tests)) {
    const ctx = await browser.newContext({ acceptDownloads: true });
    ctx.setDefaultTimeout(5000);
    try { await fn(ctx); console.log('ok  ', name); }
    catch (e) { bad++; console.log('FAIL', name, '\n     ', String(e.message).split('\n').slice(0, 4).join(' | ')); }
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})();
