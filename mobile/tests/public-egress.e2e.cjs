/**
 * 公開している daily-app/ で、書いた文が黙って外へ出ないこと、失敗しても文とコインが残ること、消すと言ったものが消えること。
 * public-build.e2e.cjs とは別の作りで、送った本文と画面に見せた文を突き合わせる。外への通信は全部ここで止める。
 * 出す版は外部の AI を止めている(send-consent.js の AI_OFF)。止めている間は何をしても通信が 0 件であることを、そのままの版で見る。
 * 同意の画面は、再開するときのために残してある。ai: true の検査だけ、配るときに AI_OFF を false へ替えて動かし続ける。
 * SITE=<prepare-pages の出力> で別の版にも当てられる(公開中の版に当てると、保存しただけの送信で落ちる)。
 * `node mobile/tests/public-egress.e2e.cjs [名前の一部]`。BROWSER で firefox / webkit。
 */
const NAME = process.env.BROWSER || 'chromium';
const engine = require('playwright')[NAME];
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const SITE = process.env.SITE || (() => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'daily-app-')), 'site');
  execFileSync(process.execPath, [path.join(REPO, 'scripts', 'prepare-pages.mjs'), 'https://bridge-med.jp', out], { stdio: 'ignore' });
  return out;
})();
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const OLD_JS = '/daily-app/_expo/static/js/web/entry-97f148486a945cd57083872e61e32de8.js';
/* 前に公開した版のページと同じ形(関門の読み込みが無く、前の本体の名前を呼ぶ) */
const oldPage = (html) => html.replace(/<script[^>]*src="[^"]*send-consent[^"]*"[^>]*><\/script>/, '<script type="module">globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>').replace(/(<script[^>]*src=")[^"]*entry-[^"]*(")/, `$1${OLD_JS}$2`);
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = [rel, `${rel}.html`].map((r) => path.join(SITE, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(file || '')] || 'application/octet-stream' });
  if (!file) return res.end('');
  if (rel.endsWith('/send-consent.js') && /\bai=on\b/.test(req.headers.cookie || '')) return res.end(fs.readFileSync(file, 'utf8').replace('AI_OFF = true;', 'AI_OFF = false;'));
  res.end(url.searchParams.has('old-page') ? oldPage(fs.readFileSync(file, 'utf8')) : fs.readFileSync(file));
});

