/* 紹介ページ4つと Reha Checklist の案内を、実際のブラウザで確かめる: 幅を変えても段が潰れない・最初の画面に実物と始めるボタンが入る・
   閉じた注記が紙に出る・HIM Quiz の1問がその場で解けて、何も送らない・JS なしでも答えが読める。
   node scripts/tests/intro-pages.e2e.cjs(playwright が要る。CI の node --test では走らない) */
const http = require('http'), fs = require('fs'), path = require('path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];
const ROOT = path.join(__dirname, '..', '..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const INTROS = ['rehaboard', 'him-quiz', 'study-board', 'interview-kit'], PAGES = [...INTROS, 'products/guide/reha-checklist'];
(async () => {
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}/`, b = await engine.launch(), bad = [];
  try {
    for (const n of PAGES) for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1024, 768], [1280, 800]]) {
      const p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', e => bad.push(`${n} ${e.message}`));
      await p.goto(base + n + '/index.html'); await p.waitForTimeout(250);
      const m = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(), cta = document.querySelector('.lp-cta .buy-btn.primary, .g-actions .g-btn');
        const cols = [...document.querySelectorAll('.lp-head,.lp-body,.lp-pair>div,.rb-from li>div,.sb-two>div,.ik-q>div,.g-detail>div')].map(e => [e.className || e.tagName, Math.round(box(e).width)]);
        const taps = [...document.querySelectorAll('.lp-cta .buy-btn,.lp-more summary,.hq-opts button,.g-actions .g-btn')].filter(e => box(e).height && box(e).height < 44).map(e => e.textContent.trim().slice(0, 12));
        return { over: document.documentElement.scrollWidth - innerWidth, cta: Math.round(box(cta).bottom + scrollY), cols, taps };
      });
      if (m.over > 0) bad.push(`${n} ${width}px で横に ${m.over}px はみ出す`);
      if (m.taps.length) bad.push(`${n} ${width}px で 44px に足りない: ${m.taps}`);
      const thin = m.cols.filter(([, w]) => w < Math.min(240, width - 60)); if (thin.length) bad.push(`${n} ${width}px で段が潰れる: ${JSON.stringify(thin)}`);
      if (width === 390 && m.cta > height) bad.push(`${n} 390px の最初の画面に、始めるボタンが入らない(下端 ${m.cta}px)`);
      await p.close();
    }
    for (const n of INTROS) {
      const p = await b.newPage(); await p.goto(base + n + '/index.html'); await p.emulateMedia({ media: 'print' });
      const k = await p.evaluate(() => [...document.querySelectorAll('main details.lp-more>div')].filter(e => e.checkVisibility && !e.checkVisibility()).length);
      if (k) bad.push(`${n} 印刷で、閉じた注記 ${k} つが出ない`);
      await p.close();
    }
    const p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.goto(base + 'him-quiz/index.html'); await p.waitForTimeout(800);
    const sent = []; p.on('request', r => { if (!/^https:\/\/fonts\.gstatic\.com\//.test(r.url())) sent.push(r.url()); });   // 新しく出た字の書体の取得は除く(解答は含まれない)
    const say = () => p.textContent('#hqSay'), pick = (t) => p.click(`.hq-opts button:text-is("${t}")`);
    await pick('84.0％'); if (!/^84\.0％ は、分母に許可病床数を用いた値/.test(await say())) bad.push('HIM Quiz: 84.0％ の説明が出ない');
    if (!await p.isVisible('.hq-src a')) bad.push('HIM Quiz: 選んだあとに、根拠の資料が出ない');
    await pick('90.0％'); if ((await say()) !== '正解です。') bad.push('HIM Quiz: 正解が出ない');
    if (await p.$$eval('.hq-opts button[aria-pressed="true"]', l => l.map(e => e.textContent).join()) !== '90.0％') bad.push('HIM Quiz: 選んだ印が1つでない');
    if (sent.length) bad.push('HIM Quiz: 解くだけで通信した ' + sent);
    await p.close();
    const c = await b.newContext({ javaScriptEnabled: false }), q = await c.newPage(); await q.goto(base + 'him-quiz/index.html');
    await q.click('#hqAns summary'); if (!await q.isVisible('.hq-src a')) bad.push('JS なしで、答えと根拠が読めない');
    await c.close();
  } finally { await b.close(); server.close(); }
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log('intro-pages.e2e: 合格(' + NAME + ')');
})();
