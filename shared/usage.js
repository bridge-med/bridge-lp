/* ================================================================
   BRIDGE Usage Log v1.0 — 利用ログ単機能版
   bridge.js(サイト共通基盤)を読まないプロダクトページ用。
   この端末でいつ開いたかを localStorage に記録するだけ。外部送信なし。
   cockpit(運営の台帳)が「自分が最後に使った日」として読む。
   使い方: <script src="../shared/usage.js" defer></script>
   ================================================================ */
(function () {
  'use strict';
  try {
    var sc = document.currentScript || document.querySelector('script[src*="shared/usage.js"]');
    var base = sc ? new URL(sc.src, location.href).pathname.replace(/shared\/usage\.js.*$/, '') : '/';
    var rel = location.pathname.indexOf(base) === 0 ? location.pathname.slice(base.length) : location.pathname;
    var id = (rel.split('/')[0] || '').replace(/\.html?$/, '');
    if (!id || id === 'index') id = 'home';
    var KEY = 'bridge-usage';
    var log = JSON.parse(localStorage.getItem(KEY) || '{}');
    var today = new Date().toLocaleDateString('sv-SE');
    if (log[id] !== today) { log[id] = today; localStorage.setItem(KEY, JSON.stringify(log)); }
  } catch (e) {}

  /* ---- 訪問者計測 — bridge.js と同じ規約。
     GOATCOUNTER_CODE を入れるときは bridge.js 側と同じ値にすること(docs/analytics.md) ---- */
  try {
    var GOATCOUNTER_CODE = 'wataru';
    if (GOATCOUNTER_CODE) {
      var gc = document.createElement('script');
      gc.setAttribute('data-goatcounter', 'https://' + GOATCOUNTER_CODE + '.goatcounter.com/count');
      gc.src = 'https://gc.zgo.at/count.js'; gc.async = true;
      /* bridge.js と同じ決まり(2026-12-15): count.js は URL の「?」以降と参照元をそのまま送るので、
         送る間だけ URL を utm_source・utm_medium・utm_campaign(英数字と _ . -、64 字まで)に絞ってすぐ戻し、
         参照元は「?」「#」より前だけにする。絞れなかったときは送らない。 */
      var UTM_OK = /^utm_(source|medium|campaign)=[A-Za-z0-9_.-]{1,64}$/;
      var withCleanQuery = function (fn) {
        var s = location.search, orig = null;
        if (s) {
          var keep = s.slice(1).split('&').filter(function (p) { return UTM_OK.test(p); });
          var clean = keep.length ? '?' + keep.join('&') : '';
          if (clean !== s) {
            try { history.replaceState(history.state, '', location.pathname + clean + location.hash); }
            catch (e) { return undefined; }
            orig = location.pathname + s + location.hash;
          }
        }
        try { return fn(); }
        finally { if (orig !== null) { try { history.replaceState(history.state, '', orig); } catch (e) {} } }
      };
      var cleanReferrer = function () { return String(document.referrer || '').split(/[?#]/)[0]; };
      var cfg = window.goatcounter || {};
      cfg.no_onload = true;
      window.goatcounter = cfg;
      gc.addEventListener('load', function () {
        var g = window.goatcounter;
        if (!g || typeof g.count !== 'function' || window.__bridgeNoCount) return;
        var raw = g.count;
        g.count = function (vars) {
          var v = {}, k;
          for (k in (vars || {})) v[k] = vars[k];
          if (!v.referrer) v.referrer = cleanReferrer();
          return withCleanQuery(function () { return raw(v); });
        };
        var first = function () { try { g.count(); } catch (e) {} };
        if (document.visibilityState === 'hidden') {
          var once = function () { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', once); first(); };
          document.addEventListener('visibilitychange', once);
        } else first();
        try { if (!g.no_events && typeof g.bind_events === 'function') g.bind_events(); } catch (e) {}
      });
      document.head.appendChild(gc);
    }
  } catch (e) {}
})();