const today = new Date().toLocaleDateString('sv-SE');
const NASTY = '架空の文👩‍⚕️と改行\n2行目「かぎ」"引用"\\逆斜線</pre><b>タグ</b>&amp;\t末尾 ';
const log = (id, x) => ({ id, date: today, title: `架空A ${NASTY}`, did: `やった ${NASTY}`, problem: '困った', devised: '工夫', decision: '判断', people: '架空の人', result: '結果', learning: '学び', nextAction: '次', memo: 'メモ', tags: ['成果'], createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z`, ...x });
const insight = (x) => ({ id: 'i1', logId: 'l2', achievement: '前の分析', strength: 'normal', strengthNote: '', skills: [], star: { s: '', t: '', a: '', r: '', resultMissing: true }, areas: [], risk: { level: 'low', notes: [] }, source: 'ai', createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z`, ...x });
const SEED = { work_logs: JSON.stringify([log('l1'), log('l2', { title: '架空B二件目' })]), log_insights: JSON.stringify([insight()]) };
const GOOD = { memo: { text: 'AI整形' }, tasks: { tasks: [{ title: 'AI作業' }] }, reflection: { content: { did: 'AIふり返り' } }, career: { text: 'AI下書き' }, workstyle: { text: 'AI型' }, translate: { translation: 'AI訳', vocab: [] }, assetize: { analysis: { achievement: 'AI実績' } }, weekly: { suggestions: ['AI提案'] } };
const START = {
  memo: async (p) => { await p.go(''); await p.getByText('さっとメモ', { exact: true }).click(); await p.locator('textarea').last().fill(NASTY); await p.getByText(/^整える(（停止中）)?$/).last().click(); },
  tasks: async (p) => { await p.go('tasks'); await p.getByText('ログからタスク化').click(); await p.locator('textarea').last().fill(NASTY); await p.getByText(/^整理する/).last().click(); },
  reflection: async (p) => { await p.go('reflection'); await p.getByText(/^今週（/).last().click(); },
  career: async (p) => { await p.go('career'); await p.getByText(/^架空A/).last().click(); await p.getByText(/^生成する/).last().click(); },
  workstyle: async (p) => { await p.go('workstyle'); await p.getByText(/^分析(する|し直す)（/).last().click(); },
  translate: async (p) => { await p.go('lang'); await p.getByText(/^ログを選んで変換する/).click(); await p.waitForTimeout(400); await p.getByText(/^架空A/).last().click(); },
  weekly: async (p) => { await p.go('weekly'); await p.getByText(/^提案を生成/).last().click(); },
  assetize: async (p) => { await p.go('timeline'); await p.getByText('架空B二件目').first().click(); await p.getByText(/^再分析する/).last().click(); },
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await engine.launch(NAME === 'chromium' ? { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--no-pings'] } : {});
  const jobs = [];
  const test = (name, opt, fn) => { if (!only || only.test(name)) jobs.push([name, opt, fn]); };

  async function open({ seed = SEED, reply = 'good', clock = false, block, ai = false, coins = 30 } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
    ctx.setDefaultTimeout(15000);
    const out = [];
    await ctx.route((u) => u.origin !== origin && /^https?:$/.test(u.protocol), async (r) => {
      const q = r.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      out.push({ method: q.method(), url: q.url(), body: q.postData() });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (q.method() !== 'POST' || reply === 'cut') return r.abort();
      if (reply === 'hang') return undefined;
      const kind = JSON.parse(q.postData()).kind;
      if (reply === 'good') return r.fulfill({ json: GOOD[kind], headers: cors });
      return r.fulfill({ ...reply, headers: cors });
    });
    if (ai) await ctx.addCookies([{ name: 'ai', value: 'on', url: origin }]);
    if (block) await ctx.route(block, (r) => r.fulfill({ status: 404, body: '' }));
    if (clock) await ctx.clock.install();
    await ctx.addInitScript(([s, n]) => {
      if (localStorage.getItem('test:seeded')) return;
      localStorage.setItem('test:seeded', '1');
      localStorage.setItem('bridge-daily:prefs', JSON.stringify({ onboardingDone: true, profession: '架空の職種', role: '架空の立場', purpose: '架空の目的', workStyleResult: '前の分析と、記録の抜き書き' }));
      localStorage.setItem('bridge-daily:coins', String(n));
      for (const [k, v] of Object.entries(s)) localStorage.setItem(`bridge-daily:${k}`, v);
    }, [seed, coins]);
    const p = await ctx.newPage();
    p.out = out;
    /* 画面の文字は先に出て、操作の受け口は後から付く。付くまで待ってから押す */
    p.go = async (r) => {
      await p.goto(`${origin}/daily-app/${r}`);
      await p.waitForFunction(() => [...document.querySelectorAll('[tabindex="0"]')].some((e) => Object.keys(e).some((k) => k.startsWith('__reactFiber$'))), null, { timeout: 60000 });
      await p.waitForTimeout(400);
    };
    p.ls = (k) => p.evaluate((x) => localStorage.getItem(`bridge-daily:${x}`), k);
    p.box = p.locator('dialog.sc');
    p.posts = () => out.filter((x) => x.method === 'POST');
    p.press = (name) => p.box.getByRole('button', { name }).click();
    return p;
  }
  /* 送ったあと、画面が落ち着く(成功か、失敗の知らせ)まで待つ */
  const settle = (p) => p.waitForTimeout(700);

  for (const ai of [false, true]) test(`保存・編集・画面の移動では、何も外へ出ない(${ai ? 'AI を再開したとき' : '出す版のまま'})`, { seed: {}, ai }, async (p) => {
    await p.go('log-edit');
    await p.getByPlaceholder('今日の仕事を、ひとことで').fill('目印0001 架空の会議で、手順を説明した記録');
    for (let i = 0, n = await p.locator('textarea').count(); i < n; i++) await p.locator('textarea').nth(i).fill(`目印000${i} 架空の内容`).catch(() => {});
    await p.getByText('保存する', { exact: true }).last().click();
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bridge-daily:log_insights') || '[]').length === 1);
    assert.equal(JSON.parse(await p.ls('log_insights'))[0].source, 'local', '端末の中だけの分析になっていない');
    assert.equal(await p.box.count(), 0, '保存しただけで確認が出た');
    const { id } = JSON.parse(await p.ls('work_logs'))[0];
    await p.go(`log-edit?id=${id}`);
    await p.getByPlaceholder('今日の仕事を、ひとことで').fill('目印0009 直した題名の、架空の会議の記録');
    await p.getByText('保存する', { exact: true }).last().click();
    await p.waitForTimeout(1200);
    for (const r of ['', 'tasks', 'timeline', 'settings', 'lang', 'weekly', 'portfolio', 'words']) await p.go(r);
    await p.goBack(); await p.reload(); await p.waitForTimeout(500);
    assert.deepEqual(p.out, []);
  });

  const OFF = 'いまは AI の機能を止めています';
  /* 札の付いた文字ごとの、塗りの色と、文字とのコントラスト(薄さも掛ける) */
  const paused = (p) => p.evaluate(() => {
    const rgb = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return { c: [r, g, b], a }; };
    const lum = (c) => c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
    return [...document.querySelectorAll('div[dir="auto"]')].filter((e) => /（停止中）$/.test(e.textContent) && e.getBoundingClientRect().width > 0).map((e) => {
      let fill = e, seen = 1;
      for (let x = e; x; x = x.parentElement) seen *= Number(getComputedStyle(x).opacity);
      while (rgb(getComputedStyle(fill).backgroundColor).a === 0) fill = fill.parentElement;
      const [a, b] = [rgb(getComputedStyle(e).color).c, rgb(getComputedStyle(fill).backgroundColor).c].map(lum).sort((x, y) => y - x);
      return { label: e.textContent, fill: getComputedStyle(fill).backgroundColor, contrast: seen < 1 ? 0 : (a + 0.05) / (b + 0.05) };
    });
  });
  test('AI を止めている間は、どの機能を押しても外への通信が 0 件。止めていることが、押す前に分かる', {}, async (p) => {
    for (const kind of Object.keys(START)) {
      await START[kind](p);
      await p.getByText(OFF).filter({ visible: true }).first().waitFor();
      const text = await p.evaluate(() => document.body.innerText);
      assert.ok(text.includes('停止中'), `${kind}: 押す前に分かる札が無い`);
      assert.doesNotMatch(text, /1回\s*\d|残り\s*\d+\s*コイン|残\d+）/, `${kind}: 使えないのに、使うコインの数が出ている`);
      for (const b of await paused(p)) assert.ok(b.fill !== 'rgb(232, 131, 60)' && b.contrast >= 4.5, `${kind}: 止めているのに、押せるときの見た目か、読みにくい ${JSON.stringify(b)}`);
      await settle(p);
      assert.equal(await p.locator('dialog').count(), 0, `${kind}: 使えないのに確認が出た`);
      assert.equal(await p.ls('coins'), '30', `${kind}: コインが減った`);
      if (kind === 'memo' || kind === 'tasks') assert.equal(await p.locator('textarea').last().inputValue(), NASTY, `${kind}: 書いた文が消えた`);
    }
    assert.deepEqual(p.out, []);
    assert.deepEqual(JSON.parse(await p.ls('log_insights')), [insight()], '前の AI の分析が変わった');
  });

  test('AI を止めている間も、端末の中の分析はやり直せる', { seed: { ...SEED, log_insights: JSON.stringify([insight({ source: 'local', achievement: '直す前の簡単な分析' })]) } }, async (p) => {
    await START.assetize(p);
    await p.waitForFunction(() => !(localStorage.getItem('bridge-daily:log_insights') || '').includes('直す前の簡単な分析'));
    const now = JSON.parse(await p.ls('log_insights'));
    assert.equal(now.length, 1);
    assert.equal(now[0].source, 'local');
    assert.ok(now[0].achievement.includes('架空B'));
    assert.deepEqual(p.out, []);
  });

  test('AI を止めている間は、コインが足りなくても、増やすように案内しない', { coins: 0 }, async (p) => {
    for (const kind of ['memo', 'reflection', 'weekly']) {
      await START[kind](p);
      await p.getByText(`${OFF}。外へは何も送っていません`).first().waitFor();
      assert.equal(await p.locator('dialog').count(), 0);
    }
    assert.equal(await p.ls('coins'), '0');
    assert.deepEqual(p.out, []);
  });

  for (const kind of Object.keys(START)) test(`${kind}: 見せた文と送る文が同じで、選んだときに1回だけ送る`, { ai: true }, async (p) => {
    await START[kind](p); await p.box.waitFor();
    assert.deepEqual(p.out, [], '選ぶ前に送った');
    assert.equal(await p.evaluate(() => document.activeElement.textContent), '送らない', '最初に選ばれているボタン');
    const shown = await p.box.locator('pre').evaluate((e) => e.textContent);
    assert.ok((await p.box.innerText()).includes('送り先:開発者のサーバー(Supabase)を通して Google の Gemini API'));
    await p.box.getByRole('button', { name: 'この内容を送る' }).dblclick(); await settle(p);
    assert.equal(p.posts().length, 1);
    const { url, body } = p.posts()[0];
    assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/ai$/);
    const sent = JSON.parse(body);
    assert.deepEqual(Object.keys(sent).sort(), ['input', 'kind']);
    /* 送った値を表示から取り除くと、見出しだけが残る(見せていない値も、送らないのに見せた値も無い) */
    let rest = shown.replace(/【[^】]+】\n/g, '');
    for (const v of Object.values(sent.input).flatMap((x) => (x && typeof x === 'object' ? Object.values(x) : [x])).map(String).filter(Boolean).sort((a, b) => b.length - a.length)) {
      const as = { en: '英語', ko: '韓国語' }[v] || v;
      assert.ok(rest.includes(as), `見せていない値を送った: ${v.slice(0, 30)}`); rest = rest.replace(as, '');
    }
    assert.equal(rest.trim(), '');
  });

  for (const kind of ['memo', 'tasks']) test(`${kind}: Escape は送らず、下の画面と書いた文も残る`, { ai: true }, async (p) => {
    await START[kind](p); await p.box.waitFor();
    await p.keyboard.press('Escape'); await settle(p);
    assert.equal(await p.box.count(), 0);
    assert.equal(await p.locator('textarea').last().inputValue(), NASTY);
    assert.equal(await p.ls('coins'), '30');
    assert.deepEqual(p.out, []);
  });

  const BAD = { '中身の無い返事': { json: {} }, 'HTML の返事': { contentType: 'text/html', body: '<html>gateway</html>' }, '500 の返事': { status: 500, json: { error: 'x' } }, '切れた通信': 'cut' };
  for (const [name, reply] of Object.entries(BAD)) test(`${name}: 知らせが出て、コインと前の分析が残る`, { reply, ai: true }, async (p) => {
    for (const kind of Object.keys(START)) {
      const before = p.posts().length;
      await START[kind](p); await p.box.waitFor(); await p.press('この内容を送る');
      await p.getByText('AI の結果を受け取れませんでした').first().waitFor();
      await settle(p);
      assert.equal(p.posts().length - before, 1, `${kind}: 送り直した`);
      assert.equal(await p.ls('coins'), '30', `${kind}: コインが戻らない`);
      assert.equal(await p.locator('dialog').count(), 0, `${kind}: 知らせが重なった`);
    }
    assert.deepEqual(JSON.parse(await p.ls('log_insights')), [insight()], '前の分析が変わった');
  });

  test('返事が来ないとき、待ち続けずに終わる', { reply: 'hang', clock: true, ai: true }, async (p) => {
    await START.memo(p); await p.box.waitFor(); await p.press('この内容を送る'); await settle(p);
    await p.context().clock.fastForward(95000);
    await p.getByText('AI の結果を受け取れませんでした').first().waitFor();
    assert.equal(await p.locator('textarea').last().inputValue(), NASTY);
    assert.equal(await p.ls('coins'), '30');
  });

  test('説明できない種類と、見せる送り先と違う宛先へは送らない', { ai: true }, async (p) => {
    await p.go('');
    const tries = await p.evaluate(async (host) => {
      const ok = `https://${host}/functions/v1/ai`;
      const run = (url, body) => window.__sendWithConsent(url, { method: 'POST', body }).then(() => '送った', () => '断った');
      const wait = (r) => Promise.race([r, new Promise((f) => setTimeout(f, 400, '確認が出た'))]);
      const memo = JSON.stringify({ kind: 'memo', input: { input: '架空の文' } });
      return [await wait(run('https://example.invalid/functions/v1/ai', memo)), await wait(run(ok.replace('https', 'http'), memo)), await wait(run(ok, JSON.stringify({ kind: 'unknown', input: { x: '架空の文' } }))), await wait(run(ok, '{こわれた')), await wait(run(ok, JSON.stringify({ kind: 'assetize', input: { logText: '架空の文' } }))), await wait(run(ok, memo))];
    }, 'example.supabase.co');
    assert.deepEqual(tries, ['断った', '断った', '断った', '断った', '断った', '確認が出た']);
    assert.deepEqual(p.out, []);
  });

  test('確認の仕組みが読めないとき、送らず、できなかったことが分かる', { block: /send-consent/ }, async (p) => {
    const said = []; p.on('dialog', (d) => { said.push(d.message()); d.accept(); });
    await START.memo(p); await settle(p);
    assert.deepEqual(p.out, []);
    assert.match(said.join(), /整理に失敗/);
    assert.equal(await p.locator('textarea').last().inputValue(), NASTY);
    assert.equal(await p.ls('coins'), '30');
  });

  test('端末に残った前の版のページから開いても、いまの版になる', { seed: {}, ai: true }, async (p) => {
    await p.go('log-edit?old-page=1');
    await p.getByPlaceholder('今日の仕事を、ひとことで').fill('目印0001 架空の会議で、手順を説明した記録');
    await p.getByText('保存する', { exact: true }).last().click();
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bridge-daily:log_insights') || '[]').length === 1);
    assert.deepEqual(p.out, []);
    assert.equal(await p.evaluate(() => typeof window.__sendWithConsent), 'function');
    const praise = p.getByText('やったね！', { exact: true });   // はじめての記録のお祝いが重なる
    await praise.last().waitFor();
    while (await praise.count()) { await praise.last().click(); await p.waitForTimeout(600); }
    await p.getByText(/^再分析する/).last().click();
    await p.box.waitFor();
  });

  test('全データを削除: 確認してから、このアプリが置いたものを全部消す', { seed: { ...SEED, 'weekly-suggestions:2026-W52': '["前の提案"]' } }, async (p) => {
    await p.go('settings');
    await p.getByText('全データを削除', { exact: true }).last().click(); await p.box.waitFor();
    await p.press('キャンセル');
    assert.ok((await p.ls('work_logs')).includes('架空A'), '確認の前に消えた');
    await p.evaluate(() => localStorage.setItem('other-product', 'ほかの道具の記録'));
    await p.getByText('全データを削除', { exact: true }).last().click(); await p.box.waitFor();
    await Promise.all([p.waitForEvent('load'), p.press('削除する')]);
    await p.waitForTimeout(1500);
    const left = await p.evaluate(() => JSON.stringify(localStorage));
    for (const s of ['架空A', '前の分析', '抜き書き', '前の提案', '架空の職種']) assert.ok(!left.includes(s), `残っている: ${s}`);
    assert.ok(left.includes('ほかの道具の記録'), 'ほかの製品の記録まで消した');
    assert.deepEqual(p.out, []);
  });

  test('バックアップを書き出し、全部消した端末へ取り込める', {}, async (p) => {
    await p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
    await p.go('settings');
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByText('バックアップを書き出す（JSON）').click()]);
    assert.match(file.suggestedFilename(), /^careerlog-backup-\d{4}-\d\d-\d\d\.json$/);
    const json = fs.readFileSync(await file.path(), 'utf8');
    await p.evaluate(() => { localStorage.setItem('bridge-daily:work_logs', '[]'); }); await p.go('settings');
    await p.getByText('バックアップを取り込む', { exact: true }).first().click();
    await p.locator('textarea').last().fill(json);
    await p.getByText('取り込む', { exact: true }).last().click();
    await p.getByText('取り込み完了').waitFor();
    assert.equal(JSON.parse(await p.ls('work_logs')).length, 2);
    assert.deepEqual(p.out, []);
  });

  test('Web 版の購入ボタンでは、コインが増えず、買えないと分かる', {}, async (p) => {
    await p.go('coins');
    await p.getByText('購入', { exact: true }).first().click();
    await p.getByText('Web 版では購入できません', { exact: true }).waitFor();
    await p.press('閉じる');
    assert.equal(await p.ls('coins'), '30');
  });

  let bad = 0; const total = jobs.length;
  await Promise.all(Array.from({ length: Number(process.env.JOBS || 4) }, async () => {
    for (let j; (j = jobs.shift());) {
      const [name, opt, fn] = j; const p = await open(opt);
      try { await fn(p); console.log(`ok   ${name}`); } catch (e) { bad += 1; if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${bad}.png`) }).catch(() => {}); console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, process.env.VERBOSE ? 30 : 3).join('\n     ')}`); }
      await p.context().close();
    }
  }));
  await browser.close(); server.close();
  if (!process.env.SITE) fs.rmSync(path.dirname(SITE), { recursive: true, force: true });
  console.log(`${total} 件のうち失敗 ${bad} 件(${NAME})`);
  process.exitCode = bad ? 1 : 0;
})();
