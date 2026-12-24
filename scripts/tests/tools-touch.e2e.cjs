/* 押せるものの高さが44px(docs/design-system.md §5)あることを、道具と実務のページで確かめる。文の中のリンクは除く。
   node scripts/tests/tools-touch.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる) */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

/* 開いた直後の画面と、窓(dialog)とメニューを開いたところを見る。ほかの操作の先は、それぞれの製品の試験が見る */
const PAGES = [
  'karte', 'iikae', 'tanaoroshi', 'nidodema', 'keiji', 'yawagaeshi', 'moyamoya', 'pmi-quest', 'gokigen-gacha', 'ittan-horyu', 'round-note',
  'turnaround12', 'futatsume', 'misebiraki', 'my-ai-partner/webapp', 'growth-76a805', 'morning', 'concept',
  'manager-starter', 'manager-starter/90days', 'manager-starter/check', 'manager-starter/pack', 'manager-starter/templates', 'manager-starter/templates/boss-report-format',
  'manager-starter/templates/manager-selfcheck', 'manager-starter/articles', 'manager-starter/articles/first-30days-manager', 'manager-starter/professions/nurse',
  'medops', 'medops/templates', 'medops/templates/opening-schedule', 'medops/articles', 'medops/articles/clinic-integration-first-10', 'medops/categories/recruiting', 'medops/faq',
];

/* 画面に出ていて、高さ(::before / ::after で広げた分も入れる)が44pxに足りないもの。Firefox は 44px を 43.99997px と返すことがあるので、0.1px で丸める */
const small = () => {
  const out = [];
  for (const e of document.querySelectorAll('a[href],button,summary,select,textarea,input:not([type=hidden]),[role=button]')) {
    const cs = getComputedStyle(e);
    if (!e.getClientRects().length || cs.visibility === 'hidden' || cs.pointerEvents === 'none' || e.closest('[aria-hidden="true"],[inert]')) continue;
    const box = e.getBoundingClientRect();
    if (box.width <= 2 || box.height <= 2 || box.right <= 0 || box.bottom <= 0) continue; // 読み上げ用に隠したもの・画面の外
    const label = e.matches('[type=checkbox],[type=radio],[type=file]') && (e.closest('label') || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)));
    let h = (label || e).getBoundingClientRect().height;
    for (const ps of ['::before', '::after']) {
      const q = getComputedStyle(e, ps);
      if (q.content !== 'none' && q.position === 'absolute') h = Math.max(h, parseFloat(q.height) || 0);
    }
    const p = e.parentElement;
    const inText = e.matches('a') && cs.display === 'inline' && !p.matches('nav,footer,.foot') && p.textContent.trim().length > e.textContent.trim().length + 2;
    if (Math.round(h * 10) < 440 && !inText) out.push(`${h.toFixed(1)}px ${e.tagName.toLowerCase()} 「${(e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24)}」`);
  }
  return out;
};

(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': `${TYPES[path.extname(file)] || 'application/octet-stream'}; charset=utf-8` });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await engine.launch();
  const bad = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
    for (const p of PAGES) {
      const page = await ctx.newPage();
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      assert.equal((await page.goto(`${base}/${p}/`)).status(), 200, p);
      await page.waitForTimeout(400);
      assert.ok(await page.locator('a[href],button').count(), `${p}: 押せるものが見つからない(検査が効いていない)`);
      const list = await page.evaluate(small);
      for (let i = await page.locator('dialog').count() - 1; i >= 0; i--) {
        await page.evaluate((n) => document.querySelectorAll('dialog')[n].showModal(), i);
        list.push(...(await page.evaluate(small)).map((x) => `窓の中 ${x}`));
        await page.evaluate((n) => document.querySelectorAll('dialog')[n].close(), i);
      }
      const menu = page.locator('header button[aria-expanded="false"]:visible').first();
      if (await menu.count()) {
        await menu.click();
        list.push(...(await page.evaluate(small)).map((x) => `メニューの中 ${x}`));
      }
      if (list.length) bad.push(`${p}: ${[...new Set(list)].join(' / ')}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) bad.push(`${p}: 横に ${over}px はみ出す`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  assert.deepEqual(bad, [], `${NAME}: 44pxに足りない所がある`);
  console.log(`ok: 押せる高さ ${PAGES.length} ページ (${NAME})`);
})().catch((e) => { console.error(e); process.exit(1); });
