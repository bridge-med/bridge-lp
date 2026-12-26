/*
 * キャリアログ(公開中の Web 版)で、外へ送る前に確認する関門。
 * あわせて、Web では黙って何も起きなかった知らせ・書き出し・全削除を動くようにする。
 *
 * 守ること
 *  - 送る文と送り先を見せ、「この内容を送る」が選ばれたときだけ送る。同意は保存せず、毎回聞く
 *  - 見せた文と送る文は同じもの。見せた送り先のほかへは送らない
 *  - このファイルが読めないと関数が無く、本体は送れない
 *
 * 本体(_expo/static/js/web/entry-*.js)は v1.1.0 の書き出しで、手では直さない。
 * 本体の差し替えと版の印は mobile/scripts/patch-web-build.mjs が付ける。このファイルを直したら --write で走らせる。
 */
(function () {
  'use strict';

  /*
   * true の間は、外部の AI を使わない。確認も出さず、何も送らない(2026-12-23 からの初期値)。
   * サーバーの側の守り(使う人の確認と、回数の上限)を足すまで false にしない。
   * 変えたら mobile/scripts/patch-web-build.mjs --write で作り直す。ボタンの「停止中」の札も一緒に変わる
   */
  var AI_OFF = true;

  var WAIT = 90000; // 返事を待つ長さ(ミリ秒)
  var POLICY = '/bridge-lp/legal/privacy.html';
  var PREFIX = 'bridge-daily:';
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

  /* 使える返事か。使えない返事を成功にすると、コインだけ減り、前の分析が空で上書きされる */
  function filled(v) { return typeof v === 'string' && v.trim() !== ''; }
  function someFilled(v) { return !!v && typeof v === 'object' && Object.keys(v).some(function (k) { return filled(v[k]); }); }
  var USABLE = {
    tasks: function (d) { return Array.isArray(d.tasks); },
    memo: function (d) { return filled(d.text); },
    career: function (d) { return filled(d.text); },
    workstyle: function (d) { return filled(d.text); },
    reflection: function (d) { return someFilled(d.content); },
    translate: function (d) { return filled(d.translation); },
    assetize: function (d) { return !!d.analysis && (filled(d.analysis.achievement) || someFilled(d.analysis.star)); },
    weekly: function (d) { return Array.isArray(d.suggestions) && d.suggestions.some(filled); },
  };

  var FAILED = 'AI の結果を受け取れませんでした。時間をおいて、もう一度お試しください';
  var KEPT = '送っていません。文章はこの端末に残っています';
  var OFF = 'いまは AI の機能を止めています。外へは何も送っていません。書いた内容は、この端末に残っています';
  var OFF_LOCAL = 'いまは AI の機能を止めています。外へは何も送らず、端末の中の簡単な分析だけを使います';
  /* 本体が AI の失敗で出す知らせ。理由は関門が先に伝えるので、重ねて出さない */
  var AI_FAILED = ['生成に失敗', '分析に失敗', '分析に失敗しました', '変換に失敗', '整理に失敗'];
  var quietUntil = 0;
  var asking = false;

  var CSS =
    '.sc,.sc-note{--sc-bg:#FBF3E8;--sc-ink:#3A2E28;--sc-sub:#6F625A;--sc-line:#EBDCC7;--sc-main:#A4521A;--sc-on:#FFFFFF;--sc-warn:#9E3D28}' +
    '.sc{box-sizing:border-box;width:min(620px,calc(100vw - 24px));max-height:calc(100vh - 24px);padding:16px;border:0;border-radius:18px;background:var(--sc-bg);color:var(--sc-ink);font:15px/1.7 sans-serif}' +
    '.sc[open]{display:flex;flex-direction:column;gap:8px}.sc::backdrop{background:rgba(20,41,61,.45)}.sc.small{width:min(420px,calc(100vw - 24px))}' +
    '.sc h2{margin:0;font-size:18px}.sc p{margin:0;white-space:pre-line}.sc .body{overflow:auto;min-height:40px;display:flex;flex-direction:column;gap:8px}' +
    '.sc pre{margin:0;padding:8px;border:1px solid var(--sc-line);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;flex:none}' +
    '.sc .warn{color:var(--sc-warn);font-size:14px;line-height:1.6}.sc .sub{color:var(--sc-sub);font-size:13px}.sc a{color:var(--sc-main)}' +
    '.sc .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}' +
    '.sc button{flex:1 1 180px;min-height:44px;border-radius:14px;border:1px solid var(--sc-line);background:var(--sc-bg);color:var(--sc-ink);font:inherit;font-weight:700;cursor:pointer}.sc.small button{flex-basis:120px}' +
    '.sc button.main{background:var(--sc-main);border-color:var(--sc-main);color:var(--sc-on)}.sc button.danger{color:var(--sc-warn);border-color:var(--sc-warn)}' +
    '.sc-note{position:fixed;left:12px;right:12px;bottom:88px;z-index:100000;margin:auto;max-width:420px;padding:10px 14px;border-radius:12px;background:var(--sc-ink);color:var(--sc-on);font:14px/1.6 sans-serif;text-align:center}';

  function add(parent, tag, text, className) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    parent.appendChild(el);
    return el;
  }
  add(document.head, 'style', CSS);

  function note(text) {
    var old = document.querySelector('.sc-note');
    if (old) old.remove();
    var el = add(document.body, 'div', text, 'sc-note');
    el.setAttribute('role', 'status');
    setTimeout(function () { el.remove(); }, 6000);
  }

  /* 選ばれたボタンの番号を onClose へ渡す。Escape と「戻る」は -1 */
  var serial = 0;
  function modal(title, className, fill, buttons, onClose) {
    var box = add(document.body, 'dialog', '', className);
    var id = 'sc-title-' + (serial += 1);
    box.setAttribute('aria-labelledby', id);
    add(box, 'h2', title).id = id;
    fill(box);
    var actions = add(box, 'div', '', 'actions');
    var done = false;
    function finish(i) {
      if (done) return;
      done = true;
      box.close();
      box.remove();
      onClose(i);
    }
    var first = null;
    buttons.forEach(function (b, i) {
      var el = add(actions, 'button', b.text, b.look);
      el.onclick = function () { finish(i); };
      if (b.focus || !first) first = el;
    });
    box.addEventListener('cancel', function (e) { e.preventDefault(); finish(-1); });
    box.showModal();
    first.focus();
    return finish;
  }

  /* 下の画面(メモなど)は Escape を離した瞬間に自分も閉じ、書いた文が消える。確認を閉じた Escape はここで止める */
  var escaped = false;
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.querySelector('dialog.sc[open]')) escaped = true;
  }, true);
  window.addEventListener('keyup', function (e) {
    if (e.key !== 'Escape' || !escaped) return;
    escaped = false;
    e.stopImmediatePropagation();
  }, true);

  /* 資産化分析は、ログの保存直後に本体が自分で呼ぶ。分析の 2 つのボタンを押したときだけ聞く */
  var pressed = 0;
  function mark(e) {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    for (var el = e.target, i = 0; el && el !== document.body && i < 4; el = el.parentElement, i++) {
      var t = (el.textContent || '').trim();
      if (/^(再分析する(（AI は停止中）)?|資産化ポイントを分析する)$/.test(t)) { pressed = Date.now(); return; }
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

  function ask(body) {
    return new Promise(function (resolve) {
      asking = true;
      var finish = modal('外部の AI に送りますか', 'sc', function (box) {
        add(box, 'p', '患者さんや同僚の氏名、ID、生年月日など、人を特定できる内容が入っている場合は送らないでください。', 'warn');
        var main = add(box, 'div', '', 'body');
        add(main, 'p', '目的:' + PURPOSE[body.kind]);
        add(main, 'p', '送り先:開発者のサーバー(Supabase)を通して Google の Gemini API');
        add(main, 'pre', describe(body.input));
        var about = add(main, 'p', '送り先での保存の期間と学習への利用は、このアプリからは確かめられません。', 'sub');
        var link = add(about, 'a', 'プライバシーポリシー');
        link.href = POLICY;
        link.target = '_blank';
        link.rel = 'noopener';
      }, [{ text: '送らない', look: 'main', focus: true }, { text: 'この内容を送る' }], function (i) {
        asking = false;
        window.removeEventListener('popstate', back);
        window.removeEventListener('pagehide', leave);
        resolve(i === 1);
      });
      function back() { finish(-1); }
      function repay(n) {
        try {
          var now = Number(localStorage.getItem(PREFIX + 'coins'));
          if (n && isFinite(now)) localStorage.setItem(PREFIX + 'coins', String(now + n));
        } catch (e) {}
      }
      /* 送らずに再読み込み・タブを閉じたときは、本体が先に引いたコインを、ここで戻す。
         「戻る」「進む」でこの画面がそのまま戻ってきたら、取り消してから本体に知らせる(本体も戻すので、二重に増える) */
      function leave() {
        repay(COST[body.kind]);
        window.addEventListener('pageshow', function () {
          repay(-COST[body.kind]);
          finish(-1);
        }, { once: true });
      }
      window.addEventListener('popstate', back);
      window.addEventListener('pagehide', leave);
    });
  }

  /* 送らなかった・受け取れなかったときの形。本体はこの文(notice)をそのまま画面に出す */
  function refuse(notice, silent) {
    quietUntil = Date.now() + 1000;
    if (!silent) note(notice);
    var e = new TypeError(notice);
    e.notice = notice;
    return e;
  }

  function isServer(url) {
    try {
      var u = new URL(url);
      return u.protocol === 'https:' && /\.supabase\.co$/.test(u.host) && u.pathname === '/functions/v1/ai' && !u.search;
    } catch (e) { return false; }
  }

  window.__sendWithConsent = async function (url, options) {
    var raw = options && options.body;
    var body;
    try { body = JSON.parse(raw); } catch (e) {}
    window.__consentDeclined = true;
    if (asking) throw refuse('確認の画面が開いています', true);
    if (body && body.kind === 'assetize') {
      var byHand = Date.now() - pressed < 5000;
      pressed = 0;
      if (!byHand) throw refuse('自動では送りません', true);
    }
    var inline = !!body && body.kind === 'tasks'; // タスクの画面は、理由を画面の中に出す。下の知らせを重ねない
    if (AI_OFF) {
      window.__consentDeclined = false; // 端末の中の簡単な分析は、やり直せるようにする
      throw refuse(body && body.kind === 'assetize' ? OFF_LOCAL : OFF, inline);
    }
    /* 何のために何を送るかを説明できない要求と、見せる送り先と違う要求は送らない */
    if (!body || !body.input || !PURPOSE[body.kind] || !isServer(url)) throw refuse(KEPT, inline);
    if (!(await ask(body))) throw refuse(KEPT, inline);
    window.__consentDeclined = false;
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, WAIT);
    try {
      var res = await window.fetch(url, { method: 'POST', headers: options.headers, body: raw, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: stop.signal });
      var data = res.ok ? await res.clone().json() : null;
      if (!data || !USABLE[body.kind](data)) throw new Error('使えない返事');
      return res;
    } catch (e) {
      throw refuse(FAILED, inline);
    } finally {
      clearTimeout(timer);
    }
  };

  /* 本体の知らせ(React Native の Alert)は Web では何もしない。確認と結果を出す */
  window.__appAlert = function (title, message, buttons) {
    if (AI_FAILED.indexOf(title) >= 0 && Date.now() < quietUntil) return;
    if (/を保存できませんでした$/.test(title)) quietUntil = Date.now() + 1000; // 理由はこの知らせで伝わる。本体が続けて出す「分析に失敗しました」を重ねない
    if (AI_OFF && title === 'コインが足りません') { note(OFF); return; } // コインがあっても使えない。増やしてもらわない
    var list = buttons && buttons.length ? buttons : [{ text: '閉じる', style: 'cancel' }];
    modal(title, 'sc small', function (box) { if (message) add(box, 'p', message); }, list.map(function (b) {
      return { text: b.text, look: b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? '' : 'main', focus: b.style === 'cancel' };
    }), function (i) {
      if (i >= 0 && list[i].onPress) list[i].onPress();
    });
  };

  /* 共有の機能が無いブラウザ。バックアップはファイルに、文章はコピーにする */
  window.__shareFallback = async function (content) {
    var text = content.message || '';
    if (/バックアップ/.test(content.title || '')) {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      var a = add(document.body, 'a');
      a.href = url;
      a.download = 'careerlog-backup-' + new Date().toLocaleDateString('sv-SE') + '.json';
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      note('バックアップのファイルを書き出しました。保存された場所を確かめてください');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      note('文章をコピーしました');
    } catch (e) {
      modal('コピーできませんでした', 'sc', function (box) {
        add(box, 'p', '下の文章を選んで、コピーしてください。');
        add(add(box, 'div', '', 'body'), 'pre', text);
      }, [{ text: '閉じる' }], function () {});
    }
  };

  /* 「全データを削除」。記録のほか、プロフィール・分析の文・学習の進み・AI の提案など、このアプリが端末に置いたものを全部消す */
  window.__wipe = async function (clearAll) {
    try {
      await clearAll();
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PREFIX) === 0) localStorage.removeItem(k); });
    } catch (e) {
      window.__appAlert('削除できませんでした', '消えていない記録が残っています。ブラウザの設定を確かめて、もう一度お試しください。');
      return;
    }
    location.reload(); // 画面の中に残っている古い値を捨てる
  };
  /* 別のタブで全部消したら、このタブの古い内容も捨てる(次の操作で書き戻さないように) */
  window.addEventListener('storage', function (e) {
    if (e.newValue === null && (e.key === null || e.key === PREFIX + 'prefs')) location.reload();
  });
})();
