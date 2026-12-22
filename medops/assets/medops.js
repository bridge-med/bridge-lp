/* ================================================================
   医療管理実務ライブラリ — ランタイム v1.0
   ページ本体は scripts/medops/build.mjs が静的生成する。
   このファイルはページ共通の操作だけ:
   テーマ / ドロワー / 検索と絞り込み / 購入モック / 端末内の記録
   書式の記入・保存・持ち出しは sheet.mjs
   ================================================================ */
import { rankOf, matches, norm } from './sheet-core.mjs';

(function () {
  'use strict';

  /* ---- 計測 ----
     ページの閲覧は shared/usage.js が GoatCounter へ送る(2026-12-10 から)。
     track() は端末の中の window._moEvents に積むだけで、外へは送らない(検索語・絞り込みを含むため)。
     外へ送る操作は、HTML に data-goatcounter-click で書いた固定の名前だけ(無料テンプレートの取得・関連する道具。
     count.js が押した数を数える。2026-12-15 から)。この JS は名前を組み立てず、入力・検索語を外へ送らない。
     操作を足すときは、docs/analytics.md の規則と medops/legal/privacy.html の改定が先(第32条)。 ---- */
  window._moEvents = window._moEvents || [];
  const track = (name, params) => { window._moEvents.push({ name, params: params || {}, t: Date.now() }); };
  window.moTrack = track;

  /* ---- テーマ(BRIDGE本体と同じキーで永続化) ---- */
  const themeBtn = document.getElementById('moTheme');
  if (themeBtn) themeBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bridge-theme', next); } catch (e) {}
  });

  /* ---- モバイルドロワー ---- */
  const burger = document.getElementById('moBurger');
  const menu = (open) => {
    document.body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
  };
  if (burger) {
    burger.addEventListener('click', () => menu(!document.body.classList.contains('menu-open')));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('menu-open')) { menu(false); burger.focus(); }
    });
  }

  /* ---- 検索フォーム(action先は静的HTML側。ここでは計測のみ) ---- */
  document.querySelectorAll('form[data-search]').forEach((f) => {
    f.addEventListener('submit', () => {
      const q = (f.querySelector('input[name="q"]') || {}).value || '';
      if (q.trim()) track('search', { q: q.trim() });
    });
  });

  /* ---- 購入モック(決済未実装であることを正直に伝える) ---- */
  const dialog = document.getElementById('buyDialog');
  if (dialog) {
    document.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        track('purchase_click', { id: btn.dataset.buy });
        dialog.showModal();
      });
    });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    const closeBtn = dialog.querySelector('[data-close]');
    if (closeBtn) closeBtn.addEventListener('click', () => dialog.close());
  }

  /* ---- 書式の一覧: 言葉・用事・使う人で絞る。言葉は記事にも当てる ---- */
  const list = document.getElementById('tplList');
  if (list) {
    const $ = (id) => document.getElementById(id);
    const tpls = Array.from(list.children);
    const arts = Array.from($('artList2').children);
    const q = $('fQ'); const dom = $('fDom'); const role = $('fRole');
    /* ?cat= ?free= は、以前に配ったリンクの受け口。画面の選択肢にはない */
    const params = new URLSearchParams(typeof window.__bridgeQuery === 'string' ? window.__bridgeQuery : location.search);
    let cat = params.get('cat') || ''; let free = params.get('free') === '1';
    if (cat && !tpls.concat(arts).some((c) => c.dataset.cat === cat)) cat = '';
    /* 言葉で探したときは、名前 → 用事・説明 → 中の項目 の順に置く(同じ順位は用事の順のまま) */
    const found = new Map();
    const rank = (word) => {
      tpls.forEach((c) => {
        const r = rankOf({ title: c.querySelector('.t').textContent, text: c.dataset.text, items: (c.dataset.items || '').split('|') }, word);
        found.set(c, r.rank);
        const h = c.querySelector('.hit'); h.textContent = r.hit ? `中の項目: ${r.hit}` : ''; h.hidden = !r.hit;
      });
      tpls.map((c, n) => [found.get(c), n, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach((x) => list.appendChild(x[2]));
    };
    const show = (cards, test) => cards.filter((c) => { const ok = test(c); c.hidden = !ok; return ok; }).length;
    const apply = () => {
      const word = norm(q.value);
      rank(word);
      const nt = show(tpls, (c) => (!cat || c.dataset.cat === cat) && (!free || c.dataset.free === '1')
        && (!dom.value || c.dataset.dom.split(' ').includes(dom.value))
        && (!role.value || c.dataset.roles.split(' ').includes(role.value)) && found.get(c) >= 0);
      /* 記事には用事・使う人の印がないので、それで絞ったときは出さない */
      const na = show(arts, (c) => !dom.value && !role.value && (!cat || c.dataset.cat === cat) && matches(c.dataset.text, word));
      $('tplSec').hidden = !nt; $('artSec').hidden = !na; $('fEmpty').hidden = nt + na > 0;
      $('fCount').textContent = `書式 ${nt}件${na ? `、記事 ${na}件` : ''}`;
      $('fReset').hidden = !(word || dom.value || role.value || cat || free);
      if (word && !(nt + na)) track('search_empty', { q: word });
    };
    [q, dom, role].forEach((n) => n.addEventListener('input', apply));
    $('fReset').addEventListener('click', () => { q.value = ''; dom.value = ''; role.value = ''; cat = ''; free = false; apply(); q.focus(); });
    q.value = (params.get('q') || '').trim();
    apply();
  }

  /* ---- 記事一覧のカテゴリ絞り込み ---- */
  const artList = document.getElementById('artList');
  if (artList) {
    const cards = Array.from(artList.querySelectorAll('[data-cat]'));
    document.querySelectorAll('.fchip[data-acat]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const v = chip.dataset.acat;
        document.querySelectorAll('.fchip[data-acat]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        cards.forEach((c) => { const ok = v === 'all' || c.dataset.cat === v; c.hidden = !ok; });
      });
    });
  }

  /* ---- ページ閲覧の計測 ---- */
  const pv = document.body.dataset.event;
  if (pv) track(pv, { path: location.pathname });
})();
