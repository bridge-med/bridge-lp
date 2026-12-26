/**
 * 公開している daily-app/ で、書いた文が黙って外へ出ないこと、失敗しても文とコインが残ること、消すと言ったものが消えること。
 * 「記録:」で始まる検査は、2つのタブ、保存の失敗、バックアップの取り込みで、記録が黙って消えないこと。
 * 「見た目:」で始まる検査は、どの画面の字も読める濃さがあること(docs/design-system.md §5)と、書体を待たずに使えること。
 *   これだけは public-look.e2e.cjs から走らせる。1 本にまとめると、Firefox で検査機の上限(300 秒)に近づくため。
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
const only = new RegExp(process.argv[2] || '^(?!見た目:)');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const JS = '/daily-app/_expo/static/js/web/';
/* 前に公開した版のページと同じ形。どれも前の本体の名前を呼ぶ。1 は関門の読み込みが無かったころ、2 は関門が入ったあと */
const oldPage = (html, n) => (n === '1' ? html.replace(/<script[^>]*src="[^"]*send-consent[^"]*"[^>]*><\/script>/, '<script type="module">globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>') : html)
  .replace(/(<script[^>]*src=")[^"]*entry-[^"]*(")/, `$1${JS}entry-${n === '1' ? '97f148486a945cd57083872e61e32de8' : 'b7ac1fd86f607b0bbfe046aa658aa8ac'}.js$2`);
