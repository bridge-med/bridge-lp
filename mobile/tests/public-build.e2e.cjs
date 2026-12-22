/**
 * 公開している daily-app/ の回帰テスト。外への通信はすべて止め、接続先の値は出力しない。
 * `node tests/public-build.e2e.cjs`。DAILY_APP=<フォルダ> で別の版を指定できる。
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const DIST = process.env.DAILY_APP || path.join(__dirname, '..', '..', 'daily-app');
const BASE = '/bridge-lp/daily-app/';
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(BASE, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = [rel, `${rel}.html`].map((r) => path.join(DIST, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
  res.end(file ? fs.readFileSync(file) : '');
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const failures = [];

  async function open(route = '', viewport = { width: 390, height: 844 }, days = 0) {
    const ctx = await browser.newContext({ viewport });
    if (days) await ctx.clock.setFixedTime(new Date(Date.now() + days * 86400000));
    ctx.sent = [];
    ctx.outside = 0;
    await ctx.route('**/*', (r) => {
      const url = r.request().url();
      if (url.startsWith(origin) || /^(data|blob):/.test(url)) return r.continue();
      ctx.outside += 1;
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (r.request().method() !== 'POST') return r.abort();
      ctx.sent.push(r.request().postDataJSON());
      return r.fulfill({ json: { text: 'AIで整えた文' }, headers: { 'access-control-allow-origin': '*' } });
    });
    await ctx.addInitScript(() => {
      if (!localStorage.getItem('bridge-daily:prefs')) localStorage.setItem('bridge-daily:prefs', '{"onboardingDone":true}');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => failures.push(`pageerror ${route}: ${e.message.slice(0, 80)}`));
    await page.goto(origin + BASE + route);
    await page.waitForTimeout(1200);
    return page;
  }
  const run = async (name, fn) => {
    try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures.push(name); console.log(`FAIL ${name}\n     ${String(e.message).split('\n')[0]}`); }
  };
  async function memo(viewport) {
    const page = await open('', viewport);
    await page.getByText('さっとメモ', { exact: true }).click();
    const field = page.locator('textarea').last();
    await field.fill('架空のメモ一行');
    await page.getByText('整える', { exact: true }).click();
    await page.waitForTimeout(600);
    return { page, field, box: page.getByRole('dialog').filter({ hasText: '外部の AI に送りますか' }).last() };
  }

  await run('日付が変わってから開いても例外がなく、開くだけでは通信しない', async () => {
    for (const route of ['', 'settings', 'tasks', 'reflection', 'career', 'lang', 'log-edit', 'hub']) {
      const page = await open(route, undefined, 40);
      assert.equal(page.context().outside, 0, route);
      await page.context().close();
    }
  });

  await run('整える: 中身と送り先を見せ、選ぶ前と「送らない」では通信が0件', async () => {
    const { page, field, box } = await memo();
    assert.equal(page.context().outside, 0, '確認の前に通信した');
    assert.ok((await box.innerText()).includes('架空のメモ一行'));
    await box.getByRole('button', { name: '送らない' }).click();
    await page.waitForTimeout(600);
    assert.equal(page.context().outside, 0);
    assert.equal(await field.inputValue(), '架空のメモ一行');
    assert.equal(await page.evaluate(() => localStorage.getItem('bridge-daily:coins')), '3');
  });

  await run('Escape は送らない。低い画面でもボタンが画面内にある', async () => {
    for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
      const { page, box } = await memo(viewport);
      for (const name of ['送らない', 'この内容を送る']) {
        const b = await box.getByRole('button', { name }).boundingBox();
        assert.ok(b && b.y >= 0 && b.y + b.height <= viewport.height, `${viewport.width} ${name}`);
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      assert.equal(page.context().outside, 0);
    }
  });

  await run('「この内容を送る」を選ぶと、見せた内容が1回だけ送られる', async () => {
    const { page, field, box } = await memo();
    await box.getByRole('button', { name: 'この内容を送る' }).dblclick();
    await page.waitForTimeout(900);
    assert.deepEqual(page.context().sent, [{ kind: 'memo', input: { input: '架空のメモ一行' } }]);
    assert.equal(await field.inputValue(), 'AIで整えた文');
  });

  await browser.close();
  server.close();
  if (failures.length) { console.log(`\n失敗 ${failures.length}`); process.exit(1); }
})();
