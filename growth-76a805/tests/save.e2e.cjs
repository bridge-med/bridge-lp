// node tests/save.e2e.cjs (Playwright の Chromium。サーバー不要)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const URL_ = 'http://app.test/growth-76a805/';
const KEY = 'bridge-growth-v1';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function serve(ctx) {
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'app.test') return route.abort();
    const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ body: fs.readFileSync(file), contentType: (TYPES[path.extname(file)] || 'text/plain') + '; charset=utf-8' });
  });
}
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const breakSave = (page) => page.evaluate(() => {
  window.__set = Storage.prototype.setItem;
  Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
});
const fixSave = (page) => page.evaluate(() => { Storage.prototype.setItem = window.__set; });
const toast = (page) => page.textContent('#toast');

// 折りたたみを開く。画面の切り替えを待ってから押し、開いたことを確かめる(混んだ WebKit で、押しても開かないことがあった)。やり直したら、回数を記録に出す
async function unfold(page, view, id) {
  await page.waitForSelector('#view-' + view + '.active');
  const isOpen = () => page.$eval(id, (d) => d.open);
  for (let i = 1; i <= 3 && !(await isOpen()); i++) {
    if (i > 1) console.log(`${NAME}: ${id} が ${i - 1} 回押しても開かず、押し直した`);
    await page.click(id + ' summary');
    await page.waitForFunction((s) => document.querySelector(s).open, id, { timeout: 3000 }).catch(() => {});
  }
  assert.ok(await isOpen(), id + ' が開かない');
}

async function writeLog(page, title) {
  await page.goto(URL_ + '#worklog');
  await unfold(page, 'worklog', '#fold-log');
  await page.fill('#l-title', title);
  await page.click('#log-submit');
}

(async () => {
  const browser = await engine.launch();
  const ctx = await browser.newContext();
  await serve(ctx);
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(URL_);
  const before = (await stored(page)).worklogs.length;

  await breakSave(page);
  await writeLog(page, '保存できない記録');
  assert.match(await toast(page), /保存できませんでした/);
  assert.equal(await page.inputValue('#l-title'), '保存できない記録');
  assert.ok(await page.isVisible('#save-note'));
  assert.equal((await stored(page)).worklogs.length, before);
  assert.ok(!(await page.textContent('#log-list')).includes('保存できない記録'));
  await fixSave(page);
  await page.click('#log-submit');
  assert.match(await toast(page), /記録しました/);
  assert.equal((await stored(page)).worklogs.length, before + 1);
  assert.ok(await page.isHidden('#save-note'));

  // タスクのチェックは保存できなければ戻る
  await page.goto(URL_ + '#projects');
  const box = page.locator('[data-task-toggle]').first();
  const was = await box.isChecked();
  await breakSave(page);
  await box.click();
  assert.equal(await box.isChecked(), was);
  await fixSave(page);

  // 金額が空の売上は記録しない
  await page.goto(URL_ + '#revenue');
  const rev = (await stored(page)).revenue.length;
  await unfold(page, 'revenue', '#fold-revenue');
  await page.fill('#r-product', '例');
  await page.click('#form-revenue [type=submit]');
  assert.equal((await stored(page)).revenue.length, rev);
  await page.fill('#r-product', '');

  // 読み込んだ台帳の URL が http(s) でなければ、押せるリンクにしない
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    Object.assign(s.content[0], { publishUrl: 'javascript:document.title="x"', monetizationLink: 'https://example.com/' });
    localStorage.setItem(k, JSON.stringify(s));
  }, KEY);
  await page.goto(URL_ + '#content');
  await page.reload();
  await page.waitForFunction(() => document.body.innerText.includes('javascript:document.title'));
  assert.equal(await page.locator('a[href^="javascript" i]').count(), 0);
  assert.equal(await page.locator('a[href="https://example.com/"]').count(), 1);

  // 2つのタブ
  const other = await ctx.newPage();
  other.on('pageerror', (e) => errors.push(e.message));
  await writeLog(other, '別のタブの記録');
  await writeLog(page, 'こちらの記録');
  const titles = (await stored(page)).worklogs.map((w) => w.title);
  assert.ok(titles.includes('別のタブの記録') && titles.includes('こちらの記録'), titles.join());
  await other.waitForFunction(() => document.querySelector('#log-list').textContent.includes('こちらの記録'));

  // スマホの幅: 「次:」の文は題の下で行の幅いっぱい(1行)、日付と金額は右のまま。押せるものは44px
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await serve(phone);
  const p = await phone.newPage();
  await p.goto(URL_);
  await p.waitForSelector('#d-projects .side.next');
  const rows = await p.evaluate(() => {
    const box = (e) => e.getBoundingClientRect();
    return {
      next: [...document.querySelectorAll('#d-projects .side.next')].map((s) => [Math.round(box(s.parentElement).width - box(s).width), Math.round(box(s).height / parseFloat(getComputedStyle(s).lineHeight))]),
      right: [...document.querySelectorAll('#d-logs .side, #d-revenue .side')].every((s) => box(s).right > box(s.parentElement).right - 8 && box(s).top < box(s.parentElement).top + 20),
    };
  });
  for (const [gap, lines] of rows.next) assert.ok(gap <= 4 && lines === 1, `「次:」の行が狭い(${gap}px 余り、${lines}行)`);
  assert.ok(rows.next.length && rows.right, '日付か金額が、右の列にない');
  for (const v of ['dashboard', 'worklog', 'projects', 'ideas', 'content', 'revenue', 'settings']) {
    await p.goto(URL_ + '#' + v);
    await p.waitForSelector(`#view-${v}.active`);
    await p.evaluate((id) => Promise.all(document.querySelector(`#view-${id}`).getAnimations().map((x) => x.finished)), v); // 出てくる動きの途中では、44px が 43.99988px と返る
    const small = await p.evaluate((id) => [...document.querySelectorAll(`#view-${id} :is(button,a,select,input:not([type=checkbox]),summary,label[for^=tk-])`)]
      .filter((e) => e.getClientRects().length && Math.round(e.getBoundingClientRect().height * 10) < 440).map((e) => (e.id || e.textContent).trim().slice(0, 20)), v);
    assert.deepEqual(small, [], `${v}: 44pxに足りない`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${v}: 横にはみ出す`);
  }

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: growth save');
})().catch((e) => { console.error(e); process.exit(1); });
