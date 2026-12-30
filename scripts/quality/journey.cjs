// 製品を「使う人の順」で通すテスト(<製品>/tests/journey.e2e.cjs)が共通で使う道具。枠組みではなく、同じ確かめ方を1か所に置いただけ。
// 見るもの: 幅ごとの横はみ出し / 回転 / キーボードで届くか・フォーカスが見えるか / 入力した HTML が要素にならないか / ダークで字が読めるか。
// 保存の失敗の知らせと 2 つのタブは、それぞれの製品の save.e2e.cjs が見る(ここでは重ねない)。
// 壊れた保存データ(t.broken)は、全製品をここの同じ形で見る。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const NAME = process.env.BROWSER || 'chromium';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp' };

/** スマートフォン 2 つ、タブレットの縦と横、PC 2 つ */
const SIZES = [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]];

/** 変わった入力。html は、そのまま要素になると window.__odd が立ち、img[src="odd:"] が残る */
const ODD = {
  minus: '-5',
  huge: '99999999999999999999',
  wide: '１２３',
  emoji: '😀👨‍👩‍👧‍👦🏥',
  html: '<img src="odd:" onerror="window.__odd=1"><b>太字</b>&amp;"\'',
  blank: '   ',
  long: 'あいうえおかきくけこ'.repeat(1000), // 1 万字
  word: 'Supercalifragilisticexpialidocious'.repeat(4), // 切れ目のない 136 字(長い URL やメールアドレスの代わり)
};

const serve = () => new Promise((ok) => {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': `${TYPES[path.extname(file)] || 'application/octet-stream'}; charset=utf-8` });
    fs.createReadStream(file).pipe(res);
  });
  server.listen(0, '127.0.0.1', () => ok(server));
});

/* ---- 壊れた保存データ ---- */

/** 正しく保存された値(good)から、同じ形で中身だけが違う値を作る。JSON の入れ物でなければ、そのまま fill にする */
const reshape = (good, fill) => {
  let v;
  try { v = JSON.parse(good); } catch { v = null; }
  if (!v || typeof v !== 'object') return JSON.stringify(fill);
  return JSON.stringify(Array.isArray(v) ? [fill] : Object.fromEntries(Object.keys(v).map((k) => [k, fill])));
};
/** 名前 → 端末に置く値(key と、正しく保存されたときの値から)。full と denied は、値ではなく保存の側が壊れる */
const BROKEN = {
  text: (k) => `{こわれた:${k}`,
  array: () => '[null,1,"x",{}]',
  null: () => 'null',
  scalar: () => '"x"',
  empty: () => '{}',
  'fields-null': (k, good) => reshape(good, null),
  'fields-text': (k, good) => reshape(good, 'x'),
  'fields-list': (k, good) => reshape(good, [null, 1, 'x', {}]),
  huge: (k, good, n) => 'x'.repeat(Math.floor(1500000 / n)),
  full: (k, good) => good,
  denied: (k, good) => good,
};
/* 読めなかった原文は、同じ端末のどこか(元のキーか控えのキー)に残っていなければならない */
const UNREADABLE = ['text', 'huge'];

/* ---- ページの中で動く関数 ---- */

const overflow = () => {
  const over = document.documentElement.scrollWidth - innerWidth;
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''}`;
  if (over <= 1) {
    // 左へのはみ出しと固定の配置は、ページの幅を広げないので、要素の矩形で見る。見るのは、字・入力欄・絵のある要素
    const clipped = (e) => { if (getComputedStyle(e).position === 'fixed') return false; for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible') return true; return false; };
    const out = [...document.body.querySelectorAll('*')].filter((e) => {
      if (!/^(INPUT|SELECT|TEXTAREA|BUTTON|IMG|CANVAS)$/.test(e.tagName) && ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false;
      if (!e.checkVisibility()) return false; // 閉じた details の中身などは、矩形があっても画面に出ていない(Firefox)
      if (e.closest('#confetti, .confetti-dot')) return false; // ごきげん回復ガチャといったん保留の紙吹雪。画面の外から舞い込んで出ていく飾り
      const r = e.getBoundingClientRect(), c = getComputedStyle(e);
      if (r.width <= 1 || r.height <= 1 || r.right <= 0 || r.left >= innerWidth || c.visibility === 'hidden' || +c.opacity === 0) return false; // 丸ごと画面の外(読み上げ用の置き場・送りの列)は数えない
      return (r.left < -1 || r.right > innerWidth + 1) && !clipped(e);
    });
    return out.length ? `画面の端からはみ出す(${[...new Set(out.map(name))].slice(0, 4).join(' / ')})` : '';
  }
  // はみ出している要素(箱そのものか、箱の中の字)のうち、いちばん内側のもの
  // 枠の中で横に送れる所(表など)の中身は、ページをはみ出させないので数えない
  const framed = (e) => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible' && x.getBoundingClientRect().right <= innerWidth + 1) return true; return false; };
  const all = [...document.body.querySelectorAll('*')].filter((e) => {
    const r = e.getBoundingClientRect();
    if (framed(e)) return false;
    return r.width > 0 && (r.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && r.left + e.scrollWidth > innerWidth + 1 && getComputedStyle(e).overflowX === 'visible'));
  });
  const wide = all.filter((e) => !all.some((x) => x !== e && e.contains(x)))
    .map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''}`);
  return `横に ${over}px はみ出す(${[...new Set(wide)].slice(0, 4).join(' / ') || '場所は不明'})`;
};

