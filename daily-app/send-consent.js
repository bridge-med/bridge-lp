/*
 * 外部の AI へ文章を送る前の確認(公開中の Web 版だけに効く後付け)。
 * 画面の本体は作り直していない(接続先の設定がリポジトリに無く、作り直すと AI の機能が止まるため)。
 * mobile/ から作り直すときは、本体に同じ確認が入っているので、このファイルと読み込みの行は消す。
 * 選ぶまで何も送らない。同意は保存しない。
 */
(function () {
  var send = window.fetch;
  if (!send) return;
  var open = false;
  var PURPOSE = { tasks: '文章をタスクに分ける', memo: 'メモを読みやすく整える', reflection: 'ふり返りを作る', career: '職務経歴などの下書きを作る', workstyle: '働き方タイプをまとめる', translate: '学習カードの訳と単語を作る' };
  var LABEL = { dump: '書いた文章', today: '今日の日付', input: 'メモ', logsText: '仕事ログ', label: '作る文章の種類', profession: '職種', role: '立場', purpose: '使う目的', material: '記録の抜き出し', text: '変換する文章', lang: '訳す言語' };

  /* 外の AI に向けた送信だけを拾う */
  function payload(url, options) {
    if (!options || String(options.method || '').toUpperCase() !== 'POST' || typeof options.body !== 'string') return null;
    var to;
    try { to = new URL(typeof url === 'string' ? url : url.url, location.href); } catch (e) { return null; }
    if (to.origin === location.origin) return null;
    try {
      var body = JSON.parse(options.body);
      if (body && typeof body.kind === 'string' && body.input && typeof body.input === 'object') return body;
    } catch (e) {}
    return /\/functions\/v1\/ai$/.test(to.pathname) ? { kind: '', input: { text: options.body } } : null;
  }

  function describe(input) {
    var out = [];
    (function walk(o) {
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (v && typeof v === 'object') walk(v);
        else if (String(v == null ? '' : v) !== '') out.push('【' + (LABEL[k] || k) + '】\n' + v);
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
    '.sc{--sc-bg:#FBF3E8;--sc-ink:#3A2E28;--sc-sub:#6F625A;--sc-line:#EBDCC7;--sc-main:#A4521A;--sc-on:#FFFFFF;--sc-warn:#9E3D28;' +
    'box-sizing:border-box;width:min(620px,calc(100vw - 24px));max-height:calc(100vh - 24px);padding:16px;border:0;border-radius:18px;background:var(--sc-bg);color:var(--sc-ink);font:15px/1.7 sans-serif}' +
    '.sc[open]{display:flex;flex-direction:column;gap:8px}.sc::backdrop{background:rgba(20,41,61,.45)}' +
    '.sc h2{margin:0;font-size:18px}.sc p{margin:0}.sc .body{overflow:auto;min-height:60px;display:flex;flex-direction:column;gap:8px}' +
    '.sc pre{margin:0;padding:8px;border:1px solid var(--sc-line);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;flex:none}' +
    '.sc .warn{color:var(--sc-warn)}.sc .sub{color:var(--sc-sub);font-size:13px}.sc .actions{display:flex;flex-wrap:wrap;gap:8px}' +
    '.sc button{flex:1 1 180px;min-height:48px;border-radius:14px;border:1px solid var(--sc-line);background:var(--sc-bg);color:var(--sc-ink);font:inherit;font-weight:700;cursor:pointer}' +
    '.sc button.main{background:var(--sc-main);border-color:var(--sc-main);color:var(--sc-on)}';

  function ask(body) {
    return new Promise(function (resolve) {
      open = true;
      var style = add(document.head, 'style', CSS);
      var box = add(document.body, 'dialog', '', 'sc');
      box.setAttribute('aria-labelledby', 'sc-title');
      add(box, 'h2', '外部の AI に送りますか').id = 'sc-title';
      var main = add(box, 'div', '', 'body');
      add(main, 'p', '目的:' + (PURPOSE[body.kind] || '文章を作る'));
      add(main, 'p', '送り先:開発者のサーバー(Supabase)を通して Google の Gemini API');
      add(main, 'pre', describe(body.input));
      add(main, 'p', '患者さんや同僚の氏名、ID、生年月日など、人を特定できる内容が入っている場合は送らないでください。', 'warn');
      add(main, 'p', '送り先での保存の期間と学習への利用は、このアプリからは確かめられません。', 'sub');
      var actions = add(box, 'div', '', 'actions');
      var no = add(actions, 'button', '送らない', 'main');
      var yes = add(actions, 'button', 'この内容を送る');
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        open = false;
        box.close();
        box.remove();
        style.remove();
        resolve(ok);
      }
      no.onclick = function () { finish(false); };
      yes.onclick = function () { finish(true); };
      box.addEventListener('cancel', function (e) { e.preventDefault(); finish(false); });
      box.showModal();
      no.focus();
    });
  }

  window.fetch = function (url, options) {
    var body = payload(url, options);
    if (!body) return send.apply(this, arguments);
    var self = this;
    var args = arguments;
    if (open) return Promise.reject(new TypeError('送信の確認中です'));
    return ask(body).then(function (ok) {
      if (!ok) throw new TypeError('送信しませんでした');
      return send.apply(self, args);
    });
  };
})();
