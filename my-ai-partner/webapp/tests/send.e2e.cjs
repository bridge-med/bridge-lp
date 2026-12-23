/* 画面に書いてある「何を、いつ、どこへ送るか」が、実際の送信と合っているかを確かめる。 node my-ai-partner/webapp/tests/send.e2e.cjs
   AI へは送らない。通信を途中で止めて中身を読み、決めた返事を返す。鍵も会話も架空 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const pw = require('playwright');

const FILE = path.join(__dirname, '../index.html');
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(FILE)); });
const KEY = 'sk-ant-kakuu-no-kagi';
const HIST = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `架空の会話 ${i + 1}` }));
const MEM = Array.from({ length: 45 }, (_, i) => ({ d: '2026/12/01', t: `架空のメモ ${i + 1}` }));
const go = async (page, view) => { await page.evaluate(() => document.querySelector('#sidebar').classList.add('open')); await page.click(`#nav [data-v=${view}]`); };

const tests = {
  '返事を作るときに送るもの(会話の直近30件・「おぼえたこと」の全部・鍵)と送り先が、画面の文と同じ': async (page, sent) => {
    await go(page, 'chat');
    const chat = await page.innerText('.disclaimer');
    assert.match(chat, /会話の直近30件と「おぼえたこと」の全部を、AI（Anthropic社）へ送ります/);
    await page.fill('#input', '架空の質問'); assert.deepEqual(sent, [], '送信を押す前に、外へ出た');
    await page.click('#send'); await page.waitForFunction(() => /架空の返事/.test(document.querySelector('#msgs').innerText));
    assert.deepEqual([...new Set(sent.map((s) => s.url))], ['https://api.anthropic.com/v1/messages']);
    const body = JSON.parse(sent[0].body), system = body.system.map((x) => x.text).join('');
    assert.equal(sent[0].key, KEY);
    assert.equal(body.messages.length, 30); assert.equal(body.messages.at(-1).content, '架空の質問'); assert.equal(body.messages[0].content, '架空の会話 12');
    for (const m of MEM) assert(system.includes(`- ${m.t}\n`) || system.endsWith(`- ${m.t}`), m.t);
  },
  '「おぼえたこと」と鍵の欄に、保存先と、送る場面を書いている。送らないとは書かない': async (page, sent) => {
    await go(page, 'memory');
    const mem = await page.innerText('#view-memory .card');
    assert.match(mem, /このブラウザの中/); assert.match(mem, /返事を作るたびに.*AI（Anthropic社）へ送ります/); assert.doesNotMatch(mem, /外部には送られません/);
    await go(page, 'settings');
    const key = await page.innerText('#view-settings .card >> nth=0');
    assert.match(key, /このブラウザの中に、暗号化せずに保存/); assert.match(key, /AI（Anthropic社）へ送るほかは、どこへも送りません/);
    assert.equal(await page.evaluate(() => localStorage.getItem('aipw-key')), KEY);
    assert.deepEqual(sent, [], '開いただけで、外へ出た');
  },
  '画面は1つずつ見せる。ホームには書く欄だけを出す': async (page) => {
    const seen = () => page.evaluate(() => ['home', 'chat', 'memory', 'settings'].filter((n) => document.querySelector('#view-' + n).getClientRects().length));
    assert.deepEqual(await seen(), ['home', 'chat']); assert.equal(await page.isVisible('#msgs'), false); assert.equal(await page.isVisible('#input'), true);
    for (const v of ['chat', 'memory', 'settings']) { await go(page, v); assert.deepEqual(await seen(), [v]); }
    await go(page, 'home'); await page.fill('#input', '架空の質問'); await page.click('#send');
    await page.waitForFunction(() => /架空の返事/.test(document.querySelector('#msgs').innerText)); assert.deepEqual(await seen(), ['chat']); assert.equal(await page.isVisible('#msgs'), true);
  },
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  let bad = 0;
  for (const [name, fn] of Object.entries(tests)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' }); ctx.setDefaultTimeout(5000);
    const sent = [], errors = [];
    await ctx.route((u) => !u.href.startsWith(base), (route) => {
      const q = route.request();
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      sent.push({ url: q.url(), key: q.headers()['x-api-key'], body: q.postData() || '' });
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ content: [{ type: 'text', text: '架空の返事です。' }] }) });
    });
    try {
      const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(([k, h, m]) => { localStorage.setItem('aipw-key', k); localStorage.setItem('aipw-hist', JSON.stringify(h)); localStorage.setItem('aipw-mem', JSON.stringify(m)); }, [KEY, HIST, MEM]);
      await page.goto(base); await fn(page, sent); assert.deepEqual(errors, []); console.log('ok  ', name);
    } catch (e) { bad++; console.log('FAIL', name, '\n     ', String(e.message).split('\n').slice(0, 4).join(' | ')); }
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})();
