/* =========================================================================
 * 本部長の巡回手帖 — app.js
 * 画面の描画と操作。集計は logic.js(RN)、保存は store.js を通す。
 * 画面(ハッシュ): #/ 拠点 ・ #/f/<id> 拠点の手帖 ・ #/f/<id>/agenda 訪問前の議題 ・
 *                 #/follow 期限 ・ #/good 好事例 ・ #/report 報告 ・ #/data データ
 * 利用者の入力は、必ず esc() を通して描く。
 * ========================================================================= */
(function () {
  'use strict';

  var storage;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var store = window.createStore(storage || { getItem: function () { return null; }, setItem: function () { throw new Error('no storage'); }, removeItem: function () {} });

  var app = document.getElementById('app');
  var noticeEl = document.getElementById('notice');
  var toastEl = document.getElementById('toast');
  var toastTimer;

  var ui = {
    route: null,
    draft: {},        // 拠点ごとの書きかけ
    editing: null,    // 直している記録の id
    logging: null,    // 経過を書いている宿題の id
    addingFacility: false,
    editingFacility: false,
    owner: '',        // 期限画面の絞り込み
    report: null,     // { preset, from, to, ids: null|[], notes }
    pending: null,    // 読み込み待ちのファイル
    stale: false      // 別のタブの変更を、入力が終わるまで画面に出していない
  };

  // 書きかけは、再読み込みやスマートフォンがタブを閉じ直したときのために控える(タブを閉じると消える)
  var DRAFT = 'round-note:draft';
  // 書きかけは、入れ物の形のものだけを拾う(壊れた控えで画面が止まらないように)
  var box = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  try {
    var kept = JSON.parse(sessionStorage.getItem(DRAFT));
    if (box(kept)) Object.keys(kept).forEach(function (k) { if (box(kept[k])) ui.draft[k] = kept[k]; });
  } catch (e) {}
  function keepDraft() {
    try { sessionStorage.setItem(DRAFT, JSON.stringify(ui.draft)); } catch (e) {}
  }

  // ---- ユーティリティ ------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || app).querySelector(sel); }
  function D() { return store.data; }
  function today() { return store.today(); }
  function lab(d) { return RN.label(d, today()); }
  function fac(id) { return D().facilities.filter(function (f) { return f.id === id; })[0] || null; }
  function item(id) { return D().items.filter(function (i) { return i.id === id; })[0] || null; }
  function ago(d) {
    var n = RN.daysBetween(d, today());
    return n === 0 ? '今日' : n === 1 ? '昨日' : n + '日前';
  }
  function opt(value, label, current) {
    return '<option value="' + esc(value) + '"' + (value === current ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  function radio(name, value, label, current) {
    return '<label class="seg-btn"><input type="radio" name="' + name + '" value="' + value + '"' +
      (value === current ? ' checked' : '') + '><span>' + label + '</span></label>';
  }
  function btn(action, label, cls, attrs) {
    return '<button type="button" class="' + (cls || 'link') + '" data-action="' + action + '"' + (attrs || '') + '>' + label + '</button>';
  }
  function idAttr(id) { return ' data-id="' + esc(id) + '"'; }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }

  /** 保存できなかった操作。入力は残し、書いた欄のそばにも出す */
  function failed(form) {
    renderNotice();
    toast('保存できませんでした。画面上の注意を確認してください');
    if (form && !form.querySelector('.form-error')) {
      var ta = form.querySelector('textarea');
      form.insertAdjacentHTML('beforeend', '<p class="form-error" role="alert">保存できませんでした。閉じる前にコピーしてください。空き容量を確かめて、もう一度押すと保存します。' +
        (ta || form.querySelector('[name="name"], [name="text"]') ? btn('copy-input', 'この文をコピー') : '') + '</p>');
      // 写す前に全文が見えるように欄を広げる
      if (ta) ta.style.height = Math.min(ta.scrollHeight + 2, 240) + 'px';
    }
  }

  /** 保存できた操作の知らせ。失敗は failed() か、各操作の失敗の文で出す */
  function done(msg) {
    renderNotice();
    toast(msg);
  }

  function copyText(text, doneMsg) {
    function legacy() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.className = 'offscreen';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      toast(ok ? doneMsg : 'コピーできませんでした。画面の文章を選んでコピーしてください');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(doneMsg); }, legacy);
    } else legacy();
  }

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function fileName(ext) { return (store.sample ? 'junkai-mihon-' : 'junkai-') + today() + ext; }

  // ---- 共通の部品 ------------------------------------------------------------
  function tabs(current) {
    var f = RN.followUps(D(), today());
    var list = [['#/', 'home', '拠点', 0], ['#/follow', 'follow', '期限', f.overdue.length], ['#/good', 'good', '好事例', 0], ['#/report', 'report', '報告', 0]];
    return '<nav class="tabs" aria-label="画面の切り替え">' + list.map(function (t) {
      return '<a href="' + t[0] + '"' + (t[1] === current ? ' aria-current="page"' : '') + '>' + t[2] +
        (t[3] ? '<span class="count" aria-label="期限切れ ' + t[3] + '件">' + t[3] + '</span>' : '') + '</a>';
    }).join('') + '</nav>';
  }

  function dueMark(it) {
    if (it.done) return '<span class="meta">' + (it.doneAt ? esc(lab(RN.doneDate(it))) + ' 完了' : '完了') + '</span>';
    if (!it.due) return '<span class="meta">期限なし</span>';
    if (RN.isOverdue(it, today())) return '<span class="mark over">' + esc(lab(it.due)) + ' 期限切れ</span>';
    if (RN.isDueSoon(it, today())) return '<span class="mark soon">' + esc(lab(it.due)) + ' まで</span>';
    return '<span class="meta">' + esc(lab(it.due)) + ' まで</span>';
  }

  /**
   * 記録1件。opt: facility(拠点名を出す) / date(記録日を出す) / tools(直す・好事例) / log(経過の欄) / kind(区分を出す)
   */
  function row(it, o) {
    o = o || {};
    if (ui.editing === it.id && o.tools) return '<li class="row editing">' + editForm(it) + '</li>';
    var task = it.type === 'task';
    var h = '<li class="row' + (task && it.done ? ' is-done' : '') + '">';
    if (task) {
      h += '<button type="button" class="check" data-action="toggle"' + idAttr(it.id) + ' aria-pressed="' + !!it.done + '" aria-label="' +
        (it.done ? '未完了に戻す: ' : '完了にする: ') + esc(it.text) + '"></button>';
    } else {
      h += '<span class="kind kind-' + it.type + '">' + RN.TYPES[it.type] + '</span>';
    }
    h += '<div class="row-main">';
    h += '<p class="row-text">' + (it.priority === 'high' && !it.done ? '<span class="mark pri">優先</span>' : '') + esc(it.text) + '</p>';
    h += '<p class="row-meta">';
    if (o.facility) {
      var f = fac(it.facilityId);
      h += '<a class="meta-link" href="#/f/' + esc(it.facilityId) + '">' + esc(f ? f.name : '?') + '</a>';
    }
    if (task) {
      h += '<span class="meta">' + RN.OWNERS[it.owner === 'hq' ? 'hq' : 'site'] + (it.who ? ' ' + esc(it.who) : '') + '</span>' + dueMark(it);
    }
    if (o.date) h += '<span class="meta">' + esc(lab(RN.itemDate(it))) + ' 記録</span>';
    if (it.good) h += '<span class="meta good">好事例</span>';
    h += '</p>';
    var ls = RN.logs(it);
    if (ls.length) {
      var shown = o.allLogs ? ls : ls.slice(-1);
      h += '<ul class="logs">' + shown.map(function (l) { return '<li><span>' + esc(lab(l.date)) + '</span> ' + esc(l.text) + '</li>'; }).join('') + '</ul>';
    }
    if (ui.logging === it.id && o.log) {
      h += '<form class="log-form" data-form="log"' + idAttr(it.id) + '><input class="input" name="text" maxlength="200" aria-label="経過" placeholder="例: 見積もりを依頼した" required>' +
        '<button class="btn small">追加</button>' + btn('log-cancel', 'やめる') + '</form>';
    } else if (o.log || o.tools) {
      h += '<p class="row-tools">';
      if (o.log && task && !it.done) h += btn('log', '経過を書く', 'link', idAttr(it.id));
      if (o.tools) {
        h += btn('edit', '直す', 'link', idAttr(it.id));
        h += btn('good', it.good ? '好事例から外す' : '好事例にする', 'link', idAttr(it.id));
      }
      h += '</p>';
    }
    h += '</div></li>';
    return h;
  }
  function rows(list, o) { return '<ul class="rows">' + list.map(function (i) { return row(i, o); }).join('') + '</ul>'; }

  function editForm(it) {
    var h = '<form class="stack" data-form="edit" data-type="' + it.type + '"' + idAttr(it.id) + '>';
    h += '<fieldset class="seg"><legend class="sr">区分</legend>' + radio('type', 'note', 'メモ', it.type) + radio('type', 'task', '宿題', it.type) + radio('type', 'decision', '決定', it.type) + '</fieldset>';
    h += '<textarea class="input" name="text" rows="2" maxlength="500" aria-label="内容" required>' + esc(it.text) + '</textarea>';
    h += '<div class="task-fields">';
    h += '<fieldset class="seg"><legend class="sr">担当</legend>' + radio('owner', 'site', '施設側', it.owner === 'hq' ? 'hq' : 'site') + radio('owner', 'hq', '本部側', it.owner) + '</fieldset>';
    h += '<label class="field"><span>担当者</span><input class="input" name="who" maxlength="30" value="' + esc(it.who || '') + '"></label>';
    h += '<label class="field"><span>期限</span><input class="input" type="date" name="due" value="' + esc(it.due || '') + '"></label>';
    h += '<label class="tick"><input type="checkbox" name="priority" value="1"' + (it.priority === 'high' ? ' checked' : '') + '> 優先</label>';
    h += '</div>';
    h += '<label class="field"><span>記録日</span><input class="input" type="date" name="date" value="' + esc(RN.itemDate(it)) + '" max="' + today() + '"></label>';
    h += '<div class="actions"><button class="btn small">保存する</button>' + btn('edit-cancel', 'やめる') + btn('remove', 'この記録を削除', 'link push', idAttr(it.id)) + '</div>';
    return h + '</form>';
  }

  // ---- 拠点の一覧 ------------------------------------------------------------
  function facilityForm(f) {
    var h = '<form class="panel stack" data-form="' + (f ? 'edit-facility' : 'add-facility') + '">';
    h += '<h2>' + (f ? '拠点の情報を直す' : '拠点を追加') + '</h2>';
    h += '<label class="field"><span>拠点名</span><input class="input" name="name" maxlength="40" required value="' + esc(f ? f.name : '') + '"></label>';
    h += '<div class="pair"><label class="field"><span>責任者(任意)</span><input class="input" name="leader" maxlength="20" value="' + esc(f ? f.leader : '') + '"></label>';
    var kinds = f && RN.KINDS.indexOf(f.kind) < 0 ? RN.KINDS.concat(f.kind) : RN.KINDS;
    h += '<label class="field"><span>種別</span><select class="input" name="kind">' + kinds.map(function (k) { return opt(k, k, f ? f.kind : 'クリニック'); }).join('') + '</select></label></div>';
    h += '<div class="actions"><button class="btn small">' + (f ? '保存する' : '追加する') + '</button>';
    h += f ? btn('facility-edit', 'やめる') + btn('remove-facility', 'この拠点を削除', 'link push') :
      (D().facilities.length ? btn('facility-cancel', 'やめる') : '');
    return h + '</div></form>';
  }

  var toolsLink = '<p><a class="link" href="../products/index.html">BRIDGE のほかの道具を見る →</a></p>';
  function viewHome() {
    var list = D().facilities;
    if (!list.length) {
      return '<section class="intro"><h1>巡回の約束を、次の巡回まで持っていく</h1>' +
        '<p>拠点を開くと、前回の記録と未完了の宿題が先に出ます。今日の気づきは1行で残せます。</p>' +
        '<div class="actions">' + btn('sample', '架空の見本で試す', 'btn ghost') + '</div></section>' +
        facilityForm(null) + toolsLink;
    }
    var info = list.map(function (f) {
      var open = D().items.filter(function (i) { return i.facilityId === f.id && RN.isOpen(i); });
      var last = RN.visitDates(D(), f.id)[0] || '';
      return {
        f: f, open: open.length, last: last,
        over: open.filter(function (i) { return RN.isOverdue(i, today()); }).length,
        soon: open.filter(function (i) { return RN.isDueSoon(i, today()); }).length
      };
    }).sort(function (a, b) {
      return (b.over - a.over) || (b.soon - a.soon) || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0);
    });
    var h = tabs('home') + '<h1 class="sr">拠点の一覧</h1><ul class="sites">';
    info.forEach(function (x) {
      h += '<li><a href="#/f/' + esc(x.f.id) + '"><span class="site-name">' + esc(x.f.name) + '</span>';
      h += '<span class="site-sub">' + esc(x.f.kind) + (x.f.leader ? '・' + esc(x.f.leader) + 'さん' : '') + '・' +
        (x.last ? '最終記録 ' + esc(lab(x.last)) + '(' + ago(x.last) + ')' : 'まだ記録がありません') + '</span>';
      h += '<span class="site-num">' + (x.over ? '<span class="mark over">期限切れ ' + x.over + '</span>' : '') +
        (x.soon ? '<span class="mark soon">7日以内 ' + x.soon + '</span>' : '') +
        '<span class="meta">未完了 ' + x.open + '</span></span></a></li>';
    });
    h += '</ul>';
    h += ui.addingFacility ? facilityForm(null) : '<p>' + btn('facility-add', '拠点を追加', 'btn ghost') + '</p>';
    return h + toolsLink;
  }

  // ---- 拠点の手帖 ------------------------------------------------------------
  function draftFor(id) {
    if (!ui.draft[id]) ui.draft[id] = { type: 'note', text: '', owner: 'site', who: '', due: '', priority: false, date: '' };
    return ui.draft[id];
  }

  function composer(f) {
    var d = draftFor(f.id);
    var h = '<form class="composer" data-form="add" data-type="' + d.type + '">';
    h += '<h2 class="sr">今日の記録を書く</h2>';
    h += '<div class="line"><fieldset class="seg"><legend class="sr">区分</legend>' + radio('type', 'note', 'メモ', d.type) + radio('type', 'task', '宿題', d.type) + radio('type', 'decision', '決定', d.type) + '</fieldset>';
    h += '<span class="task-only"><label class="tick"><input type="checkbox" name="priority" value="1"' + (d.priority ? ' checked' : '') + '> 優先</label></span></div>';
    h += '<div class="task-fields">';
    h += '<div class="line"><fieldset class="seg"><legend class="sr">担当</legend>' + radio('owner', 'site', '施設側', d.owner) + radio('owner', 'hq', '本部側', d.owner) + '</fieldset>';
    h += '<input class="input grow" name="who" maxlength="30" aria-label="担当者の名前(任意)" placeholder="担当者(任意)" value="' + esc(d.who) + '"></div>';
    h += '<div class="line"><input class="input grow" type="date" name="due" aria-label="期限" value="' + esc(d.due) + '">' +
      btn('due', '1週間', 'chip', ' data-days="7"') + btn('due', '2週間', 'chip', ' data-days="14"') + btn('due', '1か月', 'chip', ' data-days="30"') + '</div>';
    h += '</div>';
    h += '<div class="line end"><textarea class="input grow" name="text" rows="1" maxlength="500" aria-label="内容" required placeholder="' + placeholder(d.type) + '">' + esc(d.text) + '</textarea>';
    h += '<button class="btn">記録</button></div>';
    h += '<div class="foot-line"><p class="hint">患者さんの情報は書かないでください</p>';
    h += '<details class="past"' + (d.date ? ' open' : '') + '><summary>日付を変える</summary><input class="input" type="date" name="date" aria-label="記録日" max="' + today() + '" value="' + esc(d.date) + '"></details></div>';
    return h + '</form>';
  }
  function placeholder(type) {
    return type === 'task' ? '誰が何をするか' : type === 'decision' ? '決めたこと' : '見たこと、聞いたこと';
  }

  function viewFacility(f) {
    var b = RN.briefing(D(), f.id, today());
    var o = { tools: true, log: true };
    var h = '<div class="site-head"><a class="back" href="#/">拠点の一覧</a><h1>' + esc(f.name) + '</h1>';
    h += '<p class="meta">' + esc(f.kind) + (f.leader ? '・責任者 ' + esc(f.leader) + 'さん' : '') + '</p>';
    h += '<p class="actions"><a class="link" href="#/f/' + esc(f.id) + '/agenda">訪問前の議題</a><a class="link" href="#/follow">期限一覧</a><a class="link" href="#/report">報告</a>' + btn('facility-edit', '拠点の情報を直す') + '</p>';
    h += '<p class="write-jump">' + btn('write', '今日の記録を書く', 'btn small ghost') + '</p></div>';
    if (ui.editingFacility) h += facilityForm(f);

    h += '<div class="cols"><div class="col-main">';

    // 前回からの変化
    if (b.prev) {
      h += '<section class="since"><h2>前回 ' + esc(lab(b.prev)) + ' <small>' + ago(b.prev) + '</small></h2>';
      var ch = [];
      b.done.forEach(function (i) { ch.push('<li><span class="tag">完了</span>' + esc(i.text) + '</li>'); });
      b.progressed.forEach(function (p) { ch.push('<li><span class="tag">経過</span>' + esc(p.item.text) + '<span class="meta"> ' + esc(p.text) + '</span></li>'); });
      b.newlyOverdue.forEach(function (i) { ch.push('<li><span class="tag over">期限切れ</span>' + esc(i.text) + '</li>'); });
      h += ch.length ? '<p class="sub">前回からの変化</p><ul class="changes">' + ch.join('') + '</ul>' : '<p class="sub">前回からの変化はまだありません。</p>';
      h += '</section>';
    }

    h += '<section><h2>未完了の宿題 <small>' + b.open.length + '件</small></h2>';
    h += b.open.length ? rows(b.open, o) : '<p class="empty">未完了の宿題はありません。</p>';
    h += '</section>';

    var prevOther = b.prevItems.filter(function (i) { return i.type !== 'task'; });
    if (prevOther.length) h += '<section><h2>前回のメモと決定 <small>' + esc(lab(b.prev)) + '</small></h2>' + rows(prevOther, { tools: true }) + '</section>';

    var todayList = b.todayItems.filter(function (i) { return !RN.isOpen(i); });
    var todayOpen = b.todayItems.length - todayList.length;
    h += '<section><h2>今日の記録 <small>' + b.todayItems.length + '件</small></h2>';
    if (todayList.length) h += rows(todayList, { tools: true });
    if (todayOpen) h += '<p class="empty">今日の宿題 ' + todayOpen + '件は、上の未完了に入っています。</p>';
    if (!b.todayItems.length) h += '<p class="empty">まだありません。下の欄から1行で残せます。</p>';
    h += '</section></div>';

    h += '<div class="col-side">' + composer(f) + '</div>';

    // これまで
    var shown = {};
    if (b.prev) b.prevItems.forEach(function (i) { if (i.type !== 'task') shown[i.id] = true; });
    var past = D().items.filter(function (i) {
      return i.facilityId === f.id && !RN.isOpen(i) && !shown[i.id] && RN.itemDate(i) !== today();
    }).sort(function (a, b) { return RN.itemDate(a) < RN.itemDate(b) ? 1 : RN.itemDate(a) > RN.itemDate(b) ? -1 : 0; });
    h += '<div class="col-past">';
    if (past.length) {
      h += '<details class="history"' + (ui.editing && past.some(function (i) { return i.id === ui.editing; }) || ui.historyOpen ? ' open' : '') + '><summary>これまでの記録 ' + past.length + '件</summary>';
      h += rows(past, { tools: true, date: true, allLogs: true }) + '</details>';
    }
    h += '</div></div>';
    return h;
  }

  // ---- 訪問前の議題 ----------------------------------------------------------
  function agendaText(f) {
    var b = RN.briefing(D(), f.id, today());
    var L = [];
    if (store.sample) L.push('※架空の見本データ');
    L.push('巡回の議題 ' + f.name + ' ' + lab(today()));
    L.push('');
    L.push('1. 宿題の確認');
    if (b.open.length) b.open.forEach(function (i) { L.push('□ ' + RN.taskLine(i, today())); });
    else L.push('・未完了の宿題はありません');
    if (b.done.length) { L.push(''); L.push('前回以降に完了'); b.done.forEach(function (i) { L.push('・' + i.text); }); }
    var recent = function (type) {
      return D().items.filter(function (i) { return i.facilityId === f.id && i.type === type; })
        .sort(function (a, c) { return RN.itemDate(a) < RN.itemDate(c) ? 1 : -1; }).slice(0, 5);
    };
    [['2. 決めたことの定着', 'decision'], ['3. 前回までの気づき', 'note']].forEach(function (s) {
      L.push('');
      L.push(s[0]);
      var list = recent(s[1]);
      if (list.length) list.forEach(function (i) { L.push('・' + i.text + '(' + lab(RN.itemDate(i)) + ')'); });
      else L.push('・記録はありません');
    });
    L.push('');
    L.push('4. 現場からの相談');
    return L.join('\n');
  }
  function viewAgenda(f) {
    return '<div class="site-head no-print"><a class="back" href="#/f/' + esc(f.id) + '">' + esc(f.name) + '</a><h1>訪問前の議題</h1></div>' +
      '<div class="actions no-print">' + btn('copy-agenda', 'コピー', 'btn small') + btn('print', '印刷・PDF', 'btn small ghost') + '</div>' +
      '<div class="paper doc"><pre class="doc-text">' + esc(agendaText(f)) + '</pre></div>';
  }

  // ---- 期限(拠点横断)------------------------------------------------------
  function viewFollow() {
    var r = RN.followUps(D(), today(), ui.owner);
    var h = tabs('follow') + '<h1 class="sr">拠点横断の期限</h1>';
    h += '<fieldset class="seg filter"><legend class="sr">担当で絞る</legend>' + radio('filter', '', 'すべて', ui.owner) + radio('filter', 'hq', '本部側', ui.owner) + radio('filter', 'site', '施設側', ui.owner) + '</fieldset>';
    [['overdue', '期限切れ', '期限切れはありません。'], ['soon', '7日以内に期限', '7日以内の期限はありません。'],
      ['stale', '止まっている', RN.STALE_DAYS + '日以上動きのない宿題はありません。']].forEach(function (s) {
      h += '<section><h2>' + s[1] + ' <small>' + r[s[0]].length + '件</small></h2>';
      if (s[0] === 'stale' && r.stale.length) h += '<p class="sub">' + RN.STALE_DAYS + '日以上、経過の記入がない宿題</p>';
      h += r[s[0]].length ? rows(r[s[0]], { facility: true, log: true }) : '<p class="empty">' + s[2] + '</p>';
      h += '</section>';
    });
    var rest = r.open - r.overdue.length - r.soon.length - r.stale.length;
    if (rest) h += '<p class="empty">ほかに未完了が ' + rest + '件あります。拠点を開くと見られます。</p>';
    return h;
  }

  // ---- 好事例 ----------------------------------------------------------------
  function viewGood() {
    var list = RN.goodPractices(D());
    var h = tabs('good') + '<h1 class="sr">好事例と展開の状況</h1>';
    if (!list.length) {
      return h + '<p class="empty">拠点の記録で「好事例にする」を押すと、ここに並びます。ほかの拠点へ広げた状況を残せます。</p>';
    }
    list.forEach(function (g) {
      var n = g.spread.filter(function (s) { return s.status === 'doing' || s.status === 'done'; }).length;
      h += '<article class="good-item"><h2>' + esc(g.item.text) + '</h2>';
      h += '<p class="row-meta"><a class="meta-link" href="#/f/' + esc(g.origin.id) + '">' + esc(g.origin.name) + '</a><span class="meta">' + esc(lab(RN.itemDate(g.item))) + '</span>' +
        (g.spread.length ? '<span class="meta">ほか' + g.spread.length + '拠点のうち ' + n + '拠点で実施中・定着</span>' : '') + '</p>';
      if (g.spread.length) {
        h += '<ul class="spread">' + g.spread.map(function (s) {
          return '<li><label><span>' + esc(s.facility.name) + (s.date ? '<small>' + esc(lab(s.date)) + ' 更新</small>' : '') + '</span>' +
            '<select class="input" data-spread="' + esc(g.item.id) + '" data-facility="' + esc(s.facility.id) + '">' +
            Object.keys(RN.SPREAD).map(function (k) { return opt(k, RN.SPREAD[k], s.status); }).join('') + '</select></label></li>';
        }).join('') + '</ul>';
      }
      h += '<p>' + btn('good', '好事例から外す', 'link', idAttr(g.item.id)) + '</p></article>';
    });
    return h;
  }

  // ---- 報告 ------------------------------------------------------------------
  function presetRange(p) {
    var t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
    if (p === 'month') return [t.slice(0, 8) + '01', t];
    if (p === 'last') return [RN.dateStr(new Date(y, m - 2, 1)), RN.dateStr(new Date(y, m - 1, 0))];
    return [RN.addDays(t, -29), t];
  }
  function reportState() {
    if (!ui.report) ui.report = { preset: 'days', from: '', to: '', ids: null, notes: true };
    var s = ui.report;
    if (s.preset !== 'custom') { var r = presetRange(s.preset); s.from = r[0]; s.to = r[1]; }
    return s;
  }
  function buildReport() {
    var s = reportState();
    return RN.report(D(), { from: s.from, to: s.to, today: today(), facilityIds: s.ids, notes: s.notes });
  }
  function reportDoc() {
    var s = reportState();
    if (s.from > s.to) return '<p class="empty">期間の始まりが終わりより後になっています。</p>';
    if (s.ids && !s.ids.length) return '<p class="empty">拠点を1つ以上選んでください。</p>';
    var r = buildReport(), t = r.totals, note = store.reportNote(noteMonth()).trim(), past = r.to < r.today;
    function list(title, arr, fn) {
      return arr.length ? '<h3>' + title + '</h3><ul>' + arr.map(function (i) { return '<li>' + fn(i) + '</li>'; }).join('') + '</ul>' : '';
    }
    function dated(i) { return esc(i.text) + ' <span class="doc-on">' + esc(lab(RN.itemDate(i))) + '</span>'; }
    function finished(i) { return esc(i.text) + ' <span class="doc-on">' + esc(lab(RN.doneDate(i))) + '</span>'; }
    var by = reportBy();
    var h = (store.sample ? '<p class="doc-sample">架空の見本データで作成</p>' : '') +
      '<h2 class="doc-title">巡回報告</h2><p class="doc-period">' + esc(RN.period(r.from, r.to)) + '　' + r.facilities.length + '拠点</p>' +
      '<p class="doc-made">作成 ' + esc(r.today.slice(0, 4) + '/' + lab(r.today)) + (by ? '　' + esc(by) : '') + '</p>';
    if (note) h += '<section><h3>所見・相談</h3><p class="doc-free">' + esc(note) + '</p></section>';
    h += '<dl class="figures"><div><dt>記録を書いた拠点</dt><dd>' + t.visited + '<small>/' + r.facilities.length + '</small></dd></div>' +
      '<div><dt>決定</dt><dd>' + t.decisions + '</dd></div><div><dt>完了した宿題</dt><dd>' + t.done + '</dd></div>' +
      '<div><dt>' + (past ? '期間末に未完了' : '未完了') + '</dt><dd>' + t.open + '</dd></div>' +
      (t.doneLater ? '<div><dt>その後完了</dt><dd>' + t.doneLater + '</dd></div>' : '') + '<div class="' + (t.overdue ? 'over' : '') + '"><dt>うち期限切れ</dt><dd>' + t.overdue + '</dd></div></dl>';
    h += '<p class="doc-note">' + (past ? '期限切れと完了は ' : '未完了と期限切れは ') + esc(lab(r.today)) + ' 時点。</p>';
    if (r.sections.length > 1) h += list('期限切れの宿題', r.overdue, function (o) { return esc(RN.overdueLine(o, r.today)); });
    if (r.sections.length > 1) {
      h += '<table class="compare"><caption>拠点の比較</caption><thead><tr><th scope="col">拠点</th><th scope="col">書いた<br>日数</th><th scope="col">完了</th><th scope="col">' + (past ? '期間末に<br>未完了' : '未完了') + '</th><th scope="col">期限<br>切れ</th></tr></thead><tbody>' +
        r.sections.map(function (s) {
          return '<tr><th scope="row">' + esc(s.facility.name) + '</th><td>' + s.visits.length + '</td><td>' + s.done.length + '</td><td>' + s.open.length + '</td>' +
            (s.overdue ? '<td class="over">' : '<td>') + s.overdue + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<p class="doc-note">書いた日数は、記録を書いた日の数です。完了や経過だけの日は含みません。' +
        (past ? '期限切れは ' + esc(lab(r.today)) + ' 時点' + (t.doneLater ? '。期間末に未完了のうち ' + t.doneLater + '件は、その後完了しました' : '') + '。' : '') + '</p>';
    }
    r.sections.forEach(function (sec) {
      h += '<section class="doc-site"><h2>' + esc(sec.facility.name) + '</h2>';
      h += '<p class="doc-note">' + (sec.visits.length ? '記録日 ' + sec.visits.map(function (d) { return esc(lab(d)); }).join('、') : 'この期間に書いた記録はなし') + '</p>';
      h += list('決めたこと', sec.decisions, dated);
      h += list('完了', sec.done, finished);
      h += list(past ? '期間末に未完了' : '未完了', sec.open, function (i) { return esc(RN.taskLine(i, r.today)); });
      h += list('気づき', sec.notes, dated);
      h += '</section>';
    });
    if (r.good.length) {
      h += '<section class="doc-site"><h2>良い取り組みと展開</h2><ul>' + r.good.map(function (g) {
        var st = g.spread.filter(function (x) { return x.status !== 'none'; })
          .map(function (x) { return esc(x.facility.name) + ' ' + RN.SPREAD[x.status]; });
        return '<li>' + esc(g.item.text) + '(' + esc(g.origin.name) + ')<br><span class="doc-note">展開: ' + (st.length ? st.join('、') : 'まだありません') + '</span></li>';
      }).join('') + '</ul></section>';
    }
    return h;
  }
  function reportBy() { return store.sample ? '' : ui.by != null ? ui.by : store.reportBy(); }
  function noteMonth() { return reportState().to.slice(0, 7); }
  function noteLabel() { return '所見・相談(' + (+noteMonth().slice(5)) + '月分・任意)'; }
  function viewReport() {
    var h = tabs('report') + '<h1 class="sr">経営者への報告</h1>';
    if (!D().facilities.length) return h + '<p class="empty">拠点を追加すると報告を作れます。</p>';
    var s = reportState();
    h += '<div class="panel stack no-print">';
    h += '<fieldset class="seg"><legend class="sr">期間</legend>' + radio('preset', 'days', '直近30日', s.preset) + radio('preset', 'month', '今月', s.preset) + radio('preset', 'last', '先月', s.preset) + radio('preset', 'custom', '指定', s.preset) + '</fieldset>';
    h += '<div class="pair"><label class="field"><span>開始日</span><input class="input" type="date" data-report="from" value="' + s.from + '"></label>' +
      '<label class="field"><span>終了日</span><input class="input" type="date" data-report="to" value="' + s.to + '"></label></div>';
    h += '<fieldset class="picks"><legend>拠点</legend>' + D().facilities.map(function (f) {
      return '<label class="tick"><input type="checkbox" data-report="site" value="' + esc(f.id) + '"' + (!s.ids || s.ids.indexOf(f.id) >= 0 ? ' checked' : '') + '> ' + esc(f.name) + '</label>';
    }).join('') + '</fieldset>';
    h += '<label class="tick"><input type="checkbox" data-report="notes"' + (s.notes ? ' checked' : '') + '> 気づきのメモも載せる</label>';
    h += '<label class="field"><span id="note-label">' + noteLabel() + '</span><textarea class="input" rows="3" maxlength="2000" data-report="comment" placeholder="経営者に判断してほしいこと">' + esc(store.reportNote(noteMonth())) + '</textarea></label>';
    if (!store.sample) h += '<label class="field"><span>作成した人(任意・報告に載ります)</span><input class="input" type="text" maxlength="40" autocomplete="name" data-report="by" value="' + esc(reportBy()) + '"></label>';
    h += '<div class="actions">' + btn('copy-report', '文章をコピー', 'btn small') + btn('print', '印刷・PDF(A4)', 'btn small ghost') + '</div>';
    h += '</div>';
    h += '<div class="paper doc" id="doc">' + reportDoc() + '</div>';
    return h;
  }
  function refreshDoc() { var d = $('#doc'); if (d) d.innerHTML = reportDoc(); }

  // ---- データ ----------------------------------------------------------------
  function when(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '以前' : lab(RN.dateStr(d)) + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function viewData() {
    var h = '<div class="site-head"><a class="back" href="#/">拠点の一覧</a><h1>データ</h1>' +
      '<p class="sub">記録はこの端末のブラウザにだけ保存され、送信されません。ブラウザのデータを消すと失われます。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。間が空くときは、下の「バックアップ(JSON)」で書き出しておいてください。</p></div>';
    h += '<section><h2>書き出し</h2><p class="sub">拠点 ' + D().facilities.length + '件、記録 ' + D().items.length + '件</p>' +
      '<div class="actions">' + btn('export-json', 'バックアップ(JSON)', 'btn small') + btn('export-csv', '一覧(CSV・Excel用)', 'btn small ghost') + '</div></section>';
    if (store.sample) {
      h += '<section><h2>見本を表示中です</h2><p class="sub">自分の記録の読み込みと削除は、見本を終了してから行えます。</p><p>' + btn('sample-end', '見本を終了して消す', 'btn small') + '</p></section>';
      return h;
    }
    h += '<section><h2>読み込み</h2><p class="sub">JSON のバックアップで、いまの記録を置き換えます。直前の内容は端末に控えます。</p>';
    h += '<label class="btn small ghost file">ファイルを選ぶ<input type="file" id="file" accept=".json,application/json"></label>';
    if (ui.pending) {
      var p = ui.pending;
      h += '<div class="panel stack confirm" role="alert"><p>' + esc(p.name) + '<br>拠点 ' + p.data.facilities.length + '件、記録 ' + p.data.items.length + '件に置き換えます。いまは拠点 ' + D().facilities.length + '件、記録 ' + D().items.length + '件です。' +
        (p.skipped ? '<br>読み取れない ' + p.skipped + '件は取り込みません。' : '') + '</p>' +
        '<div class="actions">' + btn('import-ok', '置き換える', 'btn small') + btn('import-cancel', 'やめる') + '</div></div>';
    }
    h += '</section>';
    var gone = store.lastRemoved();
    if (gone) {
      var what = gone.facility ? '拠点「' + gone.facility.name + '」と記録 ' + gone.items.length + '件' : '記録「' + String((gone.items[0] || {}).text).slice(0, 30) + '」';
      h += '<section><h2>削除を取り消す</h2><p class="sub">' + esc(when(gone.at)) + ' に削除した' + esc(what) + 'だけを戻します。あとから書いた記録はそのままです。</p><p>' + btn('undo', '削除した分を戻す', 'btn small ghost') + '</p></section>';
    }
    var before = store.beforeInfo();
    if (before) {
      h += '<section><h2>全体を以前の控えに戻す</h2><p class="sub">' + esc(when(before.at)) + ' の控え(拠点 ' + before.facilities + '件、記録 ' + before.items + '件)。最後の読み込みや全削除の直前の内容です。</p><p>' + btn('restore', '控えに戻す', 'btn small ghost') + '</p></section>';
    }
    if (store.brokenCopies().length) {
      h += '<section><h2>読み取れなかった内容</h2><p class="sub">退避した元の内容をそのまま書き出します。</p><p>' + btn('export-broken', '書き出す', 'btn small ghost') + '</p></section>';
    }
    h += '<section><h2>架空の見本</h2><p class="sub">自分の記録とは別の場所で開きます。</p><p>' + btn('sample', '見本を開く', 'btn small ghost') + '</p></section>';
    var has = D().facilities.length, copies = store.hasCopies();
    if (has || copies) {
      h += '<section><h2>すべて削除</h2><p class="sub">「全データを削除」は、戻せるように全文の控えを端末に残します。端末を引き渡すときなど、何も残したくない場合は控えも消してください。</p><p class="actions">' +
        (has ? btn('clear', '全データを削除', 'link') : '') + btn('purge', '控えも含めて完全に削除', 'link') + '</p></section>';
    }
    return h;
  }

  // ---- ルーティングと描画 ----------------------------------------------------
  function parse() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    if (p[0] === 'f' && p[1]) return { name: p[2] === 'agenda' ? 'agenda' : 'facility', id: p[1] };
    return { name: ['follow', 'good', 'report', 'data'].indexOf(p[0]) >= 0 ? p[0] : 'home' };
  }

  function renderNotice() {
    var h = '';
    if (store.problem) h += '<div class="banner warn" role="alert">' + esc(store.problem) + ' <a href="#/data">データを開く</a></div>';
    if (store.mergedNote) h += '<div class="banner" role="alert"><span>' + (+store.mergedNote.slice(5)) + '月分の所見は、別の内容もあったため両方を残しました。「報告」で確かめてください</span>' + btn('merged-ok', '閉じる', 'link') + '</div>';
    if (ui.stale) h += '<div class="banner"><span>別のタブで記録が変わりました。入力中の文は残しています</span>' + btn('refresh', '最新を表示', 'link') + '</div>';
    if (store.sample) h += '<div class="banner"><span>架空の見本を表示中(自分の記録とは別)</span>' + btn('sample-end', '終了して消す', 'link') + '</div>';
    noticeEl.innerHTML = h;
  }

  /** 入力の途中かどうか(描き直すと失われる) */
  function typing() {
    var el = document.activeElement;
    return !!(ui.editing || ui.logging || ui.editingFacility || ui.addingFacility) ||
      !!(el && app.contains(el) && /^(TEXTAREA|SELECT|INPUT)$/.test(el.tagName) && !/^(checkbox|radio|file)$/.test(el.type));
  }

  /** focus: 描き直した後にフォーカスを戻す先(CSS セレクタ) */
  function render(focus) {
    ui.stale = false;
    var r = ui.route = parse();
    var f = r.id ? fac(r.id) : null;
    if (r.id && !f) { r.name = 'home'; }
    var h = r.name === 'facility' ? viewFacility(f) : r.name === 'agenda' ? viewAgenda(f) :
      r.name === 'follow' ? viewFollow() : r.name === 'good' ? viewGood() :
        r.name === 'report' ? viewReport() : r.name === 'data' ? viewData() : viewHome();
    app.innerHTML = h;
    app.className = 'app view-' + r.name;
    document.body.dataset.view = r.name;
    renderNotice();
    if (focus) {
      var el = $(focus);
      if (el) el.focus({ preventScroll: true });
    }
  }

  window.addEventListener('hashchange', function () {
    ui.editing = ui.logging = ui.pending = null;
    ui.editingFacility = ui.addingFacility = ui.historyOpen = false;
    // 過去の日付は、画面を移ったら今日に戻す。気づかず次の記録に使わないように
    Object.keys(ui.draft).forEach(function (k) { ui.draft[k].date = ''; });
    keepDraft();
    render();
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  });
  // 別のタブで書き換えられたら読み直す(古い内容で上書きしないように)
  window.addEventListener('storage', function (e) {
    if (e.key && e.key.indexOf('round-note:') !== 0) return;
    // 読み直しはすぐに行う。画面の描き直しは、入力中なら待つ
    store.reload();
    if (!typing()) return render();
    ui.stale = true;
    renderNotice();
  });

  // 戻るで復元された画面は読み直す。日付をまたいで開いたままなら、今日の区分で描き直す
  var shownDay = today();
  function refresh() {
    store.reload();
    shownDay = today();
    if (!typing()) return render();
    ui.stale = true;
    renderNotice();
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && today() !== shownDay) refresh();
  });

  function readForm(form) {
    var fd = new FormData(form), o = {};
    fd.forEach(function (v, k) { o[k] = v; });
    return o;
  }

  var actions = {
    'toggle': function (id) {
      var it = store.toggleTask(id);
      render('[data-action="toggle"][data-id="' + id + '"]');
      if (!it) return failed();
      done(it.done ? '完了にしました' : '未完了に戻しました');
    },
    'log': function (id) { ui.logging = id; render('.log-form input'); },
    'log-cancel': function () { ui.logging = null; render(); },
    'edit': function (id) { ui.historyOpen = !!(app.querySelector('.history') || {}).open; ui.editing = id; render('.editing textarea'); },
    'edit-cancel': function () { ui.editing = null; render(); },
    'remove': function (id) {
      if (!window.confirm('この記録を削除しますか')) return;
      if (!store.removeItem(id)) { render(); return toast('保存できないため、削除しませんでした'); }
      ui.editing = null;
      render();
      done('削除しました。「データ」から戻せます');
    },
    'good': function (id) {
      ui.historyOpen = !!(app.querySelector('.history') || {}).open;
      var it = store.toggleGood(id);
      render('[data-action="good"][data-id="' + id + '"]');
      if (!it) return failed();
      done(it.good ? '好事例に加えました' : '好事例から外しました');
    },
    'due': function (id, el) {
      var form = el.closest('form');
      var input = form.querySelector('[name="due"]');
      input.value = RN.addDays(today(), +el.dataset.days);
      draftFor(ui.route.id).due = input.value;
      keepDraft();
    },
    'facility-add': function () { ui.addingFacility = true; render('[data-form="add-facility"] input'); },
    'facility-cancel': function () { ui.addingFacility = false; render(); },
    'facility-edit': function () { ui.editingFacility = !ui.editingFacility; render(ui.editingFacility ? '[data-form="edit-facility"] input' : null); },
    'remove-facility': function () {
      var f = fac(ui.route.id);
      if (!f || !window.confirm('「' + f.name + '」と、その記録をすべて削除しますか')) return;
      if (!store.removeFacility(f.id)) { render(); return toast('保存できないため、削除しませんでした'); }
      location.hash = '#/';
      done('削除しました。「データ」から戻せます');
    },
    'merged-ok': function () { store.clearMerged(); renderNotice(); },
    'copy-input': function (id, el) {
      var field = el.closest('.form-error').parentNode.querySelector('textarea, [name="name"], [name="text"]');
      copyText(field.value, 'コピーしました');
    },
    'copy-agenda': function () { copyText(agendaText(fac(ui.route.id)), '議題をコピーしました'); },
    'copy-report': function () {
      var s = reportState();
      if (s.from > s.to || (s.ids && !s.ids.length)) return toast('期間と拠点を確認してください');
      copyText(RN.reportText(buildReport(), { note: store.reportNote(noteMonth()), sample: store.sample, by: reportBy() }), '報告の文章をコピーしました');
    },
    'print': function () { window.print(); },
    'sample': function () {
      if (!store.startSample()) return toast('この端末では保存できないため、見本を開けません');
      ui.report = null; ui.draft = {}; keepDraft();
      if (location.hash === '#/' || !location.hash) render(); else location.hash = '#/';
      window.scrollTo(0, 0);
    },
    'sample-end': function () {
      store.endSample();
      ui.report = null; ui.draft = {}; keepDraft();
      if (location.hash === '#/' || !location.hash) render(); else location.hash = '#/';
      toast('見本を消しました');
    },
    'export-json': function () { download(fileName('.json'), store.exportJSON(), 'application/json'); },
    'export-csv': function () { download(fileName('.csv'), RN.toCSV(D()), 'text/csv;charset=utf-8'); },
    'export-broken': function () {
      store.brokenCopies().forEach(function (b, i) { download('junkai-taihi-' + (i + 1) + '.txt', b.raw, 'text/plain'); });
    },
    'import-ok': function () {
      if (!ui.pending) return;
      var ok = store.replaceAll(ui.pending.data);
      if (ok) { ui.pending = null; ui.report = null; }
      render();
      done(ok ? '読み込みました' : '保存できなかったため、読み込めませんでした');
    },
    'import-cancel': function () { ui.pending = null; render(); },
    'undo': function () { var ok = store.undoRemove(); render(); done(ok ? '削除した分を戻しました' : '戻せませんでした'); },
    'restore': function () {
      var b = store.beforeInfo();
      if (!b || !window.confirm(when(b.at) + ' の控え(拠点 ' + b.facilities + '件、記録 ' + b.items + '件)に戻します。\n' +
        'いまは拠点 ' + D().facilities.length + '件、記録 ' + D().items.length + '件です。控えにない記録 ' + b.lost + '件は画面から消えます(いまの内容は控えに残ります)。')) return;
      var ok = store.restoreBefore(); ui.report = null; render(); done(ok ? '戻しました' : '戻せませんでした');
    },
    'purge': function () {
      if (!window.confirm('記録と、端末に残っている控えをすべて削除します。戻せません。書き出したファイルは消えません。')) return;
      var ok = store.purgeAll(); ui.report = null; ui.draft = {}; keepDraft(); render(); toast(ok ? '控えも含めて削除しました' : '削除できないものが残りました');
    },
    'refresh': function () { ui.editing = ui.logging = null; ui.editingFacility = ui.addingFacility = false; render(); },
    'write': function () { var t = $('.composer textarea'); t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); },
    'clear': function () {
      if (!window.confirm('すべての拠点と記録を削除しますか')) return;
      var ok = store.clearAll();
      render();
      done(ok ? '削除しました。「データ」から戻せます' : '保存できないため、削除しませんでした');
    }
  };

  document.body.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (el && actions[el.dataset.action]) actions[el.dataset.action](el.dataset.id, el);
  });

  app.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    var kind = form.dataset.form, v = readForm(form);
    if (kind === 'add-facility') {
      var f = store.addFacility(v);
      if (!f) return failed(form);
      ui.addingFacility = false;
      location.hash = '#/f/' + f.id;
      done('拠点を追加しました');
    } else if (kind === 'edit-facility') {
      if (!store.updateFacility(ui.route.id, v)) return failed(form);
      ui.editingFacility = false;
      render();
      done('保存しました');
    } else if (kind === 'add') {
      var id = ui.route.id;
      var it = store.addItem(Object.assign({ facilityId: id }, v));
      if (!it) {
        if (store.saveFailed) return failed(form);
        return toast('記録できませんでした。別のタブで拠点や表示が変わっています。文章は残しています');
      }
      var keep = draftFor(id);
      // 区分と日付は続けて使えるように残す
      ui.draft[id] = { type: keep.type, text: '', owner: 'site', who: '', due: '', priority: false, date: v.date || '' };
      keepDraft();
      render('.composer textarea');
      done(RN.TYPES[it.type] + 'を記録しました');
    } else if (kind === 'edit') {
      if (!store.updateItem(form.dataset.id, v)) {
        if (store.saveFailed) return failed(form);
        return toast('この記録は別のタブで削除されています。文章を控えてから「最新を表示」を押してください');
      }
      ui.editing = null;
      render();
      done('保存しました');
    } else if (kind === 'log') {
      if (store.addLog(form.dataset.id, v.text)) {
        ui.logging = null;
        render();
        done('経過を追加しました');
      } else if (store.saveFailed) failed(form);
      else toast('経過を追加できませんでした。別のタブで削除されていないか確認してください');
    }
  });

  app.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.tagName === 'TEXTAREA' && e.target.form) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
  });

  // 下に固定した入力欄の裏へ、キーボードの移動先が隠れないようにする
  app.addEventListener('focusin', function (e) {
    var side = $('.col-side');
    if (!side || side.contains(e.target) || getComputedStyle(side).position !== 'sticky' || window.innerWidth >= 900) return;
    var r = e.target.getBoundingClientRect(), s = side.getBoundingClientRect();
    if (r.bottom > s.top && r.top < s.bottom) window.scrollBy(0, r.bottom - s.top + 8);
  });

  app.addEventListener('input', function (e) {
    var t = e.target, form = t.form;
    if (form && form.dataset.form === 'add') {
      var d = draftFor(ui.route.id);
      if (t.name === 'priority') d.priority = t.checked;
      else if (t.name) d[t.name] = t.value;
      keepDraft();
    } else if (t.dataset.report === 'by') {
      ui.by = t.value.trim();
      if (!store.setReportBy(ui.by)) toast('名前を保存できませんでした。この報告には載ります');
      refreshDoc();
    } else if (t.dataset.report === 'comment') {
      var box = t.closest('.panel'), err = box.querySelector('.form-error');
      if (!store.setReportNote(noteMonth(), t.value)) failed(box);
      else {
        if (err) err.remove();
        // 両方を残した文を欄にも出す。欄が古いままだと、次の入力で片方が消える
        if (store.mergedNote === noteMonth()) t.value = store.reportNote(noteMonth());
      }
      renderNotice();
      refreshDoc();
    }
  });

  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'type' && t.form) {
      t.form.dataset.type = t.value;
      if (t.form.dataset.form === 'add') { draftFor(ui.route.id).type = t.value; keepDraft(); }
      var ta = t.form.querySelector('textarea');
      if (t.form.dataset.form === 'add') ta.placeholder = placeholder(t.value);
    } else if (t.name === 'filter') {
      ui.owner = t.value;
      render('input[name="filter"]:checked');
    } else if (t.name === 'preset') {
      reportState().preset = t.value;
      render('input[name="preset"]:checked');
    } else if (t.dataset.report === 'from' || t.dataset.report === 'to') {
      var s = reportState();
      if (!RN.isDate(t.value)) return;
      s[t.dataset.report] = t.value;
      s.preset = 'custom';
      // 入力中の日付欄は作り直さない(打っている桁が失われる)
      $('input[name="preset"][value="custom"]').checked = true;
      $('#note-label').textContent = noteLabel();
      $('[data-report="comment"]').value = store.reportNote(noteMonth());
      refreshDoc();
    } else if (t.dataset.report === 'site') {
      var all = app.querySelectorAll('[data-report="site"]');
      var on = Array.prototype.filter.call(all, function (c) { return c.checked; }).map(function (c) { return c.value; });
      reportState().ids = on.length === all.length ? null : on;
      refreshDoc();
    } else if (t.dataset.report === 'notes') {
      reportState().notes = t.checked;
      refreshDoc();
    } else if (t.dataset.spread) {
      var saved = store.setSpread(t.dataset.spread, t.dataset.facility, t.value);
      render('[data-spread="' + t.dataset.spread + '"][data-facility="' + t.dataset.facility + '"]');
      if (!saved) return failed();
      done('展開の状況を保存しました');
    } else if (t.id === 'file') {
      var file = t.files && t.files[0];
      if (!file) return;
      if (file.size > 3e7) return toast('ファイルが大きすぎます');
      var reader = new FileReader();
      reader.onload = function () {
        var res = store.inspect(reader.result);
        if (res.error) { ui.pending = null; render(); return toast(res.error); }
        ui.pending = { name: file.name, data: res.data, skipped: res.skipped };
        render('[data-action="import-ok"]');
      };
      reader.readAsText(file);
    }
  });

  /* ---------- テーマ切替(保存キーはサイト共通の bridge-theme) ---------- */
  document.getElementById('themeBtn').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bridge-theme', next); } catch (e) {}
  });

  render();
})();
