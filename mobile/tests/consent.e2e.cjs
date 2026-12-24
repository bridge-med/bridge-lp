/**
 * 外部 AI への送信の確認と、保存の失敗・壊れたデータの回帰テスト。
 * `node tests/consent.e2e.cjs`(mobile/ で)。架空の接続先で Web 版を書き出し、通信はすべて止める。
 * DIST=<書き出し済みのフォルダ> を指定すると、書き出しを省く。
 */
const engine = require('playwright')[process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const APP = path.join(__dirname, '..');
const BASE = '/bridge-lp/daily-app/';
const AI = 'https://ai.test.invalid/ai';
let dist = process.env.DIST;
if (!dist && !fs.existsSync(path.join(APP, 'node_modules', 'expo'))) {
  console.log('見送り: mobile/ の依存が入っていない(mobile/ で npm ci をしてから走らせる)');
  process.exit(3);
}
if (!dist) {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'careerlog-web-'));
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', dist, '--clear'], {
    cwd: APP,
    stdio: 'ignore',
    env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_AI_BACKEND_URL: AI, EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_ANON_KEY: '', EXPO_PUBLIC_APP_TOKEN: '' },
  });
}

const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(BASE, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = [rel, `${rel}.html`].map((r) => path.join(dist, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
  res.end(file ? fs.readFileSync(file) : '');
});

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const LOG = { id: 'l1', date: today, title: '架空の記録', did: '予約の流れを見直した', problem: '', devised: '', decision: '', people: '', result: '', learning: '', nextAction: '', memo: '', tags: [], createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z` };
const SEED = { 'bridge-daily:prefs': JSON.stringify({ onboardingDone: true, profession: '理学療法士', purpose: '送らない目的' }), 'bridge-daily:work_logs': JSON.stringify([LOG]), 'bridge-daily:coins': '10' };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await engine.launch();
  const failures = [];

  async function open(route = '', seed = SEED, context) {
    const ctx = context || (await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }));
    if (!context) {
      ctx.sent = [];
      ctx.outside = [];
      await ctx.route('**/*', (r) => {
        const url = r.request().url();
        if (url.startsWith(origin)) return r.continue();
        if (url === AI) {
          const body = r.request().postDataJSON();
          ctx.sent.push(body);
          const reply = { memo: { text: 'AIで整えた文' }, tasks: { tasks: [] }, reflection: { content: { did: 'AIのふり返り' } }, career: { text: 'AIの下書き' }, workstyle: { text: 'AIの分析' }, translate: { translation: 'AI', vocab: [] } }[body.kind];
          return setTimeout(() => r.fulfill({ json: reply, headers: { 'access-control-allow-origin': '*' } }), 300);
        }
        if (/^(data|blob):/.test(url)) return r.continue();
        ctx.outside.push(url);
        return r.abort();
      });
      await ctx.addInitScript((s) => {
        if (!localStorage.getItem('bridge-daily:prefs')) for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      }, seed);
    }
    const page = await ctx.newPage();
    page.alerts = [];
    page.on('dialog', (d) => { page.alerts.push(d.message()); d.accept(); });
    page.on('pageerror', (e) => failures.push(`pageerror ${route}: ${e.message.slice(0, 120)}`));
    await page.goto(origin + BASE + route);
    await page.waitForTimeout(900);
    return page;
  }
  const item = (page, k) => page.evaluate((key) => localStorage.getItem(key), `bridge-daily:${k}`);
  const tap = (page, label) => page.getByText(label, { exact: true }).last().click();
  const consent = (page) => page.getByText('外部の AI に送りますか');
  const run = async (name, fn) => {
    try { await fn(); console.log(`ok   ${name}`); } catch (e) { failures.push(name); console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 3).join(' ')}`); }
  };
  async function memo(text, seed) {
    const page = await open('', seed);
    await tap(page, 'さっとメモ');
    const field = page.locator('textarea').last();
    await field.fill(text);
    return { page, field };
  }

  await run('どの画面も、書き出しのときの描画に失敗していない', async () => {
    // React は、書き出しで描けなかった所にこの印を残して先へ進む。書き出しは成功と出て、開いた端末で例外になる
    const pages = fs.readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'));
    assert.ok(pages.length > 20, `ページが ${pages.length} 枚しかない`);
    assert.deepEqual(pages.filter((f) => fs.readFileSync(path.join(dist, f), 'utf8').includes('<!--$!-->')), []);
  });

  await run('開くだけでは外へ通信せず、画面の読み込みで例外も出ない', async () => {
    for (const route of ['', 'settings', 'tasks', 'reflection', 'timeline', 'hub', 'career', 'workstyle', 'lang', 'log-edit', 'coins', 'words']) {
      const page = await open(route);
      const ctx = page.context();
      assert.deepEqual([ctx.sent.length, ctx.outside], [0, []], route);
      await ctx.close();
    }
  });

  await run('書き出した日と違う日に開いても、例外が出ない', async () => {
    const ctx = await browser.newContext();
    await ctx.clock.setFixedTime(new Date(Date.now() + 40 * 86400000));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 80)));
    await page.goto(origin + BASE);
    await page.waitForTimeout(1200);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await run('整える: 中身と送り先を見せ、選ぶ前と「送らない」では通信が0件でコインも減らない', async () => {
    const { page, field } = await memo('架空のメモ一行');
    await tap(page, '整える');
    await consent(page).waitFor({ timeout: 3000 });
    const t = await page.locator('body').innerText();
    assert.ok(t.includes('架空のメモ一行') && t.includes('Gemini') && t.includes('患者さん'));
    assert.equal(page.context().sent.length, 0);
    await tap(page, '送らずに端末の中で作る');
    await page.waitForTimeout(500);
    assert.equal(page.context().sent.length, 0);
    assert.equal(await field.inputValue(), '- 架空のメモ一行');
    assert.equal(await item(page, 'coins'), '10');
  });

  await run('整える: 「やめる」では何も変えない', async () => {
    const { page, field } = await memo('そのまま');
    await tap(page, '整える');
    await tap(page, 'やめる');
    await page.waitForTimeout(400);
    assert.equal(page.context().sent.length, 0);
    assert.equal(await field.inputValue(), 'そのまま');
  });

  await run('整える: 「送る」を連打しても1回だけ、見せた内容を送る', async () => {
    const { page, field } = await memo('送るメモ');
    await tap(page, '整える');
    await page.getByText('この内容を送る(1コイン)').dblclick({ delay: 10 });
    await page.waitForTimeout(900);
    assert.deepEqual(page.context().sent, [{ kind: 'memo', input: { input: '送るメモ' } }]);
    assert.equal(await field.inputValue(), 'AIで整えた文');
    assert.equal(await item(page, 'coins'), '9');
  });

  await run('以前の設定を引き継いでも毎回聞き、設定で止めると聞かずに送らない', async () => {
    const off = { ...SEED, 'bridge-daily:prefs': JSON.stringify({ onboardingDone: true, aiOff: true }) };
    const { page, field } = await memo('止めたメモ', off);
    await tap(page, '整える');
    await page.waitForTimeout(600);
    assert.equal(await consent(page).count(), 0);
    assert.equal(page.context().sent.length, 0);
    assert.equal(await field.inputValue(), '- 止めたメモ');
    const s = await open('settings');
    await s.getByRole('switch', { name: '外部の AI に送ることを許可する' }).click();
    await s.waitForTimeout(300);
    assert.equal(JSON.parse(await item(s, 'prefs')).aiOff, true);
  });

  await run('確認中に戻っても、次の操作でまた聞かれる', async () => {
    const page = await open('hub');
    const start = async () => {
      await page.getByText('書いた仕事ログを、英語・韓国語のカードにする →', { exact: true }).click();
      await page.waitForTimeout(700);
      await tap(page, 'ログを選んで変換する');
      await page.waitForTimeout(400);
      await tap(page, '架空の記録');
      await consent(page).waitFor({ timeout: 3000 });
    };
    await start();
    await page.goBack();
    await page.waitForTimeout(700);
    assert.equal(await consent(page).count(), 0);
    await start();
    assert.equal(page.context().sent.length, 0);
  });

  const others = [
    ['ふり返り', 'reflection', 'reflection', async (p) => tap(p, '今週')],
    ['キャリア変換', 'career', 'career', async (p) => { await tap(p, '架空の記録'); await tap(p, '生成する'); }],
    ['働き方タイプ', 'workstyle', 'workstyle', async (p) => tap(p, '分析する')],
    ['学習カード', 'lang', 'translate', async (p) => { await tap(p, 'ログを選んで変換する'); await tap(p, '架空の記録'); }],
    ['まとめて追加', 'tasks', 'tasks', async (p) => { await p.getByText('ログからタスク化').click(); await p.locator('textarea').last().fill('架空の予定を整理する'); await tap(p, '整理する'); }],
  ];
  for (const [name, route, kind, start] of others) {
    await run(`${name}: 選ぶまで送らず、「送る」で1回だけ送る`, async () => {
      const page = await open(route);
      await start(page);
      await consent(page).waitFor({ timeout: 3000 });
      assert.equal(page.context().sent.length, 0);
      await page.getByText(/この内容を送る/).click();
      await page.waitForTimeout(900);
      assert.deepEqual(page.context().sent.map((x) => x.kind), [kind]);
      assert.ok(!JSON.stringify(page.context().sent[0]).includes('送らない目的'), '使わない項目まで送っている');
    });
  }

  await run('メモの保存に失敗したら閉じずに知らせ、直れば保存できる', async () => {
    const { page, field } = await memo('消えては困るメモ');
    await page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('q', 'QuotaExceededError'); }; });
    await tap(page, '保存');
    await page.waitForTimeout(600);
    assert.ok(page.alerts.some((a) => a.includes('保存できませんでした')), '知らせがない');
    assert.equal(await field.count() && (await field.inputValue()), '消えては困るメモ');
    await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
    await tap(page, '保存');
    await page.waitForTimeout(600);
    assert.equal(JSON.parse(await item(page, 'quick_memos')).filter((m) => m.content === '消えては困るメモ').length, 1);
  });

  await run('ストレージに触れない環境でも画面が開く', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
    const page = await ctx.newPage();
    const alerts = [];
    const errors = [];
    page.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 80)));
    await page.goto(origin + BASE);
    await page.waitForTimeout(1200);
    assert.ok((await page.locator('body').innerText()).length > 20, '画面が出ない');
    console.log(`     (ストレージ不可で出た例外: ${errors.length}件)`);
    await ctx.close();
  });

  await run('壊れた保存データは、上書きの前に別の名前で残す', async () => {
    const { page } = await memo('新しいメモ', { ...SEED, 'bridge-daily:quick_memos': '{こわれた' });
    await tap(page, '保存');
    await page.waitForTimeout(600);
    assert.equal(await item(page, 'quick_memos:broken'), '{こわれた');
  });

  await run('別のタブで足したメモを消さない', async () => {
    const { page: a } = await memo('タブAのメモ');
    const b = await open('', SEED, a.context());
    await tap(b, 'さっとメモ');
    await b.locator('textarea').last().fill('タブBのメモ');
    await tap(b, '保存');
    await b.waitForTimeout(500);
    await tap(a, '保存');
    await a.waitForTimeout(600);
    assert.deepEqual(JSON.parse(await item(a, 'quick_memos')).map((m) => m.content).sort(), ['タブAのメモ', 'タブBのメモ']);
  });

  await run('中身の欠けたバックアップは取り込まず、記録を残す', async () => {
    const page = await open('settings');
    await tap(page, 'バックアップを取り込む');
    await page.locator('textarea').last().fill('{"app":"bridge-worklog"}');
    await tap(page, '取り込む');
    await page.waitForTimeout(600);
    assert.equal(JSON.parse(await item(page, 'work_logs')).length, 1);
    assert.ok(page.alerts.some((a) => a.includes('取り込み失敗')));
  });

  await run('Web でも書き出しができ、全データの削除が確認のうえで動く', async () => {
    const page = await open('settings');
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }), page.getByText('バックアップを書き出す（JSON）').click()]);
    assert.equal(JSON.parse(fs.readFileSync(await file.path(), 'utf8')).workLogs.length, 1);
    await tap(page, '全データを削除');
    await page.waitForTimeout(600);
    assert.equal(await item(page, 'work_logs'), null);
  });

  await browser.close();
  server.close();
  if (failures.length) { console.log(`\n失敗 ${failures.length}\n${failures.map((f) => `  - ${f}`).join('\n')}`); process.exit(1); }
})();
