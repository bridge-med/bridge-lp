/**
 * 公開している daily-app/ の回帰テスト。外への通信はすべて止め、接続先の値は出力しない。
 * 出す版は外部の AI を止めている(send-consent.js の AI_OFF)。同意の画面を確かめ続けるために、ここでだけ false に替えて配る。
 * `node tests/public-build.e2e.cjs`。
 */
const engine = require('playwright')[process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');

// 公開と同じ形(scripts/prepare-pages.mjs の出力を根に置き、/daily-app/ で開く)で確かめる。SITE=<出力フォルダ> で別の版を指定できる
const SITE = process.env.SITE || (() => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'daily-app-')), 'site');
  execFileSync(process.execPath, [path.join(REPO, 'scripts', 'prepare-pages.mjs'), 'https://bridge-med.jp', out], { stdio: 'ignore' });
  return out;
})();
const DIST = path.join(SITE, 'daily-app');
const BASE = '/daily-app/';
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(BASE, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = [rel, `${rel}.html`].map((r) => path.join(DIST, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
  if (rel === 'send-consent.js' && file) return res.end(fs.readFileSync(file, 'utf8').replace('AI_OFF = true;', 'AI_OFF = false;'));
  res.end(file ? fs.readFileSync(file) : '');
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await engine.launch();
  const limit = 8000;
  const named = (label) => new RegExp(`^${label}(（(AI は)?停止中）)?$`); // 止めている間は、ボタンに札が付く
  const failures = [];

  async function open(route = '', viewport = { width: 390, height: 844 }, days = 0, missing = null) {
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
      // 資産化分析は、分析の中身がある返事だけを受け取る(中身の無い返事で前の分析を消さない)
      const json = r.request().postDataJSON().kind === 'assetize' ? { analysis: { achievement: 'AIがまとめた実績' } } : { text: 'AIで整えた文' };
      return r.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    });
    await ctx.addInitScript(() => {
      if (!localStorage.getItem('bridge-daily:prefs')) localStorage.setItem('bridge-daily:prefs', '{"onboardingDone":true}');
    });
    if (missing) await ctx.route(missing, (r) => r.fulfill({ status: 404, body: '' }));
    ctx.setDefaultTimeout(limit);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => failures.push(`pageerror ${route}: ${e.message.slice(0, 80)}`));
    await page.goto(origin + BASE + route);
    await page.waitForTimeout(1200);
    return page;
  }
  const run = async (name, fn) => {
    try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures.push(name); console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, process.env.VERBOSE ? 30 : 1).join('\n     ')}`); }
  };
  const coins = (page) => page.evaluate(() => localStorage.getItem('bridge-daily:coins'));
  const stored = (page, name) => page.evaluate((n) => JSON.parse(localStorage.getItem(`bridge-daily:${n}`) || '[]'), name);
  const dialog = (page) => page.getByRole('dialog').filter({ hasText: '外部の AI に送りますか' }).last();

  async function saveLog(page) {
    await page.getByPlaceholder('今日の仕事を、ひとことで').fill('架空の会議で手順を説明した記録');
    await page.locator('textarea').nth(1).fill('架空の説明資料を作り、手順の抜けを整理して共有した');
    await page.getByText('保存する', { exact: true }).last().click();
    await page.waitForTimeout(2500);
    const reward = page.getByText('やったね', { exact: true });
    while (await reward.count()) {
      await reward.last().click();
      await page.waitForTimeout(700);
    }
  }

  async function memo(viewport, missing) {
    const page = await open('', viewport, 0, missing);
    await page.getByText('さっとメモ', { exact: true }).click();
    const field = page.locator('textarea').last();
    await field.fill('架空のメモ一行');
    await page.getByText(named('整える')).click();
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

  await run('ログの保存直後は、確認も出さず何も送らず、簡易分析になる。分析のボタンは聞く', async () => {
    const page = await open('log-edit');
    await saveLog(page);
    assert.equal(page.context().outside, 0);
    assert.equal(await dialog(page).count(), 0);
    await page.getByText('簡易分析', { exact: true }).waitFor({ timeout: 4000 });
    const before = await stored(page, 'log_insights');
    assert.equal(before.length, 1);
    await page.getByText(named('再分析する')).click();
    await page.waitForTimeout(500);
    const text = await dialog(page).innerText();
    assert.ok(text.includes('目的:この記録から、実績') && text.includes('【仕事ログ】') && text.includes('架空の会議'), '中身が出ていない');
    assert.equal(page.context().outside, 0);
    await dialog(page).getByRole('button', { name: '送らない' }).click();
    await page.waitForTimeout(800);
    assert.equal(page.context().outside, 0);
    assert.deepEqual(await stored(page, 'log_insights'), before, '断ったのに前の分析が書き換わった');
    await page.locator('[tabindex="0"]').filter({ hasText: named('再分析する') }).last().press('Enter');
    await page.waitForTimeout(500);
    await dialog(page).getByRole('button', { name: 'この内容を送る' }).click();
    await page.waitForTimeout(900);
    assert.equal(page.context().sent.length, 1);
    assert.equal(page.context().sent[0].kind, 'assetize');
    const ai = await stored(page, 'log_insights');
    assert.equal(ai[0].source, 'ai');
    await page.context().unroute('**/*');
    await page.context().setOffline(true);
    await page.getByText(named('再分析する')).last().click();
    await page.waitForTimeout(500);
    await dialog(page).getByRole('button', { name: 'この内容を送る' }).click();
    await page.waitForTimeout(900);
    assert.deepEqual(await stored(page, 'log_insights'), ai, '送信の失敗で、前の AI の分析が消えた');
  });

  await run('週間レビューの提案: 目的と記録を日本語で見せ、「送らない」で通信もコインも減らない', async () => {
    const page = await open('log-edit');
    await saveLog(page);
    await page.goto(`${origin}${BASE}log-edit`);
    await page.waitForTimeout(900);
    await saveLog(page);
    await page.goto(`${origin}${BASE}weekly`);
    await page.waitForTimeout(1200);
    const before = await coins(page);
    await page.getByText(/^提案を生成/).last().click();
    await page.waitForTimeout(600);
    const text = await dialog(page).innerText();
    assert.ok(text.includes('目的:1週間の記録から') && text.includes('【1週間の記録】'), '中身が出ていない');
    await dialog(page).getByRole('button', { name: '送らない' }).click();
    await page.waitForTimeout(700);
    assert.equal(page.context().outside, 0);
    assert.equal(await coins(page), before);
  });

  await run('学習カード: 「送らない」でコインが減らず、訳も保存されない', async () => {
    const page = await open('log-edit');
    await saveLog(page);
    await page.goto(`${origin}${BASE}lang`);
    await page.waitForTimeout(1000);
    const before = await coins(page);
    await page.getByText(named('ログを選んで変換する')).click();
    await page.waitForTimeout(500);
    await page.getByText('架空の会議で手順を説明した記録').last().click();
    await page.waitForTimeout(600);
    const text = await dialog(page).innerText();
    assert.ok(text.includes('【訳す言語】\n英語'), '言語が日本語で出ていない');
    await dialog(page).getByRole('button', { name: '送らない' }).click();
    await page.waitForTimeout(800);
    assert.equal(page.context().outside, 0);
    assert.equal(await coins(page), before);
    assert.equal((await stored(page, 'lang_cards')).length, 0);
  });

  await run('確認中に戻ると閉じ、コインは戻り、次も聞かれる。再読み込みでも減らない', async () => {
    const page = await open('settings');
    await page.goto(origin + BASE);
    await page.waitForTimeout(900);
    const start = async () => {
      await page.getByText('さっとメモ', { exact: true }).click();
      await page.locator('textarea').last().fill('架空のメモ一行');
      await page.getByText(named('整える')).click();
      await page.waitForTimeout(600);
    };
    await start();
    await page.goBack();
    await page.waitForTimeout(900);
    assert.equal(await page.locator('dialog').count(), 0, '前の画面の確認が残った');
    assert.equal(await coins(page), '3');
    await page.goto(origin + BASE);
    await page.waitForTimeout(900);
    await start();
    assert.equal(await dialog(page).count(), 1, '次の確認が出ない');
    await page.reload();
    await page.waitForTimeout(1200);
    assert.equal(await coins(page), '3');
    assert.equal(page.context().outside, 0);
  });

  await run('注意はスクロールしなくても見える(320x568、844x390)', async () => {
    for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
      const { box } = await memo(viewport);
      const w = await box.locator('.warn').boundingBox();
      assert.ok(w && w.y >= 0 && w.y + w.height <= viewport.height);
      assert.equal(await box.locator('.body .warn').count(), 0);
    }
  });

  await run('確認の仕組みが読めないときは、何も送らず、入力とコインが残る', async () => {
    const { page, field } = await memo(undefined, /send-consent\.js/);
    await page.waitForTimeout(600);
    assert.equal(page.context().outside, 0);
    assert.equal(await field.inputValue(), '架空のメモ一行');
    assert.equal(await coins(page), '3');
  });

  await run('オフラインで送ると失敗し、入力とコインが残る', async () => {
    const { page, field, box } = await memo();
    await page.context().unroute('**/*');
    await page.context().setOffline(true);
    await box.getByRole('button', { name: 'この内容を送る' }).click();
    await page.waitForTimeout(900);
    assert.ok(await page.getByText('AI の結果を受け取れませんでした').isVisible(), '失敗が画面に出ていない');
    assert.equal(await field.inputValue(), '架空のメモ一行');
    assert.equal(await coins(page), '3');
  });

  await browser.close();
  server.close();
  if (!process.env.SITE) fs.rmSync(path.dirname(SITE), { recursive: true, force: true });
  if (failures.length) { console.log(`\n失敗 ${failures.length}\n${failures.map((f) => `  - ${f}`).join('\n')}`); process.exit(1); }
})();