/* フォーカスの当たっている要素と、当たっていることが目で分かるか(外すと見た目が変わるか) */
const focused = () => {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const look = (x) => { const c = getComputedStyle(x); return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderColor, c.backgroundColor, c.color, c.textDecorationLine].join('|'); };
  // 見た目を、欄そのものでなく外側(label など)に付けている製品がある
  const around = [e, e.parentElement, e.closest('label,[role=radio],[role=checkbox],li')].filter(Boolean);
  // 色がゆっくり変わる指定があると、変わる前の色を読んでしまうので、比べる間だけ止める
  const still = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '*,*::before,*::after{transition:none!important}' }));
  const on = around.map(look).join('#');
  const c = getComputedStyle(e);
  const ring = c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0;
  e.blur();
  const off = around.map(look).join('#');
  e.focus();
  still.remove();
  const r = e.getBoundingClientRect();
  return {
    what: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} 「${(e.getAttribute('aria-label') || e.textContent || e.value || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 20)}」`,
    seen: ring || on !== off,
    shown: r.width > 0 && r.height > 0,
    inWindow: !document.querySelector('dialog[open]') || !!e.closest('dialog[open]'),
    parts: /^(date|time|month|week|datetime-local)$/.test(e.type || ''), // 年・月・日の間を Tab で移る欄
  };
};

/* 字と地の明るさの比。地は、色の付いたいちばん近い祖先(絵や重ね塗りの上は見ない) */
const dim = (min) => {
  const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const out = [];
  for (const e of document.querySelectorAll('h1,h2,h3,p,li,label,button,a,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select,dt,dd,td,th')) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || +cs.opacity < 0.9 || e.closest('[hidden],[aria-hidden="true"],[inert]')) continue;
    const text = /INPUT|TEXTAREA|SELECT/.test(e.tagName) ? e.value : [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
    if (!text) continue;
    const fg = rgb(cs.color); if (!fg || fg.a < 0.9) continue;
    let bg = null, skip = false;
    for (let x = e; x && !bg; x = x.parentElement) {
      const c = getComputedStyle(x);
      if (c.backgroundImage !== 'none' || +c.opacity < 0.9 || c.mixBlendMode !== 'normal') { skip = true; break; }
      const b = rgb(c.backgroundColor); if (b && b.a > 0 && b.a < 0.9) { skip = true; break; }
      if (b && b.a >= 0.9) bg = b;
    }
    if (skip) continue;
    if (!bg) bg = rgb(getComputedStyle(document.documentElement).backgroundColor) || { r: 255, g: 255, b: 255 };
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < min) out.push(`${ratio.toFixed(2)} ${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} 「${text.replace(/\s+/g, ' ').slice(0, 16)}」`);
  }
  return [...new Set(out)].slice(0, 8);
};

/**
 * journey('keiji', async (t) => { ... }) の形で使う。終わりに、画面の JavaScript のエラーが 1 件もないことを確かめる。
 * t.open({ width, height, scheme, storage }) — 新しい端末(記録は空)でページを作る。storage は先に端末へ置く記録
 * t.again(page) — 同じ端末で、タブを開き直す(再訪)
 */
function journey(name, body) {
  (async () => {
    const pw = require('playwright');
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await pw[NAME].launch();
    const errors = [];
    const t = {
      base, browser, errors, name, engine: NAME,
      async open({ width = 390, height = 844, scheme = 'light', storage, ...rest } = {}) {
        const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'block', reducedMotion: 'reduce', ...rest });
        await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
        if (storage) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1'); } }, storage);
        return t.again({ context: () => ctx });
      },
      async again(page) {
        const p = await page.context().newPage();
        p.on('pageerror', (e) => errors.push(`${e.message} (${p.url().replace(base, '')})`));
        p.asks = []; // 出た確認の文。answer を false にすると、次からは「やめる」を選ぶ
        p.answer = true;
        p.on('dialog', (d) => { p.asks.push(d.message()); (p.answer ? d.accept() : d.dismiss()).catch(() => {}); });
        return p;
      },
      /**
       * 端末の保存データが壊れていても、画面が出て、入力し直せる。
       * redo(page, how) は、その製品で 1 つ入力して、画面に反映されたことを確かめる(how は壊し方の名前。full・denied では端末に残らない)。
       * はじめに新しい端末で redo を通し、そのとき書かれたキー(と keys・session に足したキー)を壊し方ごとに置き換えて、もう一度通す。
       * keep に挙げたキーは、読めない原文が redo の後も端末のどこかに残っていることまで見る。
       */
      async broken({ url, redo, keys = [], session = [], keep = [] }) {
        const first = await t.open();
        await first.goto(url);
        await redo(first, 'fresh');
        await first.goto(url); // 少し待ってから保存する製品は、頁を離れるときに書き切る
        const good = await first.evaluate(() => [localStorage, sessionStorage].map((s) => Object.fromEntries(Object.keys(s).map((k) => [k, s.getItem(k)]))));
        await first.context().close();
        for (const [i, extra] of [keys, session].entries()) for (const k of extra) if (!(k in good[i])) good[i][k] = '{}';
        delete good[1].__seeded;
        const count = Object.keys(good[0]).length + Object.keys(good[1]).length;
        const failed = [];
        for (const [how, make] of Object.entries(BROKEN)) {
          const seed = good.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, make(k, v, count)])));
          const page = await t.open();
          await page.context().addInitScript(({ seed, how }) => {
            if (window.name !== 'seeded') { // 開き直しても置き直さない
              window.name = 'seeded';
              try { seed.forEach((o, i) => { const s = i ? sessionStorage : localStorage; for (const [k, v] of Object.entries(o)) s.setItem(k, v); }); } catch (e) { /* 入りきらないぶんは置かない */ }
            }
            const fail = (name) => () => { throw new DOMException(how, name); };
            if (how === 'full') Storage.prototype.setItem = fail('QuotaExceededError');
            if (how === 'denied') for (const m of ['getItem', 'setItem', 'removeItem']) Storage.prototype[m] = fail('SecurityError');
          }, { seed, how });
          const before = errors.length;
          let at = how;
          try {
            await page.goto(url);
            page.setDefaultTimeout(5000);
            await redo(page, how);
            assert.doesNotMatch(await page.innerText('body'), /\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date/, '画面に計算できない値が出ている');
            await t.fits(page, `保存データ ${how}`);
            if (UNREADABLE.includes(how) && keep.length) {
              const now = await page.evaluate(() => Object.values(localStorage));
              for (const k of keep) assert.ok(now.includes(seed[0][k]), `${k} の読めない原文が、どこにも残っていない`);
            }
            at = `${how}(開き直し)`;
            await page.goto(url);
            await redo(page, how);
          } catch (e) {
            failed.push(`${at}: ${e.message.split('\n').slice(0, 3).join(' ').replace(/\s+/g, ' ').slice(0, 220)}`);
          }
          failed.push(...errors.splice(before).map((e) => `${how}: ${e}`));
          await page.context().close();
        }
        assert.deepEqual(failed, [], `${name}: 壊れた保存データで止まる(${url.replace(base, '')})`);
      },
      /** 横にはみ出していない */
      async fits(page, where = '') {
        const v = page.viewportSize();
        assert.equal(await page.evaluate(overflow), '', `${name} ${where} ${v.width}×${v.height}`);
      },
      /** 6 つの幅で、はみ出さない。each は、幅を変えるたびに呼ぶ確かめ */
      async sizes(page, where = '', each) {
        const back = page.viewportSize();
        for (const [width, height] of SIZES) {
          await page.setViewportSize({ width, height });
          await t.fits(page, where);
          if (each) await each(width, height);
        }
        await page.setViewportSize(back);
      },
      /** 縦 → 横 → 縦。どちらでもはみ出さず、keep() の返す値(入力中の中身など)が変わらない */
      async rotate(page, keep, where = '') {
        const v = page.viewportSize(), before = keep ? await keep() : null;
        await page.setViewportSize({ width: v.height, height: v.width });
        await t.fits(page, `${where} 横向き`);
        if (keep) assert.deepEqual(await keep(), before, `${name} ${where}: 横向きにすると入力が変わった`);
        await page.setViewportSize(v);
        await t.fits(page, `${where} 縦に戻す`);
        if (keep) assert.deepEqual(await keep(), before, `${name} ${where}: 縦に戻すと入力が変わった`);
      },
      /** Tab を n 回。毎回どこかに当たり、当たった所が目で分かる。窓(dialog)が開いているあいだは、その外へ出ない。当たった順を返す */
      async tab(page, n, where = '', key = 'Tab') {
        const seen = [];
        let dated = false; // 日付の欄に当たった
        for (let i = 0; i < n; i++) {
          await page.keyboard.press(key);
          const f = await page.evaluate(focused);
          if (!f) { seen.push(null); continue; } // ページの端(ブラウザの枠へ出る所)
          assert.ok(f.shown, `${name} ${where}: 見えない所にフォーカスが当たる ${f.what}`);
          assert.ok(f.seen, `${name} ${where}: フォーカスが当たっても見た目が変わらない ${f.what}`);
          assert.ok(f.inWindow, `${name} ${where}: 開いた窓の外へフォーカスが出る ${f.what}`);
          if (f.parts) dated = true;
          seen.push(f.what);
        }
        // 何度押しても同じ所にいるなら、そこから出られない(日付の欄は、年・月・日の間を移るので数えない)
        assert.ok(n < 3 || dated || new Set(seen.filter(Boolean)).size > 1, `${name} ${where}: Tab で動けない(${seen.join(' → ')})`);
        return seen;
      },
      /** Tab で sel の要素まで行けて(max 回か、ページひと回りの多い方まで)、そこでフォーカスが見える */
      async reach(page, sel, max = 40, where = '') {
        // どこから Tab が始まるかは、ブラウザで違う(直前に押したボタンにフォーカスを置かないものがある)。ページをひと回りするぶんまでは押す
        const round = await page.evaluate(() => document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]').length) + 3;
        max = Math.max(max, round);
        const seen = [];
        for (let i = 0; i < max; i++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate((s) => !!document.activeElement && document.activeElement.matches(s), sel)) {
            const f = await page.evaluate(focused);
            assert.ok(f.seen, `${name} ${where}: フォーカスが当たっても見た目が変わらない ${f.what}`);
            return;
          }
          const f = await page.evaluate(focused);
          // ページの最後で止まるブラウザがある(枠へ出たまま戻らない。Firefox は最後の要素に、WebKit は消えた画面のボタンを起点にしたまま、どこにも当たらなくなる)。
          // 同じ所に 2 度続けていたら、ページの頭から続ける
          const here = f ? f.what : null;
          if (seen.length && here === seen[seen.length - 1] && !(f && f.parts)) {
            await page.evaluate(() => {
              if (document.activeElement) document.activeElement.blur();
              getSelection().removeAllRanges();
              const top = document.body, had = top.getAttribute('tabindex');
              top.setAttribute('tabindex', '-1'); top.focus({ preventScroll: true }); top.blur();
              if (had === null) top.removeAttribute('tabindex'); else top.setAttribute('tabindex', had);
            });
          }
          seen.push(f ? f.what : null);
        }
        assert.fail(`${name} ${where}: Tab を ${max} 回押しても ${sel} に届かない(${seen.slice(0, 30).join(' → ')})`);
      },
      /** 入力した HTML が要素になっていない */
      async plain(page, where = '') {
        assert.equal(await page.evaluate(() => !!window.__odd || !!document.querySelector('img[src="odd:"]')), false, `${name} ${where}: 入力した HTML が、そのまま要素になった`);
      },
      /** 字が地の色に埋もれていない(比 3 未満を落とす。細かな基準は run.mjs の a11y が見る) */
      async readable(page, where = '', min = 3) {
        assert.deepEqual(await page.evaluate(dim, min), [], `${name} ${where}: 字が読みにくい`);
      },
    };
    try {
      await body(t);
      assert.deepEqual(errors, [], `${name}: 画面の JavaScript でエラーが出た`);
      console.log(`ok: ${name} の通し (${NAME})`);
    } finally {
      await browser.close();
      server.close();
    }
  })().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { journey, ODD, SIZES, ROOT };
