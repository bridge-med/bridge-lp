/* ================================================================
   BRIDGE Site Runtime v3.0 — 正式ロゴ準拠
   全ページ共通:ヘッダー/フッター描画・テーマ・Reveal・メニュー
   使い方:
     <body data-root="../" data-page="philosophy">
     <script src="../shared/bridge.js" defer></script>
   映像の窓(Reel)の約束: <figure class="reel" data-reel="../showreel/<名前>/"> > .reel-frame > video.reel-v(muted playsinline preload="none" controls poster=light-wide.webp + <source> light-wide.mp4) + button.motion-toggle[hidden](.i-pause/.i-play の svg) / figcaption.sr-only(流れを一文で)
     版は data-reel の下の {light,dark}-{wide,tall}.mp4 と同名の .webp。JS がなければライト横長をネイティブの操作盤で再生できる。挙動は下の「Reel」の節
   ================================================================ */
/* JSが動く環境でだけ data-reveal を隠す(CSSは html.js 配下に限定)。
 * JS無効環境で恒久的に不可視になる既存不具合の解消。先頭・同期実行 */
document.documentElement.classList.add('js');
(function () {
  'use strict';
  const ROOT = document.body.dataset.root || './';
  const PAGE = document.body.dataset.page || '';

  /* ---- サイトマップ(唯一の情報源。ページが増えたらここに足す)
     primary: ヘッダーに常時表示する主要入口(増やしすぎない)
     それ以外はメニュー(ドロワー)とフッターから辿れる ---- */
  const NAV = [
    { id: 'products',   en: 'Products',   jp: 'プロダクト',   d: '仕事に使える道具と、経営を体験するゲーム。',            href: 'products/index.html', primary: true },
    { id: 'philosophy', en: 'Philosophy', jp: '考え方',      d: 'BRIDGEが何を大切にし、なぜこの活動をしているのか。', href: 'philosophy/index.html', primary: true },
    { id: 'projects',   en: 'Projects',   jp: '活動',        d: 'PMI、AI、教育、研究。いま動いていること。',           href: 'projects/index.html', primary: true },
    { id: 'insights',   en: 'Insights',   jp: '知見',        d: '研究・現場・開発の知見を、テーマから探して読む。',       href: 'insights/index.html', primary: true },
    { id: 'about',      en: 'About',      jp: 'BRIDGEについて', d: '運営者の歩みと、名前の由来。',              href: 'about/index.html', primary: true },
    { id: 'journal',    en: 'Journal',    jp: '手記',        d: '完成していない考えも、そのまま公開しています。',       href: 'journal/index.html' },
    { id: 'stories',    en: 'Stories',    jp: '物語',        d: '現場で実際にあったことを、一人称で。',                 href: 'stories/index.html' },
  ];
  const CTA = { id: 'community', en: 'Contact', jp: '話をする', d: '共感も、異論も、感想も。', href: 'community/index.html' };

  /* ---- 外へ出す項目の形(フッターの列と window.BRIDGE の NAV・CTA・FOOTER・PRIVACY が使う)
     { id, en: 英語(画面に出す語), label: 日本語, d: 一言の説明, href: ROOT 解決済み(外部はそのまま), ext: 外部なら true }
     NAV にある項目は NAV から作る(語と行き先は NAV が唯一の情報源)。NAV にない項目の label は、サイトに日本語名がなければ en と同じ ---- */
  const link = (n) => ({ id: n.id || '', en: n.en, label: n.jp || n.en, d: n.d || '', href: (n.ext ? '' : ROOT) + n.href, ext: !!n.ext, primary: !!n.primary });
  const navLink = (id) => link(NAV.concat([CTA]).filter(n => n.id === id)[0]);
  /* フッターの列(最後にもう一度、地図を渡す)。h は列の見出し、links は上の形 */
  const FOOTER = [
    { h: '思想', links: [navLink('philosophy'), link({ en: 'Manifesto', jp: '宣言', href: 'philosophy/index.html#manifesto' }), navLink('stories')] },
    { h: '活動', links: [navLink('projects'), navLink('insights'), navLink('journal'), navLink('about')] },
    { h: 'つくったもの', links: [navLink('products'), link({ id: 'compass', en: 'BRIDGE Compass', href: 'compass/index.html' }), link({ id: 'starter-kits', en: 'Starter Kits', href: 'starter-kits/index.html' })] },
    { h: 'つながる', links: [navLink('community'), link({ en: 'note', href: 'https://note.com/prime_duck4944', ext: true }), link({ en: 'X', href: 'https://x.com/WataruPT1013', ext: true }), link({ en: 'YouTube', href: 'https://www.youtube.com/@tarutaru-x2w', ext: true }), link({ en: 'TikTok', href: 'https://www.tiktok.com/@netatatatarou', ext: true })] },
  ];
  const PRIVACY = link({ en: 'Privacy', jp: 'プライバシーポリシー', href: 'legal/site-privacy.html' }); // サイト全体のポリシー(2026-10-30)。legal/privacy.html はキャリアログのストア審査に結線した URL なので動かさない

  /* ---- 正式ロゴ(交差する二本の線。接続はしない) ---- */
  const MARK =
    '<svg class="logo-mark" viewBox="0 0 240 110" aria-hidden="true">' +
    '<path class="l-navy" stroke-width="6" d="M8 74 C 62 16, 118 24, 176 84"/>' +
    '<path class="l-sand" stroke-width="6" d="M58 94 C 118 60, 158 22, 232 12"/>' +
    '</svg>';

  /* ---- ヘッダー ---- */
  const navEl = document.querySelector('.site-nav');
  if (navEl) {
    navEl.innerHTML =
      '<a class="nav-logo" href="' + ROOT + 'index.html" aria-label="BRIDGE ホームへ">' + MARK + 'BRIDGE</a>' +
      '<div class="nav-right">' +
        '<div class="nav-links">' +
          NAV.filter(n => n.primary).map(n => '<a href="' + ROOT + n.href + '"' + (n.id === PAGE ? ' class="active" aria-current="page"' : '') + '>' + n.en + '</a>').join('') +
        '</div>' +
        '<a class="nav-cta" href="' + ROOT + CTA.href + '">' + CTA.en + '</a>' +
        '<button class="theme-btn" id="themeBtn" aria-label="ライト/ダークモード切り替え">' +
          '<svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>' +
          '<svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' +
        '</button>' +
        '<button class="nav-burger" id="navBurger" aria-label="メニューを開く" aria-expanded="false"><span></span><span></span></button>' +
      '</div>';

    // モバイル・探索メニュー(全ページ+一言の説明)
    const drawer = document.createElement('div');
    drawer.className = 'nav-drawer';
    const all = NAV.concat([CTA]);
    drawer.innerHTML = '<nav class="drawer-list" aria-label="サイト内メニュー">' +
      all.map((n, i) =>
        '<a class="drawer-item" style="transition-delay:' + (0.05 + i * 0.05) + 's" href="' + ROOT + n.href + '">' +
          '<span class="t"><span class="en">' + n.en + '</span>' + n.jp + '</span>' +
          '<span class="d">' + (n.d || '') + '</span>' +
        '</a>').join('') +
      '</nav>';
    document.body.appendChild(drawer);

    const burger = document.getElementById('navBurger');
    // 開いている間、覆われた本文とフッターには Tab と読み上げを入れない(ヘッダーとメニューは残す。閉じたら、ここで止めたものだけを戻す)
    let held = [];
    const hold = (on) => {
      held.forEach(el => { el.inert = false; });
      held = on ? Array.from(document.body.children).filter(el => el !== drawer && !el.contains(navEl) && !el.inert) : [];
      held.forEach(el => { el.inert = true; });
    };
    burger.addEventListener('click', () => {
      const open = document.body.classList.toggle('menu-open');
      hold(open);
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
    });
    // Esc で閉じて、開いたボタンへ戻る
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !document.body.classList.contains('menu-open')) return;
      burger.click();
      burger.focus();
    });

    const onScroll = () => navEl.classList.toggle('scrolled', window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // 下層ページのヒーローの線と点は CSS(.page-hero h1 の ::after / ::before)が描く

    document.getElementById('themeBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('bridge-theme', next); } catch (e) {}
    });
  }

  /* ---- フッター(最後にもう一度、地図を渡す) ---- */
  const footEl = document.querySelector('.site-footer');
  if (footEl) {
    const col = (c) =>
      '<div class="footer-col"><div class="h">' + c.h + '</div>' +
      c.links.map(l => '<a href="' + l.href + '"' + (l.ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + l.en + (l.ext ? ' ↗' : '') + '</a>').join('') +
      '</div>';
    footEl.innerHTML =
      '<div class="footer-grid">' +
        '<div><div class="footer-brand">' + MARK + '<span>BRIDGE<span class="tg">EXPAND CHOICES.</span></span></div>' +
        '<p class="footer-tagline">選択肢を増やし、人と社会の可能性を広げるプロジェクト。</p></div>' +
        FOOTER.map(col).join('') +
      '</div>' +
      '<div class="footer-base">' +
        '<span>© 2026 BRIDGE. All rights reserved.</span>' +
        '<span><a href="' + PRIVACY.href + '">' + PRIVACY.en + '</a></span>' +
      '</div>';
  }

  /* ---- 日本語の改行制御(BudouX)----
     word-break:auto-phrase はChrome限定のため、Safari等でも
     文節単位で折り返すよう、テキストに改行機会(ZWSP)を挿入する。 ---- */
  const BX_SELECTOR = 'h1,h2,h3,p,li,dd,figcaption,summary,q,blockquote,.eyebrow,.stmt,.pull,.hero-h,.hero-sub,.sec-h,.card-t,.path-t,.way-t,.story-t,.road-t,.tf-t,.tl-t,.mani-line,.mani-final,.closing-h,.princ-jp,.pj .t,.prod-name,.prod-jp,.j-t,.j-lead .j-ex,.proj-name,.drawer-item .t,.walk-card .t,.story-q,.belief-t,.story-after,.branch-cap,.founder-q,.info-row .v,.pub-t,.pub-m,.item-t,.item-for,.row-p,.pick .who,.pick .nm,.pick .d,.it-in a,.lp-sec th,.lp-sec td,.cmp-table th,.cmp-table td,.alert-body,.six-d,.six-foot,.toolbox-for,.topics .d,.lab-row .d,.guide-places strong';
  let bxParser = null;
  const applyBudoux = (root) => {
    if (!bxParser) return;
    (root || document).querySelectorAll(BX_SELECTOR).forEach(el => {
      if (el.dataset.bx || el.closest('.site-nav')) return;
      el.dataset.bx = '1';
      try { bxParser.applyToElement(el); } catch (e) {}
    });
  };
  const bxScript = document.createElement('script');
  bxScript.src = ROOT + 'shared/budoux-ja.min.js';
  bxScript.onload = () => {
    if (!window.budoux) return;
    bxParser = window.budoux.loadDefaultJapaneseParser();
    applyBudoux();
  };
  document.head.appendChild(bxScript);

  /* ---- 利用ログ(第12条・第15条の最小実装) ----
     この端末でどのページをいつ開いたかを localStorage に記録する。
     外部送信はしない。cockpit(運営の台帳)が「自分が最後に使った日」として読む。 ---- */
  try {
    const sc = document.currentScript || document.querySelector('script[src*="shared/bridge.js"]');
    const base = sc ? new URL(sc.src, location.href).pathname.replace(/shared\/bridge\.js.*$/, '') : '/';
    const rel = location.pathname.indexOf(base) === 0 ? location.pathname.slice(base.length) : location.pathname;
    let id = (rel.split('/')[0] || '').replace(/\.html?$/, '');
    if (!id || id === 'index') id = 'home';
    const KEY = 'bridge-usage';
    const log = JSON.parse(localStorage.getItem(KEY) || '{}');
    const today = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD(端末のローカル日付)
    if (log[id] !== today) { log[id] = today; localStorage.setItem(KEY, JSON.stringify(log)); }
  } catch (e) {}

  /* ---- 訪問者計測(GoatCounter。2026-08-09 から計測中) ----
     GOATCOUNTER_CODE はサイトコード。空文字にすると何も読み込まない=計測が止まる。手順と選定理由は docs/analytics.md。
     計測の中身や送り先を変えるときは、同じコミットで legal/site-privacy.html(公式サイトのポリシー)と
     legal/privacy.html(キャリアログの文書の BRIDGE 節)の計測の説明も直すこと(第32条)。 ---- */
  const GOATCOUNTER_CODE = 'wataru';
  if (GOATCOUNTER_CODE) {
    const gc = document.createElement('script');
    gc.dataset.goatcounter = 'https://' + GOATCOUNTER_CODE + '.goatcounter.com/count';
    gc.src = 'https://gc.zgo.at/count.js'; gc.async = true;
    /* count.js は URL の「?」以降をそのまま送る。送ってよいのは utm_source・utm_medium・utm_campaign
       (英数字と _ . -、64 字まで)だけなので、送る間だけ URL をその 3 つに絞り、すぐ元に戻す
       (2026-12-15。画面が読む URL は変えない)。そのために自動の送信を止め、読み込みの後に自分で送る。 */
    const UTM_OK = /^utm_(source|medium|campaign)=[A-Za-z0-9_.-]{1,64}$/;
    /* 絞れなかったときは送らない(失敗したら全部送る、にしない)。 */
    const withCleanQuery = (fn) => {
      const s = location.search;
      let orig = null;
      if (s) {
        const keep = s.slice(1).split('&').filter((p) => UTM_OK.test(p));
        const clean = keep.length ? '?' + keep.join('&') : '';
        if (clean !== s) {
          try { history.replaceState(history.state, '', location.pathname + clean + location.hash); }
          catch (e) { return undefined; }
          orig = location.pathname + s + location.hash;
        }
      }
      try { return fn(); }
      finally { if (orig !== null) { try { history.replaceState(history.state, '', orig); } catch (e) {} } }
    };
    /* 参照元も「?」と「#」より前だけを送る(サイト内の前のページの URL に付いていた文字列を送らないため)。 */
    const cleanReferrer = () => String(document.referrer || '').split(/[?#]/)[0];
    window.goatcounter = Object.assign(window.goatcounter || {}, { no_onload: true });
    gc.addEventListener('load', () => {
      const g = window.goatcounter;
      if (!g || typeof g.count !== 'function' || window.__bridgeNoCount) return;
      const raw = g.count;
      g.count = (vars) => {
        const v = Object.assign({}, vars || {});
        if (!v.referrer) v.referrer = cleanReferrer();
        return withCleanQuery(() => raw(v));
      };
      const first = () => { try { g.count(); } catch (e) {} };
      if (document.visibilityState === 'hidden') {
        const once = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', once); first(); };
        document.addEventListener('visibilitychange', once);
      } else first();
      try { if (typeof g.bind_events === 'function') g.bind_events(); } catch (e) {}
    });
    document.head.appendChild(gc);
  }
  /* ---- 操作の計測(GoatCounter のイベント。2026-11-03 の計測の便) ----
     ページを読まれた回数とは別に、決まった操作だけを名前で数える。送るのは名前(path)と題(title)だけで、
     回答・入力した文章・個人情報は送らない。count.js は非同期に読むので、まだ無いときは最大 10 秒だけ待ち、
     読めなければ捨てる(計測が止まっても操作は妨げない)。重複を避ける責任は呼ぶ側(1セッション1回など)。
     名前の一覧と読み方は docs/analytics.md。静的なリンクは data-goatcounter-click 属性で同じことができる。 ---- */
  const evQueue = [];
  let evTimer = null;
  const flushEvents = () => {
    while (evQueue.length) {
      const ev = evQueue.shift();
      try { window.goatcounter.count({ path: ev.path, title: ev.title, event: true }); } catch (e) {}
    }
  };
  const countEvent = (path, title) => {
    if (!GOATCOUNTER_CODE || !path) return;
    evQueue.push({ path: String(path), title: String(title || path) });
    if (window.goatcounter && typeof window.goatcounter.count === 'function') { flushEvents(); return; }
    if (evTimer) return;
    let tries = 0;
    evTimer = setInterval(() => {
      tries++;
      if (window.goatcounter && typeof window.goatcounter.count === 'function') { clearInterval(evTimer); evTimer = null; flushEvents(); }
      else if (tries >= 40) { clearInterval(evTimer); evTimer = null; evQueue.length = 0; }
    }, 250);
  };

  const ANALYTICS_ENDPOINT = '';
  if (ANALYTICS_ENDPOINT && navigator.sendBeacon) {
    try { navigator.sendBeacon(ANALYTICS_ENDPOINT, JSON.stringify({ p: location.pathname, r: document.referrer })); } catch (e) {}
  }

  /* ---- Reveal(共通) ---- */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('on'); io.unobserve(e.target); }
    }
  }, { threshold: 0, rootMargin: '0px 0px 10% 0px' }); // 画面に入る前に始め、読む位置では不透明に(2026-10-11。前は threshold .12・-8%)
  const observeAll = () => {
    document.querySelectorAll('[data-reveal]:not(.on)').forEach(el => io.observe(el));
    applyBudoux(); // 動的描画されたカード等にも文節改行を適用
  };
  observeAll();

  /* ---- Reel(映像の窓・共通。型は docs/design-system.md §4「映像」) ----
     版はテーマ(html の data-theme)× 画角(≤760px は tall=4:5)の4本から1本だけを、近づいてから読む(それまではポスターだけ)。
     画面に半分入ったら一度だけ再生(無音・ループなし)。画面外・非表示のタブで止め、戻ったら続きから。人が止めたら再開しない。
     動きを減らす設定では自動で再生せず、ポスターと再生ボタン。テーマ・画角が変わったら版を差し替え、再生位置と再生中かどうかを保つ。
     ページ内で同時に再生するのは1本だけ(designer 2026-10-09): 1本が再生を始めたら、ほかは画面外で止めたときと同じ扱いで止める。
     状態: 自動で一度だけ再生した(autoDone)/人が止めた(userPaused)/画面外・非表示・ほかの1本のために止めた(autoPaused) ---- */
  const reels = document.querySelectorAll('figure.reel[data-reel]');
  if (reels.length && 'IntersectionObserver' in window && window.matchMedia) {   // 古い環境ではネイティブの操作盤のまま
    const html = document.documentElement;
    const reduceQ = window.matchMedia('(prefers-reduced-motion: reduce)'), spQ = window.matchMedia('(max-width: 760px)');
    const name = () => (html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light') + '-' + (spQ.matches ? 'tall' : 'wide');
    const units = [];
    reels.forEach(fig => {
      const v = fig.querySelector('.reel-v'), btn = fig.querySelector('.motion-toggle');
      if (!v || !btn) return;
      fig.classList.add('reel-js');                      // 窓を JS ありの組み(≤760px は 4:5)にする
      const DIR = fig.getAttribute('data-reel');
      let near = false, inView = false, autoDone = false, userPaused = false, autoPaused = false, cur = '';

      // ネイティブの操作盤をしまい、自前のボタンを出す。<source> は外して、版を JS で選ぶ
      v.removeAttribute('controls');
      v.querySelectorAll('source').forEach(s => s.remove());
      btn.hidden = false;

      const label = () => {
        const playing = !v.paused && !v.ended;
        btn.setAttribute('aria-pressed', String(!playing));
        btn.setAttribute('aria-label', playing ? '映像を止める' : v.ended ? 'もう一度再生する' : '映像を再生する');
      };
      const play = () => { const p = v.play(); if (p && p.catch) p.catch(() => { label(); }); };
      const stop = () => { if (!v.paused && !v.ended) { autoPaused = true; v.pause(); } };   // 自動で止める(戻ったら続きから)
      // 版の差し替え(テーマ・画角が変わったとき)。再生位置と、再生中かどうかを保つ
      const pick = () => {
        const n = name();
        if (n === cur) return;
        const t = v.currentTime || 0, was = !v.paused && !v.ended, ended = v.ended;
        cur = n; v.poster = DIR + n + '.webp';
        if (!near) return;                                 // 近づくまで映像は読まない(ポスターだけ)
        v.src = DIR + n + '.mp4';
        if (t > 0) v.addEventListener('loadedmetadata', function f() { v.removeEventListener('loadedmetadata', f); v.currentTime = ended ? v.duration : t; }, { once: true });
        if (was) play();
      };
      const load = () => { if (near) return; near = true; cur = ''; pick(); v.preload = 'auto'; };
      const unit = { v, stop };
      units.push(unit);

      pick();
      new IntersectionObserver(es => { if (es[0].isIntersecting) load(); }, { rootMargin: '600px 0px' }).observe(v);
      new IntersectionObserver(es => {
        const r = es[0].intersectionRatio;
        if (r >= 0.5) {
          inView = true;
          if (document.hidden) return;
          if (!autoDone && !reduceQ.matches) { autoDone = true; load(); play(); }
          else if (autoPaused && !userPaused) { autoPaused = false; play(); }
        } else if (!es[0].isIntersecting) {
          inView = false;
          stop();
        }
      }, { threshold: [0, 0.5] }).observe(v);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
        else if (autoPaused && inView && !userPaused) { autoPaused = false; play(); }
      });
      btn.addEventListener('click', () => {
        load(); autoDone = true; autoPaused = false;
        if (!v.paused && !v.ended) { userPaused = true; v.pause(); }
        else { userPaused = false; if (v.ended) v.currentTime = 0; play(); }
      });
      v.addEventListener('play', () => { units.forEach(u => { if (u !== unit) u.stop(); }); });   // 同時に1本だけ
      ['play', 'pause', 'ended'].forEach(e => v.addEventListener(e, label));
      new MutationObserver(pick).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
      if (spQ.addEventListener) spQ.addEventListener('change', pick); else if (spQ.addListener) spQ.addListener(pick);
      label();
    });
  }

  /* ---- 町から来た人への戻り道(2026-11-01 社長 案 B「文脈を手渡す」。design-system §6 の4条件で共通に置く) ----
     町(town/hiraku.js)が、これを読むページ(下層・Compass・紹介 LP)へ移るときだけ、タブの中だけの sessionStorage へ
     { b: 建物, n: 建物名, t: 道具, d: 行き先, from: 町, at: 時刻, k: 入口('panel' = パネルの「質問に答える」) } を書く。外へは送らない。
     ここでは最初の1回だけ読んで消し(2回目からは覚えた値)、referrer が町・行き先がこのページ・60秒以内のときだけ返す。
     返す { b, t, k, label: 「町の{建物}へ戻る」(建物がなければ「町へ戻る」), href, go(e) }。着いたときの履歴に目印(bridgeTown)を付け、
     go は目印のある履歴にいるときだけ history.back()(来たときの建物がひらいた町へ)。ページ内リンクで履歴が進んだあとなどは、href へふつうに移る。
     文字は textContent で入れる。出す場所: 下層のパンくず(.page-hero .crumb)、紹介 LP の戻り道(PC は .nav-actions a.back、600px 以下は .lp-cta .sub の一覧への文字リンク)。Compass は app.js が自分で読む */
  const TOWN_KEY = 'bridge-town-from';
  let townMemo;
  function townReturn() {
    if (townMemo !== undefined) return townMemo;
    townMemo = null;
    let h = null, ref = null;
    try { h = JSON.parse(sessionStorage.getItem(TOWN_KEY) || 'null'); sessionStorage.removeItem(TOWN_KEY); } catch (e) { return null; }
    try { ref = document.referrer ? new URL(document.referrer) : null; } catch (e) {}
    if (!h || typeof h !== 'object' || !ref || ref.origin !== location.origin || ref.pathname !== h.from || h.d !== location.pathname) return null;
    const age = Date.now() - Number(h.at);
    if (!(age >= 0 && age < 60000)) return null;
    const b = h.b == null ? null : String(h.b), t = String(h.t || '');
    if ((b !== null && !/^[a-z]+$/.test(b)) || !/^[a-z0-9-]*$/.test(t)) return null;
    const n = b ? String(h.n || '').slice(0, 12) : '';
    if (b && !n) return null;
    const href = ROOT + 'index.html' + (b ? '#town/' + b + (t ? '/' + t : '') : '');
    townMemo = { b: b, t: t, k: String(h.k || ''), label: n ? '町の' + n + 'へ戻る' : '町へ戻る', href: href,
      go: function (e) { if (history.state && history.state.bridgeTown) { if (e) e.preventDefault(); history.back(); } } };
    return townMemo;
  }
  const townLink = (a, r) => {   // 既存のリンクを戻り道に読み替える(矢印は読み上げない)
    a.textContent = ''; const ar = document.createElement('span'); ar.setAttribute('aria-hidden', 'true'); ar.textContent = a.classList.contains('tx-link') ? '←' : '←\u00a0';   // .tx-link は gap で空く。ほかは詰めない空き(flex の中でも消えない)
    a.append(ar, r.label); a.href = r.href; a.removeAttribute('data-link'); a.addEventListener('click', r.go);
  };
  (function () {
    const crumb = document.querySelector('.page-hero .crumb'), back = document.querySelector('.nav-actions a.back'),
      sub = document.querySelector('.lp-cta .sub a[href$="products/index.html"]');
    if (!crumb && !back && !sub) return;
    const r = townReturn();
    if (!r) return;
    try { history.replaceState(Object.assign({}, history.state, { bridgeTown: 1 }), ''); } catch (e) {}   // 着いたときの履歴の目印(この1つ前が町)
    if (crumb) { const a = document.createElement('a'); a.className = 'tx-link'; townLink(a, r); crumb.textContent = ''; crumb.append(a); }   // パンくず(Home / このページ)を丸ごと、来た建物へ戻る1本に置き換える(Home=町を、具体的な建物にする)
    if (back) townLink(back, r);
    if (sub && window.matchMedia && matchMedia('(max-width:600px)').matches) townLink(sub, r);   // スマホで一覧へ戻る唯一の道(subpage.css)。PC は上の .back が受ける
  })();

  /* 町のトップなど、bridge.css を読まずにヘッダー・メニュー・フッターを自分の CSS で描くページへの口。
     NAV: 8つのうち CTA を除く7つ(primary はヘッダーに常時出すもの)。CTA: Contact。メニューは NAV.concat([CTA])。
     FOOTER: 4列 [{ h, links }]。PRIVACY: フッターの下の行。項目の形は上の link()。データの元は NAV・CTA・FOOTER の1か所 */
  window.BRIDGE = { ROOT: ROOT, MARK: MARK, observeReveal: observeAll, applyBudoux: applyBudoux, countEvent: countEvent,
    NAV: NAV.map(link), CTA: link(CTA), FOOTER: FOOTER, PRIVACY: PRIVACY, townReturn: townReturn };
  document.documentElement.classList.add('js-ready'); // 安全弁(bridge.css の rv-safe)を解除
})();