/* 2026-12-23 まで公開していた版そのもの(v1.1.0、コミット cfb5d5cf)。cookie が version=first のタブに配る */
const FIRST = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'daily-app-first-')), 'site');
const first = (rel) => {
  if (!fs.existsSync(FIRST)) {
    fs.mkdirSync(FIRST);
    execFileSync('tar', ['x', '-C', FIRST], { input: execFileSync('git', ['archive', 'cfb5d5cf', 'daily-app'], { cwd: REPO, maxBuffer: 1 << 28 }) });
  }
  return [rel, `${rel}.html`].map((r) => path.join(FIRST, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const old = /\bversion=first\b/.test(req.headers.cookie || '');
  const file = old ? first(rel) : [rel, `${rel}.html`].map((r) => path.join(SITE, r)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  res.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(file || '')] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (!file) return res.end('');
  if (old) return res.end(/\.(html|js)$/.test(file) ? fs.readFileSync(file, 'utf8').replaceAll('/bridge-lp/', '/') : fs.readFileSync(file));
  if (rel.endsWith('/send-consent.js') && /\bai=on\b/.test(req.headers.cookie || '')) return res.end(fs.readFileSync(file, 'utf8').replace('AI_OFF = true;', 'AI_OFF = false;'));
  res.end(url.searchParams.has('old-page') ? oldPage(fs.readFileSync(file, 'utf8'), url.searchParams.get('old-page')) : fs.readFileSync(file));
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
  const test = (name, opt, fn) => { if (only.test(name)) jobs.push([name, opt, fn]); };

  async function open({ seed = SEED, reply = 'good', clock = false, block, ai = false, coins = 30, mute = false } = {}) {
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
    /* 書き込みを失敗させる札(window.full が true なら全部、鍵の名前ならその鍵だけ)。mute は、別のタブの変更の知らせ(storage)が届かない環境 */
    await ctx.addInitScript((muted) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.startsWith('bridge-daily:') && (window.full === true || `bridge-daily:${window.full}` === k)) throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`, 'QuotaExceededError');
        return set.call(this, k, v);
      };
      if (muted) window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true);
    }, mute);
    const dress = (p) => {
      p.out = out;
      /* 画面の文字は先に出て、操作の受け口は後から付く。付くまで待ってから押す */
      p.go = async (r, waitUntil = 'load') => {
        await p.goto(`${origin}/daily-app/${r}`, { waitUntil });
        await p.waitForFunction(() => [...document.querySelectorAll('[tabindex="0"]')].some((e) => Object.keys(e).some((k) => k.startsWith('__reactFiber$'))), null, { timeout: 60000 });
        await p.waitForTimeout(400);
      };
      p.ls = (k) => p.evaluate((x) => localStorage.getItem(`bridge-daily:${x}`), k);
      p.list = async (k) => JSON.parse(await p.ls(k) || '[]');
      p.all = () => p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('bridge-daily:')).sort()));
      p.box = p.locator('dialog.sc');
      p.posts = () => out.filter((x) => x.method === 'POST');
      p.press = (name) => p.box.getByRole('button', { name }).click();
      p.tab = async () => dress(await ctx.newPage());
      p.version = (v) => ctx.addCookies([{ name: 'version', value: v, url: origin }]);
      return p;
    };
    return dress(await ctx.newPage());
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

  test('確認の途中で離れて、同じ画面に戻ってきても、コインが戻るのは1回だけ', { ai: true }, async (p) => {
    await START.memo(p); await p.box.waitFor();
    assert.equal(await p.ls('coins'), '29');
    const move = (type) => p.evaluate((t) => { window.dispatchEvent(new PageTransitionEvent(t, { persisted: true })); }, type);
    await move('pagehide'); await settle(p);
    assert.equal(await p.ls('coins'), '30', '離れたとき');
    await move('pageshow'); await settle(p);
    assert.equal(await p.ls('coins'), '30', '戻ったとき');
    assert.equal(await p.box.count(), 0, '確認が残った');
    await p.getByText(/^整える/).last().click(); await p.box.waitFor(); // もう一度、押せる
    assert.deepEqual(p.out, []);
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

  for (const n of [1, 2]) test(`端末に残った前の版のページから開いても、いまの版になる(${n} つめの版)`, { seed: {}, ai: true }, async (p) => {
    await p.go(`log-edit?old-page=${n}`);
    await p.getByPlaceholder('今日の仕事を、ひとことで').fill('目印0001 架空の会議で、手順を説明した記録');
    await p.getByText('保存する', { exact: true }).last().click();
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bridge-daily:log_insights') || '[]').length === 1);
    assert.deepEqual(p.out, []);
    assert.equal(await p.evaluate(() => typeof window.__sendWithConsent), 'function');
    const praise = p.getByText('やったね', { exact: true });   // はじめての記録のお祝いが重なる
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
    await p.press('入れ替える');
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

  /* ---- 記録が黙って消えないこと ---- */
  const plus = (p) => p.locator('[tabindex="0"]:not([role]):visible').last(); // 右下の「＋」
  /* 記録の種類ごとの、書く画面の開き方、書く欄、保存のボタン、保存先 */
  const WRITE = {
    仕事ログ: { key: 'work_logs', open: (p) => p.go('log-edit'), box: (p) => p.getByPlaceholder('今日の仕事を、ひとことで'), save: '保存する' },
    メモ: { key: 'quick_memos', open: async (p) => { await p.go(''); await p.getByText('さっとメモ', { exact: true }).click(); }, box: (p) => p.getByPlaceholder(/^1行でもOK/), save: '保存' },
    タスク: { key: 'tasks', open: async (p) => { await p.go('tasks'); await plus(p).click(); }, box: (p) => p.getByPlaceholder('やること', { exact: true }), save: '追加' },
    強み: { key: 'mod_strengths', open: async (p) => { await p.go('hub'); await p.getByText('あなたの強みと根拠を見つける').click(); await p.getByText('自分の強みと、その根拠').waitFor(); await plus(p).click(); }, box: (p) => p.getByPlaceholder('例: 多職種を巻き込む調整力'), save: '保存する' },
  };
  const save = (p, kind) => p.getByText(WRITE[kind].save, { exact: true }).last().click();
  const tick = (p, title) => p.getByText(title, { exact: true }).first().locator('xpath=ancestor::*[@tabindex="0"][1]/preceding-sibling::*[1]').click(); // 一覧の左の「完了」
  const holds = (p, key, text) => p.waitForFunction(([k, t]) => (localStorage.getItem(`bridge-daily:${k}`) || '').includes(t), [key, text]);

  /* 人がタブを替えて書くまでの間。人の手より短い 0.3 秒だけ待ち、書いたものが別のタブに届いたのを見てから進む。5 秒で届かなければ、人の速さでも記録が消えるので不合格。
     書き込みは、相手のタブの手が空いたときに届く(混んだ検査機では 0.3 秒を超える)。WebKit はタブごとに保存先の写しを持つので、もう少し遅れる。届く前に書くと、あとから書いたほうだけが残る(mobile/README.md「わかっている限界」) */
  const human = async (from, to) => {
    await to.waitForTimeout(300);
    const end = Date.now() + 5000; let sent, got;
    do { await to.waitForTimeout(30); [sent, got] = [await from.all(), await to.all()]; } while (JSON.stringify(sent) !== JSON.stringify(got) && Date.now() < end);
    assert.deepEqual(got, sent, '5 秒たっても、別のタブの書き込みが届かない');
  };
  for (const mute of [false, true]) {
    const how = mute ? '変更の知らせが届かない環境でも' : '読み込み直さなくても';
    test(`記録: 2つのタブで書いて、どちらも残る(${how})`, { seed: {}, mute }, async (a) => {
      const b = await a.tab();
      for (const [kind, w] of Object.entries(WRITE)) {
        await w.open(a); await w.open(b); // 両方が、書く前の中身を読み終えてから
        await w.box(a).fill('AAA 会議の架空の記録'); await save(a, kind); await holds(a, w.key, 'AAA'); await human(a, b);
        await w.box(b).fill('BBB 資料の架空の記録'); await save(b, kind); await holds(b, w.key, 'BBB');
        assert.deepEqual((await b.list(w.key)).map((x) => (x.title || x.content).slice(0, 3)).sort(), ['AAA', 'BBB'], kind);
      }
      await b.waitForTimeout(300);
      const { words } = JSON.parse(await b.ls('wordbank'));
      assert.deepEqual([words['会議'].term, words['資料'].term], ['会議', '資料'], '単語帳');
      const { logsCount } = JSON.parse(await b.ls('progress'));
      assert.equal(logsCount, 2, '相棒の成長(書いたログの数)');
      // 設定: 別々の項目を、別々のタブで変える
      await a.go('hub'); await b.go('settings');
      await a.getByText('名前をつける').first().click(); await a.locator('input').last().fill('架空の相棒'); await a.getByText('決定', { exact: true }).last().click(); await holds(a, 'prefs', '架空の相棒'); await human(a, b);
      await b.getByText('ラベルA〜Hの名前を編集').click(); await b.getByPlaceholder(/^例：A/).fill('架空の分類'); await b.getByText('保存', { exact: true }).last().click(); await holds(b, 'prefs', '架空の分類');
      const p = JSON.parse(await b.ls('prefs'));
      assert.deepEqual([p.buddyName, p.categoryNames[0], p.profession], ['架空の相棒', '架空の分類', '架空の職種']);
      assert.deepEqual(a.out, []);
    });

    /* 画面から作れない種類も、本体の中の保存の道具(番号 890・891)を両方のタブで直接呼んで、全部の種類を見る */
    test(`記録: どの種類の一覧も、2つのタブの追加・変更・削除が全部残る(${how})`, { seed: {}, mute }, async (a) => {
      const b = await a.tab(); await a.go(''); await b.go('');
      const act = (p, fn, arg) => p.evaluate(`(async (arg) => {
        const D = __r(890), M = __r(891);
        const lists = [D.workLogs, D.quickMemos, D.tasks, D.reflections, D.careerOutputs, D.langCards, D.logInsights, D.assetCandidates, ...M.MODULES.map((m) => M.moduleCollection(m.key))];
        for (const [i, c] of lists.entries()) await (${fn})(c, i, arg);
      })(${JSON.stringify(arg ?? null)})`);
      const rec = `(id) => ({ id, date: '${today}', title: id, content: id, logId: id, tags: [], areas: [], sourceLogIds: [], did: '' })`;
      await act(a, `async (c) => { for (const id of ['消す', '直す', '残す']) await c.upsert((${rec})(id)); }`);
      await human(a, b); await b.go(''); // b は 3 件を読んだ状態。ここから先、b は読み込み直さない
      await act(a, `async (c) => { await c.remove('消す'); await c.upsert({ id: '直す', note: 'A が直した' }); await c.upsert((${rec})('A が足した')); }`);
      await human(a, b);
      await act(b, `async (c) => { await c.upsert((${rec})('B が足した')); await c.upsert({ id: '残す', note: 'B が直した' }); await c.upsert({ id: '消す', status: 'done' }); }`);
      const all = await b.all();
      const names = ['work_logs', 'quick_memos', 'tasks', 'reflections', 'career_outputs', 'lang_cards', 'log_insights', 'asset_candidates', ...Object.keys(all).map((k) => k.slice(13)).filter((k) => k.startsWith('mod_'))];
      assert.equal(names.length, 19);
      for (const n of names) {
        const got = JSON.parse(all[`bridge-daily:${n}`]).map((x) => `${x.id}${x.note ? `(${x.note})` : ''}`).sort();
        // 消した記録に、名前や本文のない「完了」の印だけが来ても、作り直さない(名前の要らない種類は、書いたものとして残す)
        const want = ['A が足した', 'B が足した', '残す(B が直した)', '直す(A が直した)'].sort();
        assert.deepEqual(got.filter((x) => x !== '消す'), want, n);
        if (['work_logs', 'quick_memos', 'tasks', 'log_insights', 'asset_candidates'].includes(n)) assert.ok(!got.includes('消す'), `${n}: 消した記録が戻った`);
      }
      await human(b, a); // 2つのタブの中身が、同じになって終わる
    });

    test(`記録: 別のタブで消した記録は、戻らない(${how})`, { seed: { work_logs: JSON.stringify([log('l1', { title: '消すログ' }), log('l2', { title: '残すログ' })]), tasks: JSON.stringify([{ id: 't1', title: '消すタスク', status: 'todo', dueDate: null, memo: '', relatedLogId: null, doneAt: null, createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z` }]) }, mute }, async (a) => {
      const b = await a.tab();
      await b.go('log-edit'); await a.go('log-edit?id=l1');
      await a.getByText('削除', { exact: true }).last().click(); await a.waitForFunction(() => !localStorage.getItem('bridge-daily:work_logs').includes('消すログ')); await human(a, b);
      await b.getByPlaceholder('今日の仕事を、ひとことで').fill('あとから書いたログ'); await save(b, '仕事ログ'); await holds(b, 'work_logs', 'あとから書いたログ');
      assert.deepEqual((await b.list('work_logs')).map((x) => x.title), ['あとから書いたログ', '残すログ']);
      // 消したタスクに、別のタブの古い一覧から「完了」を付けても、名前のないタスクができない
      await b.go('tasks'); await a.go('tasks');
      await a.getByText('消すタスク').first().click(); await a.getByText('削除', { exact: true }).last().click(); await a.waitForFunction(() => localStorage.getItem('bridge-daily:tasks') === '[]'); await human(a, b);
      if (mute) await tick(b, '消すタスク'); // 知らせが届く環境では、もう一覧から消えている
      await b.waitForTimeout(500);
      assert.equal(await b.getByText('消すタスク').count(), 0);
      assert.equal(await b.ls('tasks'), '[]');
    });
  }

  test('記録: 別のタブで書いた記録が、開いたままの画面に出る', { seed: {} }, async (a) => {
    const b = await a.tab(); await b.go('timeline'); await a.go('log-edit');
    await WRITE.仕事ログ.box(a).fill('別のタブの記録'); await save(a, '仕事ログ');
    await b.getByText('別のタブの記録').first().waitFor({ timeout: 5000 });
  });

  const TELL = ['この端末の保存場所がいっぱいです', '画面に残っている文を、コピーして控えます', '設定の「バックアップを書き出す」', 'いらない記録を消して、もう一度保存します'];
  /* 保存できなければ、知らせが1つ出て、文は画面に残り、記録は変わらない。空きができれば、そのまま保存できる */
  async function kept(p, { label, box, press, key, text }) {
    const before = await p.ls(key);
    await box.fill(text);
    await p.evaluate(() => { window.full = true; });
    await press(); await p.box.waitFor({ timeout: 5000 });
    assert.equal(await p.box.count(), 1, `${label}: 知らせが重なった`);
    const said = await p.box.innerText();
    for (const t of [`${label}を保存できませんでした`, ...TELL]) assert.ok(said.includes(t), `${label}: 知らせに「${t}」がない\n${said}`);
    await p.press('閉じる'); await p.waitForTimeout(400);
    assert.equal(await box.inputValue(), text, `${label}: 書いた文が消えた`);
    assert.equal(await p.ls(key), before, `${label}: 記録が変わった`);
    await p.evaluate(() => { window.full = false; });
    await press(); await holds(p, key, text);
    await box.waitFor({ state: 'hidden', timeout: 5000 });
  }
  for (const [kind, w] of Object.entries(WRITE)) test(`記録: ${kind}を保存できないとき、知らせて、書いた文を残す`, { seed: {} }, async (p) => {
    await w.open(p);
    await kept(p, { label: kind, box: w.box(p), press: () => save(p, kind), key: w.key, text: '消えては困る架空の文' });
    assert.equal((await p.list(w.key)).length, 1, '二重に保存した');
    assert.deepEqual(p.out, []);
  });
  test('記録: メモからタスク・ログにできないとき、メモの文を残す', { seed: {} }, async (p) => {
    for (const [press, label, key] of [['タスクにする', 'タスク', 'tasks'], ['ログにする', 'メモ', 'quick_memos']]) {
      await WRITE.メモ.open(p);
      await kept(p, { label, box: WRITE.メモ.box(p), press: () => p.getByText(press, { exact: true }).last().click(), key, text: `${press}架空の文` });
    }
  });
  test('記録: 相棒の名前と分類の名前を保存できないとき、書いた名前を残す', { seed: {} }, async (p) => {
    await p.go('hub'); await p.getByText('名前をつける').first().click();
    await kept(p, { label: '設定', box: p.locator('input').last(), press: () => p.getByText('決定', { exact: true }).last().click(), key: 'prefs', text: '架空の相棒' });
    await p.go('settings'); await p.getByText('ラベルA〜Hの名前を編集').click();
    await kept(p, { label: '設定', box: p.getByPlaceholder(/^例：A/), press: () => p.getByText('保存', { exact: true }).last().click(), key: 'prefs', text: '架空の分類' });
  });
  test('記録: 完了と削除を保存できないとき、「できました」と出さない', { seed: { tasks: JSON.stringify([{ id: 't1', title: '架空のタスク', status: 'todo', dueDate: null, memo: '', relatedLogId: null, doneAt: null, createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z` }]) } }, async (p) => {
    await p.go('tasks'); const before = await p.ls('tasks');
    await p.evaluate(() => { window.full = true; });
    await tick(p, '架空のタスク');
    await p.getByText('タスクを保存できませんでした').waitFor({ timeout: 5000 });
    await p.press('閉じる');
    assert.equal(await p.getByText('完了にしました').count(), 0);
    assert.equal(await p.ls('tasks'), before);
  });
  test('記録: 編集の画面を読み込み直して保存しても、ほかの欄が消えず、二重にもならない', { seed: { work_logs: JSON.stringify([log('l1')]) } }, async (p) => {
    await p.go('log-edit?id=l1');
    assert.equal(await WRITE.仕事ログ.box(p).inputValue(), log('l1').title, '前の題名が入っていない');
    await WRITE.仕事ログ.box(p).fill('題名だけ直した'); await save(p, '仕事ログ'); await holds(p, 'work_logs', '題名だけ直した');
    await WRITE.仕事ログ.box(p).waitFor({ state: 'hidden', timeout: 5000 });
    const strip = ({ title, updatedAt, ...rest }) => rest;
    const now = await p.list('work_logs');
    assert.deepEqual(now.map(strip), [{ ...strip(log('l1')), did: log('l1').did.trim() }]);
  });
  test('記録: 分析だけ保存できないとき、ログは残り、知らせは1つで、理由が日本語で分かる', { seed: {} }, async (p) => {
    await p.go('log-edit'); await p.evaluate(() => { window.full = 'log_insights'; });
    await WRITE.仕事ログ.box(p).fill('架空の会議で、手順を説明して合意した記録です'); await save(p, '仕事ログ');
    await p.box.waitFor({ timeout: 8000 }); await p.waitForTimeout(500);
    assert.equal(await p.box.count(), 1);
    const said = await p.box.innerText();
    assert.ok(said.includes('資産化分析を保存できませんでした') && !/setItem|quota/i.test(said), said);
    assert.equal((await p.list('work_logs')).length, 1);
  });
  test('記録: 保存が止められている端末でも、入口で止まらず、保存できないことが分かる', { seed: {} }, async (p) => {
    await p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } }); });
    await p.go('');
    // 入口を1枚ずつ進む。待つ時間では決めず、その画面と進むボタンが見えてから押す
    for (const [title, next] of [['毎日のメモとタスクを、', '次へ'], ['続くと、相棒が育つ。', '次へ'], ['その記録が、', 'はじめる'], ['あなたと相棒のこと', 'はじめる']]) {
      await p.getByText(title).waitFor(); await p.getByText(next, { exact: true }).last().click();
    }
    await p.box.getByText('設定を保存できませんでした').waitFor(); await p.press('閉じる');
    await p.getByText('あなたと相棒のこと').waitFor({ state: 'detached' });
    await p.getByText('さっとメモ', { exact: true }).click(); await p.locator('textarea').last().fill('架空の文'); await save(p, 'メモ');
    await p.getByText('メモを保存できませんでした').waitFor({ timeout: 5000 });
    assert.ok((await p.box.innerText()).includes('保存が止められていることがあります'));
    await p.press('閉じる');
    assert.equal(await p.locator('textarea').last().inputValue(), '架空の文');
  });
  /* 札ではなく、ほんとうに保存場所を使い切る。知らせの案内どおりに進めて、また保存できるところまで見る */
  test('記録: 端末がほんとうにいっぱいのとき、案内どおりに書き出して整理すると、また保存できる', { seed: {} }, async (p) => {
    await p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
    await p.go('');
    await p.evaluate(([l1, l2]) => {
      localStorage.setItem('bridge-daily:work_logs', JSON.stringify([{ ...l1, did: '長'.repeat(20000) }, l2]));
      let n = 1 << 22; for (let s = ''; n >= 1; n >>= 1) { try { localStorage.setItem('other-product', s + 'x'.repeat(n)); s += 'x'.repeat(n); } catch { /* 半分にしてもう一度 */ } }
    }, [log('l1', { title: 'いらない長いログ' }), log('l2', { title: '残すログ' })]);
    await WRITE.メモ.open(p); await WRITE.メモ.box(p).fill('いっぱいのときに書いた架空のメモ'); await save(p, 'メモ');
    await p.box.waitFor({ timeout: 5000 });
    assert.ok((await p.box.innerText()).includes('この端末の保存場所がいっぱいです'));
    await p.press('閉じる'); assert.equal(await WRITE.メモ.box(p).inputValue(), 'いっぱいのときに書いた架空のメモ');
    const other = await p.tab(); // 書きかけの画面は残したまま、別のタブで整理する
    await other.go('settings');
    const [file] = await Promise.all([other.waitForEvent('download'), other.getByText('バックアップを書き出す（JSON）').click()]);
    assert.equal(JSON.parse(fs.readFileSync(await file.path(), 'utf8')).workLogs.length, 2);
    await other.go('log-edit?id=l1'); await other.getByText('削除', { exact: true }).last().click(); await other.waitForFunction(() => !localStorage.getItem('bridge-daily:work_logs').includes('いらない'));
    await save(p, 'メモ'); await holds(p, 'quick_memos', 'いっぱいのときに書いた架空のメモ');
    assert.deepEqual((await p.list('work_logs')).map((x) => x.title), ['残すログ']);
  });

  const bring = async (p, text) => { await p.go('settings'); await p.getByText('バックアップを取り込む', { exact: true }).first().click(); await p.locator('textarea').last().fill(text); await p.getByText('取り込む', { exact: true }).last().click(); await p.box.waitFor({ timeout: 5000 }); return p.box.innerText(); };
  const FILE = { app: 'bridge-worklog', version: 1, exportedAt: `${today}T00:00:00.000Z`, workLogs: [log('n1', { title: '取り込むログ' })], quickMemos: [], tasks: [], reflections: [], careerOutputs: [], langCards: [], modules: {}, logInsights: [], assetCandidates: [] };
  test('記録: 中身の欠けたバックアップは断り、いまの記録を変えない', {}, async (p) => {
    await p.go(''); const before = await p.all();
    const without = (k) => Object.fromEntries(Object.entries(FILE).filter(([x]) => x !== k));
    const bad = [{ app: 'bridge-worklog' }, ...['workLogs', 'quickMemos', 'tasks', 'reflections', 'careerOutputs'].map(without), { ...FILE, workLogs: {} }, { ...FILE, tasks: [null] }, { ...FILE, quickMemos: [{ content: '番号がない' }] }, { ...FILE, workLogs: [{ id: 'x', title: '日付がない' }] }, { ...FILE, langCards: 'x' }, { ...FILE, modules: { strengths: [1] } }, { ...FILE, app: 'ほかの道具' }, null, 'こわれた'];
    for (const f of bad) {
      const text = f === 'こわれた' ? '{"app":"bridge-worklog","workLogs":[' : JSON.stringify(f);
      const said = await bring(p, text);
      assert.ok(said.includes('取り込み失敗') && said.includes('いまの記録は変えていません'), `${text.slice(0, 80)}\n${said}`);
      assert.deepEqual(await p.all(), before, text.slice(0, 80));
    }
  });
  test('記録: 取り込む前に、いまの件数と取り込む件数を並べる。やめると何も変わらない', { seed: { ...SEED, mod_strengths: JSON.stringify([{ id: 's1', title: '架空の強み' }]) } }, async (p) => {
    await p.go(''); const before = await p.all();
    for (const stop of ['Escape', 'やめる']) {
      const said = await bring(p, JSON.stringify(FILE));
      for (const t of ['いまの記録と入れ替えますか', '仕事ログ: いま 2件 → 1件', '資産化分析: いま 1件 → 0件', '強み: いま 1件 → 0件', '元には戻せません']) assert.ok(said.includes(t), `「${t}」がない\n${said}`);
      assert.ok(!said.includes('タスク:'), '両方 0 件の種類まで並べた');
      assert.equal(await p.evaluate(() => document.activeElement.textContent), 'やめる', '最初に選ばれているボタン');
      if (stop === 'Escape') await p.keyboard.press('Escape'); else await p.press(stop);
      await p.waitForTimeout(500);
      assert.deepEqual(await p.all(), before, stop);
      assert.equal(await p.locator('textarea').last().inputValue(), JSON.stringify(FILE), `${stop}: 貼った文が消えた`);
    }
    await bring(p, JSON.stringify(FILE)); await p.press('入れ替える'); await p.getByText('取り込み完了').waitFor();
    assert.deepEqual((await p.list('work_logs')).map((x) => x.title), ['取り込むログ']);
    assert.deepEqual([await p.ls('log_insights'), await p.ls('mod_strengths')], ['[]', '[]']);
  });
  test('記録: 取り込みの途中で書けなくなったら、元に戻す', { seed: { ...SEED, tasks: JSON.stringify([{ id: 't1', title: '架空のタスク', status: 'todo' }]) } }, async (p) => {
    await p.go(''); const before = await p.all();
    await bring(p, JSON.stringify({ ...FILE, assetCandidates: [{ id: 'c1', title: '架空の候補', kind: 'x', status: 'candidate', areas: [], sourceLogIds: [] }] }));
    await p.evaluate(() => { window.full = 'asset_candidates'; });
    await p.press('入れ替える'); await p.getByText('取り込み失敗').waitFor({ timeout: 5000 });
    assert.ok((await p.box.innerText()).includes('いまの記録は変えていません'));
    assert.deepEqual(await p.all(), before);
    await p.press('閉じる'); await p.getByText('架空A').first().isVisible();
  });

  /* 保存の鍵と形は、2026-12-23 まで公開していた版と同じ。どちらの向きにも読める(前の版へ戻しても、記録は残る) */
  test('記録: 前の版が書いた記録を読め、この版が書いた記録を前の版が読める', { seed: {}, coins: 200 }, async (p) => {
    const work = async (tag) => {
      for (const [kind, w] of Object.entries(WRITE)) { await w.open(p); await w.box(p).fill(`${tag} 会議の架空の${kind}`); await save(p, kind); await holds(p, w.key, tag); }
      await p.go('closet'); await p.getByText('ぼうし', { exact: true }).click();
      await p.getByText(tag === '前' ? 'リボン' : 'むぎわら帽子', { exact: true }).click(); await p.waitForTimeout(300);
      if (await p.box.count()) await p.press('購入する'); else await p.evaluate(() => __r(877).cosmetics.buy('hat_ribbon')); // 前の版は確認の画面が出ず、買えなかった
      await holds(p, 'cosmetics', tag === '前' ? 'hat_ribbon' : 'hat_straw');
      await p.evaluate(() => __r(1039).vocabDeck.review('en', 'make', true));
      await p.waitForTimeout(400);
    };
    const shape = (all) => Object.fromEntries(Object.entries(all).map(([k, v]) => {
      const x = JSON.parse(v); const one = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).sort().map((f) => `${f}:${Array.isArray(o[f]) ? 'array' : o[f] === null ? 'null' : typeof o[f]}`).join(' ') : typeof o);
      return [k, Array.isArray(x) ? one(x[0]) : k.endsWith('wordbank') ? one(Object.values(x.words)[0]) : k.endsWith('vocabdeck') ? one(Object.values(x)[0]) : one(x)];
    }));
    await p.version('first'); await p.go(''); assert.equal(await p.evaluate(() => typeof window.__sendWithConsent), 'undefined', '前の版が配られていない');
    await work('前'); const from = await p.all();
    const sent = p.out.length; // 前の版は、ログの保存だけで外へ送る。この検査では全部止めてある
    await p.version('now'); await work('今'); const now = await p.all();
    assert.equal(p.out.length, sent, 'この版が外へ通信した');
    assert.deepEqual(Object.keys(now), Object.keys(from), '鍵の顔ぶれ');
    assert.deepEqual(shape(now), shape(from), '中身の形');
    for (const w of Object.values(WRITE)) assert.deepEqual((await p.list(w.key)).map((x) => (x.title || x.content)[0]).sort(), ['今', '前'], w.key);
    await p.version('first');
    for (const [r, kinds] of [['timeline', ['仕事ログ']], ['tasks', ['タスク']]]) { await p.go(r); for (const k of kinds) for (const tag of ['前', '今']) await p.getByText(`${tag} 会議の架空の${k}`).first().waitFor({ timeout: 8000 }); }
    const seen = await p.evaluate(() => ({ logs: __r(890).workLogs.getSnapshot().length, memos: __r(890).quickMemos.getSnapshot().length, strengths: __r(891).moduleCollection('strengths').load().then(() => 0) && true, coins: __r(878).credits.getSnapshot(), hats: __r(877).cosmetics.getSnapshot().owned.filter((x) => x.startsWith('hat_')).length }));
    assert.deepEqual([seen.logs, seen.memos, seen.coins, seen.hats], [2, 2, Number(now['bridge-daily:coins']), 3], '前の版へ戻したときに読める中身');
    await work('前'); // 戻したあとも書ける
  });

  /* ---- 見た目 ---- */
  const at = { createdAt: `${today}T00:00:00.000Z`, updatedAt: `${today}T00:00:00.000Z` };
  const risk = (level) => ({ level, notes: ['名前を伏せる'], anonymized: ['置き換え'] });
  /* 期限・分類・分析・候補・単語・称号など、色の付く字がひととおり出る中身 */
  const FULL = {
    work_logs: [log('l1', { title: '架空の会議', category: 'A' }), log('l2', { title: '架空の二件目', category: 'C' }), log('l3', { date: '2026-01-05' })],
    log_insights: ['low', 'high', 'medium'].map((r, i) => insight({ id: `i${i}`, logId: `l${i + 1}`, strength: ['weak', 'strong', 'normal'][i], strengthNote: '成果を確認すると強くなります', skills: ['説明'], areas: ['業務改善'], risk: risk(r) })),
    quick_memos: [{ id: 'm1', content: '架空のメモ', tags: [], convertedToLogId: null, category: 'B', ...at }],
    tasks: [['2026-01-05', 'high', 'high'], [today, 'high', 'low'], ['2099-01-01', 'low', 'high'], [null, undefined, undefined]].map(([dueDate, importance, urgency], i) => ({ id: `t${i}`, title: `架空のタスク${i}`, status: i === 3 ? 'done' : 'todo', dueDate, importance, urgency, repeat: 'weekly', category: 'D', memo: 'メモ', relatedLogId: null, doneAt: i === 3 ? at.createdAt : null, ...at })),
    reflections: [{ id: 'r1', periodType: 'week', startDate: today, endDate: today, content: { did: 'やった', impressive: '印象', issues: '課題', improved: '改善', next: '次', strengths: '強み', achievements: '実績' }, aiGenerated: false, ...at }],
    career_outputs: [{ id: 'c1', outputType: 'resume', sourceLogIds: ['l1'], content: '架空の下書き', aiGenerated: false, ...at }],
    lang_cards: [{ id: 'g1', lang: 'en', sourceText: '架空の文', translation: 'A fictional sentence', vocab: [{ term: '会議', translation: 'meeting', reading: 'ミーティング' }], sourceLogId: 'l1', ...at }],
    asset_candidates: ['x', 'note', 'template', 'product', 'career_story'].map((kind, i) => ({ id: `a${i}`, kind, status: ['candidate', 'developing', 'ready'][i % 3], title: `架空の候補${i}`, summary: '要点', detail: '本文', areas: ['業務改善'], sourceLogIds: ['l1'], risk: risk('medium'), ...at })),
    mod_strengths: [{ id: 's1', title: '架空の強み', evidence: '根拠', tags: ['調整'], ...at }],
    progress: { xp: 320, logsCount: 12, streak: 4, bestStreak: 9, lastDate: today, badges: ['first_log', 'streak_3'] },
    wordbank: { words: Object.fromEntries(['会議', '資料'].map((term, i) => [term, { term, en: `word${i}`, ko: '단어', count: 2, box: i, due: today, addedAt: today }])) },
  };
  const seeded = { seed: Object.fromEntries(Object.entries({ ...FULL, prefs: { onboardingDone: true, userName: '架空', profession: '架空の職種', role: '架空の立場', purpose: '架空の目的' } }).map(([k, v]) => [k, JSON.stringify(v)])), coins: 120 };
  /* 画面に見えている字と、入力欄の見本のうち、地との差が足りないもの。4.5:1。24px 以上か、太字で 18.66px 以上は 3:1。押せないボタンと、線の絵の字は除く(WCAG 1.4.3) */
  const faint = () => {
    const parse = (c) => { const hex = /^#(..)(..)(..)$/.exec(c.trim()); if (hex) return [...hex.slice(1).map((x) => parseInt(x, 16)), 1]; const [r, g, b, a = 1] = /\(([^)]+)\)/.exec(c)[1].split(/[ ,/]+/).map(Number); return [r, g, b, a]; };
    const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
    const light = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0.05);
    const out = [];
    const look = (el, text, color) => {
      const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(getComputedStyle(e));
      const at = (i, back) => { // i 番目の要素から内側を重ねた、字の色と地の色
        const inner = over(parse(chain[i].backgroundColor), back);
        const [fg, bg] = i === chain.length - 1 ? [over(parse(color), inner), inner] : at(i + 1, inner);
        const o = Number(chain[i].opacity); return [fg, bg].map((c) => c.map((v, k) => back[k] * (1 - o) + v * o));
      };
      const [fg, bg] = at(0, [255, 255, 255]).map(light); const s = chain.at(-1); const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && (Number(s.fontWeight) >= 700 || /_[789]00/.test(s.fontFamily)));
      const ratio = Math.max(fg, bg) / Math.min(fg, bg);
      if (ratio < (large ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} ${size}px「${text.slice(0, 20)}」`);
    };
    let seen = 0;
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect(); const s = getComputedStyle(el);
      if (['SCRIPT', 'STYLE'].includes(el.tagName) || !box.width || !box.height || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[aria-disabled="true"]') || /^\W*feather\W*$/.test(s.fontFamily)) continue;
      const field = /^(INPUT|TEXTAREA)$/.test(el.tagName);
      const text = field ? el.value || el.placeholder : [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
      if (!text || text === '✦') continue; // ✦ は飾り
      seen += 1; look(el, text, field && !el.value ? s.getPropertyValue('--placeholderTextColor') : s.color); // 見本の色は、部品がこの値で渡す
    }
    return { seen, out: [...new Set(out)] };
  };
  /* 設定で選べる5つの色のそれぞれで見る。開き直さず、本体の中の設定(番号 847)で切り替える */
  const readable = async (p, where) => {
    for (const [accent, name] of Object.entries({ ai: '杏', shu: '珊瑚', koke: '若葉', kon: '空', budo: '葡萄' })) {
      await p.evaluate((x) => __r(847).prefs.set({ accent: x }), accent); await p.waitForTimeout(150);
      const { seen, out } = await p.evaluate(faint);
      assert.ok(seen > 3, `${where}: 字が ${seen} 個しか見えない`); assert.deepEqual(out, [], `${where}(色は「${name}」)`);
    }
  };
  const VIEWS = {
    ...Object.fromEntries(['', 'timeline', 'tasks', 'hub', 'settings', 'reflection', 'weekly', 'career', 'workstyle', 'lang', 'words', 'vocab', 'vocab-ko', 'portfolio', 'assets', 'coins', 'closet', 'log-edit', 'log-edit?id=l1'].map((r) => [r || 'ホーム', (p) => p.go(r)])),
    'さっとメモ': (p) => WRITE.メモ.open(p), 'タスクの追加': (p) => WRITE.タスク.open(p), '強みの追加': (p) => WRITE.強み.open(p),
    'タスクの表': async (p) => { await p.go('tasks'); await p.getByText('マトリクス', { exact: true }).click(); },
    'ログの詳細': async (p) => { await p.go('timeline'); await p.getByText('架空の二件目').first().click(); await p.getByText('資産化分析').waitFor(); },
    '候補の詳細': async (p) => { await p.go('assets'); await p.getByText('架空の候補0').first().click(); await p.getByText('X投稿', { exact: true }).last().waitFor(); },
    '取り込み': async (p) => { await p.go('settings'); await p.getByText('バックアップを取り込む', { exact: true }).first().click(); },
    '取り込みの確認': (p) => bring(p, JSON.stringify(FILE)),
    'お祝い': async (p) => { await p.go(''); await p.evaluate(() => __r(882).progress.recordActivity('log')); await p.getByText('やったね', { exact: true }).waitFor(); },
    'はじめの画面': async (p) => { await p.go(''); await p.evaluate(() => localStorage.setItem('bridge-daily:prefs', '{}')); await p.go(''); await p.getByText('スキップ', { exact: true }).waitFor(); }, // 設定を空にするので、最後に置く
  };
  for (const n of [0, 1, 2]) test(`見た目: どの画面の字も、どの色を選んでも、読める濃さがある(${n + 1}/3)`, seeded, async (p) => {
    for (const [name, show] of Object.entries(VIEWS).filter((_, i) => i % 3 === n)) { await show(p); await p.waitForTimeout(400); await readable(p, name); }
  });
  /* 書体は 6 本で 21MB ある。Firefox は宣言した書体の名前を引用符つきで返し、本体はそれを「まだ読み終えていない」と受け取っていた。どのブラウザでも同じ返し方にして見る。
     受け取り方を誤ると、絵の記号も 12 秒の待ちに入り、届かなければ出ないまま例外になる。だから、待っている間に記号の字が置かれていることも見る */
  test('見た目: 書体が届かなくても、画面が出て、絵の記号も置かれ、書いて保存できる', { seed: {} }, async (p) => {
    await p.route(/\.ttf/, () => {}); // 返事をしない
    await p.addInitScript(() => {
      const { get } = Object.getOwnPropertyDescriptor(CSSFontFaceRule.prototype, 'style');
      Object.defineProperty(CSSFontFaceRule.prototype, 'style', { get() { return new Proxy(get.call(this), { get: (s, k) => (k === 'fontFamily' ? `"${s[k].replace(/"/g, '')}"` : typeof s[k] === 'function' ? s[k].bind(s) : s[k]) }); } });
    });
    await p.go('', 'commit').catch(() => assert.fail('書体を待ったまま、画面が出ない'));
    const marks = await p.evaluate(() => [...document.querySelectorAll('#root *')].filter((el) => !el.childElementCount && el.textContent.length === 1 && /feather/.test(getComputedStyle(el).fontFamily) && el.checkVisibility()).length);
    assert.ok(marks >= 5, `ホームに置かれた絵の記号が ${marks} 個しかない`);
    await p.getByText('さっとメモ', { exact: true }).click(); await p.locator('textarea').last().fill('架空の文'); await save(p, 'メモ'); await holds(p, 'quick_memos', '架空の文');
  });
  test('見た目: リマインドのスイッチが、説明の文に触れない', { seed: {} }, async (p) => {
    for (const width of [390, 320]) {
      await p.setViewportSize({ width, height: 900 }); await p.go('settings');
      const text = await p.getByText(/^プレビュー（web）では通知は/).boundingBox(); const knob = await p.locator('input[type="checkbox"][role="switch"]').first().locator('..').boundingBox();
      assert.ok(knob.x - (text.x + text.width) >= 12, `${width}px: すき間 ${knob.x - (text.x + text.width)}`);
    }
  });

  const bad = []; const total = jobs.length;
  await Promise.all(Array.from({ length: Number(process.env.JOBS || 4) }, async () => {
    for (let j; (j = jobs.shift());) {
      const [name, opt, fn] = j; const p = await open(opt);
      try { await fn(p); console.log(`ok   ${name}`); } catch (e) {
        const shown = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 160)).catch(() => '');
        bad.push(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 60).join('\n     ')}\n     このときの画面: ${shown}`); console.log(`FAIL ${name}`);
        if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${bad.length}.png`) }).catch(() => {});
      }
      await p.context().close();
    }
  }));
  await browser.close(); server.close();
  if (!process.env.SITE) fs.rmSync(path.dirname(SITE), { recursive: true, force: true });
  fs.rmSync(path.dirname(FIRST), { recursive: true, force: true });
  // 中身は最後にまとめて出す。CI の記録は、終わりの 3,000 字だけが残る
  console.log([`${total} 件のうち失敗 ${bad.length} 件(${NAME})`, ...bad].join('\n'));
  process.exitCode = bad.length ? 1 : 0;
})();
