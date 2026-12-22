/*
 * 外部の AI へ文章を送る前の確認(公開中の Web 版)。
 * 本体(_expo/…/entry-*.js)の送信は window.__sendWithConsent を呼ぶように書き換えてある。
 * このファイルが読めないと関数が無く、本体の送信は失敗する(何も送らない)。
 * 選ぶまで送らない。同意は保存しない。
 *
 * 注意: この公開版は v1.1.0(枝 claude/app-development-2jwqk1)相当で、master の mobile/ は 1.0.0 の古いソース。
 * mobile/ をそのまま書き出して daily-app/ を置き換えないこと(週間レビュー・ポートフォリオ・資産化分析の画面と記録が落ちる)。
 */
(function () {
  var open = false;
  var PURPOSE = {
    tasks: '文章をタスクに分ける',
    memo: 'メモを読みやすく整える',
    reflection: 'ふり返りを作る',
    career: '職務経歴などの下書きを作る',
    workstyle: '働き方タイプをまとめる',
    translate: '学習カードの訳と単語を作る',
    assetize: 'この記録から、実績・スキル・発信の候補を作る',
    weekly: '1週間の記録から、次にやることの提案を作る',
  };
  var LABEL = { dump: '書いた文章', today: '今日の日付', input: 'メモ', logsText: '仕事ログ', logText: '仕事ログ', digest: '1週間の記録', label: '作る文章の種類', profession: '職種', role: '立場', purpose: '使う目的', material: '記録の抜き出し', text: '変換する文章', lang: '訳す言語' };
  var LANG = { en: '英語', ko: '韓国語' };
  /* 本体が送る前に引くコイン。確認の途中で画面を閉じたら戻す */
  var COST = { tasks: 1, memo: 1, reflection: 2, career: 2, workstyle: 2, translate: 1, weekly: 1 };
  var COINS = 'bridge-daily:coins';

  /* 資産化分析は、ログの保存直後に本体が自分で呼ぶ。分析の 2 つのボタンを押したときだけ聞く */
  var pressed = 0;
  function mark(e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    for (var el = e.target, i = 0; el && el !== document.body && i < 4; el = el.parentElement, i++) {
      var t = (el.textContent || '').trim();
      if (t === '再分析する' || t === '資産化ポイントを分析する') { pressed = Date.now(); return; }
    }
  }
  document.addEventListener('click', mark, true);
  document.addEventListener('keydown', mark, true);

  function describe(input) {
    var out = [];
    (function walk(o) {
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (v && typeof v === 'object') walk(v);
        else if (String(v == null ? '' : v) !== '') out.push('【' + (LABEL[k] || k) + '】\n' + (k === 'lang' ? LANG[v] || v : v));
      });
    })(input);
    return out.join('\n\n');
  }

  function add(parent, tag, text, className) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    parent.appendChild(el);
    return el;
  }

  var CSS =
    '.sc,.sc-note{--sc-bg:#FBF3E8;--sc-ink:#3A2E28;--sc-sub:#6F625A;--sc-line:#EBDCC7;--sc-main:#A4521A;--sc-on:#FFFFFF;--sc-warn:#9E3D28}' +
    '.sc{box-sizing:border-box;width:min(620px,calc(100vw - 24px));max-height:calc(100vh - 24px);padding:16px;border:0;border-radius:18px;background:var(--sc-bg);color:var(--sc-ink);font:15px/1.7 sans-serif}' +
    '.sc[open]{display:flex;flex-direction:column;gap:8px}.sc::backdrop{background:rgba(20,41,61,.45)}' +
    '.sc h2{margin:0;font-size:18px}.sc p{margin:0}.sc .body{overflow:auto;min-height:40px;display:flex;flex-direction:column;gap:8px}' +
    '.sc pre{margin:0;padding:8px;border:1px solid var(--sc-line);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;flex:none}' +
    '.sc .warn{color:var(--sc-warn);font-size:14px;line-height:1.6}.sc .sub{color:var(--sc-sub);font-size:13px}.sc .actions{display:flex;flex-wrap:wrap;gap:8px}' +
    '.sc button{flex:1 1 180px;min-height:44px;border-radius:14px;border:1px solid var(--sc-line);background:var(--sc-bg);color:var(--sc-ink);font:inherit;font-weight:700;cursor:pointer}' +
    '.sc button.main{background:var(--sc-main);border-color:var(--sc-main);color:var(--sc-on)}' +
    '.sc-note{position:fixed;left:12px;right:12px;bottom:88px;z-index:100000;margin:auto;max-width:420px;padding:10px 14px;border-radius:12px;background:var(--sc-ink);color:var(--sc-on);font:14px/1.6 sans-serif;text-align:center}';

  var style = add(document.head, 'style', CSS);

  function note(text) {
    var old = document.querySelector('.sc-note');
    if (old) old.remove();
    var el = add(document.body, 'div', text || '送っていません。文章はこの端末に残っています', 'sc-note');
    el.setAttribute('role', 'status');
    setTimeout(function () { el.remove(); }, 6000);
  }

  function ask(body) {
    return new Promise(function (resolve) {
      open = true;
      var box = add(document.body, 'dialog', '', 'sc');
      box.setAttribute('aria-labelledby', 'sc-title');
      add(box, 'h2', '外部の AI に送りますか').id = 'sc-title';
      add(box, 'p', '患者さんや同僚の氏名、ID、生年月日など、人を特定できる内容が入っている場合は送らないでください。', 'warn');
      var main = add(box, 'div', '', 'body');
      add(main, 'p', '目的:' + (PURPOSE[body.kind] || '文章を作る'));
      add(main, 'p', '送り先:開発者のサーバー(Supabase)を通して Google の Gemini API');
      add(main, 'pre', describe(body.input));
      add(main, 'p', '送り先での保存の期間と学習への利用は、このアプリからは確かめられません。', 'sub');
      var actions = add(box, 'div', '', 'actions');
      var no = add(actions, 'button', '送らない', 'main');
      var yes = add(actions, 'button', 'この内容を送る');
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        open = false;
        window.removeEventListener('popstate', back);
        window.removeEventListener('pagehide', leave);
        box.close();
        box.remove();
        resolve(ok);
      }
      function back() { finish(false); }
      /* 送らずに再読み込み・タブを閉じたときは、本体が先に引いたコインを戻す */
      function leave() {
        if (done || !COST[body.kind]) return;
        try {
          var n = Number(localStorage.getItem(COINS));
          if (isFinite(n)) localStorage.setItem(COINS, String(n + COST[body.kind]));
        } catch (e) {}
        finish(false);
      }
      window.addEventListener('popstate', back);
      window.addEventListener('pagehide', leave);
      no.onclick = function () { finish(false); };
      yes.onclick = function () { finish(true); };
      box.addEventListener('cancel', function (e) { e.preventDefault(); finish(false); });
      box.showModal();
      no.focus();
    });
  }

  window.__sendWithConsent = function (url, options) {
    var body;
    try { body = JSON.parse(options.body); } catch (e) {}
    window.__consentDeclined = true;
    if (!body || typeof body.kind !== 'string' || !body.input || open) return Promise.reject(new TypeError('送信しません'));
    if (body.kind === 'assetize') {
      var byHand = Date.now() - pressed < 5000;
      pressed = 0;
      if (!byHand) return Promise.reject(new TypeError('自動では送りません'));
    }
    return ask(body).then(function (ok) {
      if (!ok) {
        note();
        throw new TypeError('送信しませんでした');
      }
      window.__consentDeclined = false;
      /* 本体の知らせは Web では出ないので、失敗はここで伝える */
      var failed = 'AI の結果を受け取れませんでした。時間をおいて、もう一度お試しください';
      return window.fetch(url, options).then(function (res) {
        if (!res.ok) note(failed);
        return res;
      }, function (e) {
        note(failed);
        throw e;
      });
    });
  };
})();
