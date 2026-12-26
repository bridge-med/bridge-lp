/* =========================================================================
 * 本部長の巡回手帖 — logic.js
 * 日付・集計・入出力の純粋な関数。DOM と localStorage には触れない(node --test の対象)。
 *
 * データ(localStorage 'round-note:v1'。v1 の形に項目を足しただけで、キーは変えない):
 *   { v: 2, facilities: [Facility], items: [Item], reportNote? }
 *   Facility : { id, name, leader, kind, createdAt }
 *   Item     : { id, facilityId, type: 'task'|'decision'|'note', text, createdAt,
 *                date?  記録した日 "YYYY-MM-DD"(v1 にはないので createdAt から読む)
 *                owner? 'site'|'hq', who? 担当者名, due? "YYYY-MM-DD", priority? 'high',
 *                done, doneAt?, log?: [{ date, text }],
 *                good?: true, spread?: { facilityId: { status, date } } }
 * ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RN = factory();
})(this, function () {
  'use strict';

  var TYPES = { task: '宿題', decision: '決定', note: 'メモ' };
  var OWNERS = { site: '施設側', hq: '本部側' };
  var KINDS = ['クリニック', '病院', 'リハ部門', 'デイサービス', '訪問看護', '介護施設', 'その他'];
  var SPREAD = { none: '未着手', planned: '検討中', doing: '実施中', done: '定着', skip: '見送り' };
  var STALE_DAYS = 14;

  function pad(n) { return String(n).padStart(2, '0'); }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return addDays(s, 0) === s;
  }
  function addDays(s, n) {
    var p = s.split('-');
    return dateStr(new Date(+p[0], +p[1] - 1, +p[2] + n));
  }
  function daysBetween(a, b) {
    function utc(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
    return Math.round((utc(b) - utc(a)) / 86400000);
  }
  function localDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : dateStr(d);
  }
  /** "12/22(火)"。別の年なら年を付ける */
  function label(s, today) {
    if (!isDate(s)) return '';
    var p = s.split('-');
    var w = ['日', '月', '火', '水', '木', '金', '土'][new Date(+p[0], +p[1] - 1, +p[2]).getDay()];
    var y = today && today.slice(0, 4) !== p[0] ? p[0] + '/' : '';
    return y + (+p[1]) + '/' + (+p[2]) + '(' + w + ')';
  }

  /** 紙に残す期間。年を付ける: 2026/11/23(月)〜12/22(火) */
  function period(from, to) { return from.slice(0, 4) + '/' + label(from) + '〜' + label(to, from); }
  function on(it, today) { return label(itemDate(it), today); }

  function itemDate(it) { return isDate(it.date) ? it.date : localDate(it.createdAt); }
  function doneDate(it) { return it.done && it.doneAt ? localDate(it.doneAt) : ''; }
  function logs(it) { return Array.isArray(it.log) ? it.log.filter(function (l) { return l && isDate(l.date); }) : []; }
  function isOpen(it) { return it.type === 'task' && !it.done; }
  function isOverdue(it, today) { return isOpen(it) && isDate(it.due) && it.due < today; }
  /** 今日を含めて7日以内 */
  function isDueSoon(it, today) { return isOpen(it) && isDate(it.due) && it.due >= today && it.due <= addDays(today, 7); }
  function lastMoved(it) {
    return logs(it).reduce(function (m, l) { return l.date > m ? l.date : m; }, itemDate(it));
  }
  /** 止まっている: 14日以上、記録も経過もない未完了の宿題 */
  function isStale(it, today) {
    var m = lastMoved(it);
    return isOpen(it) && !!m && daysBetween(m, today) >= STALE_DAYS;
  }

  /** 期限切れ → 優先 → 期限の近い順 → 古い順 */
  function sortTasks(list, today) {
    return list.slice().sort(function (a, b) {
      var o = (isOverdue(b, today) ? 1 : 0) - (isOverdue(a, today) ? 1 : 0);
      if (o) return o;
      var p = (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0);
      if (p) return p;
      var ad = a.due || '9999', bd = b.due || '9999';
      if (ad !== bd) return ad < bd ? -1 : 1;
      return String(a.createdAt) < String(b.createdAt) ? -1 : 1;
    });
  }

  /** 拠点横断の3区分。1件は1区分だけに入る */
  function followUps(data, today, owner) {
    var open = data.items.filter(function (it) {
      return isOpen(it) && (!owner || (it.owner === 'hq' ? 'hq' : 'site') === owner);
    });
    var overdue = [], soon = [], stale = [];
    sortTasks(open, today).forEach(function (it) {
      if (isOverdue(it, today)) overdue.push(it);
      else if (isDueSoon(it, today)) soon.push(it);
      else if (isStale(it, today)) stale.push(it);
    });
    return { overdue: overdue, soon: soon, stale: stale, open: open.length };
  }

  /**
   * 記録(メモ・決定・宿題)を書いた日(新しい順)。経過の追記と完了は数えない。
   * 事務所で期限を片づけた日が「前回の巡回」にならないようにするため。
   */
  function visitDates(data, facilityId) {
    var set = {};
    data.items.forEach(function (it) {
      if (it.facilityId !== facilityId) return;
      var d = itemDate(it);
      if (d) set[d] = true;
    });
    return Object.keys(set).sort().reverse();
  }

  /** 前回(今日より前の最後の記録日)と、そこからの変化 */
  function briefing(data, facilityId, today) {
    var mine = data.items.filter(function (it) { return it.facilityId === facilityId; });
    var prev = visitDates(data, facilityId).filter(function (d) { return d < today; })[0] || '';
    var out = {
      prev: prev,
      prevItems: prev ? mine.filter(function (it) { return itemDate(it) === prev; }) : [],
      todayItems: mine.filter(function (it) { return itemDate(it) === today; }),
      open: sortTasks(mine.filter(isOpen), today),
      done: [], progressed: [], newlyOverdue: []
    };
    if (!prev) return out;
    mine.forEach(function (it) {
      if (it.type !== 'task') return;
      var dd = doneDate(it);
      if (dd && dd > prev) out.done.push(it);
      logs(it).forEach(function (l) { if (l.date > prev) out.progressed.push({ item: it, date: l.date, text: l.text }); });
      if (isOverdue(it, today) && it.due >= prev) out.newlyOverdue.push(it);
    });
    return out;
  }

  /** 経営者向け報告の中身。未完了は「今日の時点」、ほかは期間内 */
  function report(data, opt) {
    var from = opt.from, to = opt.to, today = opt.today, ids = opt.facilityIds;
    function inRange(d) { return !!d && d >= from && d <= to; }
    var facs = data.facilities.filter(function (f) { return !ids || ids.indexOf(f.id) >= 0; });
    var totals = { visited: 0, visits: 0, done: 0, open: 0, doneLater: 0, overdue: 0, soon: 0, decisions: 0 };
    var sections = facs.map(function (f) {
      var mine = data.items.filter(function (it) { return it.facilityId === f.id; });
      var s = {
        facility: f,
        visits: visitDates(data, f.id).filter(inRange).reverse(),
        decisions: mine.filter(function (it) { return it.type === 'decision' && inRange(itemDate(it)); }),
        done: mine.filter(function (it) { return it.type === 'task' && inRange(doneDate(it)); }),
        // 期間の終わりに未完了だった宿題。あとで完了したものも落とさない
        open: sortTasks(mine.filter(function (it) {
          return it.type === 'task' && itemDate(it) <= to && (!it.done || doneDate(it) > to);
        }), today),
        notes: opt.notes ? mine.filter(function (it) { return it.type === 'note' && inRange(itemDate(it)); }) : []
      };
      if (s.visits.length) totals.visited++;
      totals.visits += s.visits.length;
      s.overdue = s.open.filter(function (it) { return isOverdue(it, today); }).length;
      totals.done += s.done.length;
      totals.open += s.open.length;
      totals.decisions += s.decisions.length;
      totals.doneLater += s.open.filter(function (it) { return it.done; }).length;
      totals.overdue += s.overdue;
      totals.soon += s.open.filter(function (it) { return isDueSoon(it, today); }).length;
      return s;
    });
    var shown = {};
    facs.forEach(function (f) { shown[f.id] = true; });
    var good = goodPractices(data).filter(function (g) {
      // 期間内に記録した事例か、期間内に展開状況が動いた事例。選んだ拠点に関係するものだけ
      var moved = g.spread.some(function (s) { return shown[s.facility.id] && inRange(s.date); });
      return moved || (shown[g.item.facilityId] && inRange(itemDate(g.item)));
    });
    // 期限切れは、どの拠点のものも最初に出す(古い順)
    var overdue = [];
    sections.forEach(function (s) {
      s.open.forEach(function (it) { if (isOverdue(it, today)) overdue.push({ item: it, facility: s.facility }); });
    });
    overdue.sort(function (a, b) { return a.item.due < b.item.due ? -1 : a.item.due > b.item.due ? 1 : 0; });
    return { from: from, to: to, today: today, facilities: facs, totals: totals, sections: sections, overdue: overdue, good: good };
  }

  function goodPractices(data) {
    var byId = {};
    data.facilities.forEach(function (f) { byId[f.id] = f; });
    return data.items.filter(function (it) { return it.good && byId[it.facilityId]; })
      .sort(function (a, b) { return itemDate(a) < itemDate(b) ? 1 : -1; })
      .map(function (it) {
        var spread = data.facilities.filter(function (f) { return f.id !== it.facilityId; }).map(function (f) {
          var s = it.spread && Object.prototype.hasOwnProperty.call(it.spread, f.id) ? it.spread[f.id] : null;
          var status = s && SPREAD[s.status] ? s.status : 'none';
          return { facility: f, status: status, date: s && isDate(s.date) ? s.date : '' };
        });
        return { item: it, origin: byId[it.facilityId], spread: spread };
      });
  }

  function taskLine(it, today, facName) {
    var parts = [(OWNERS[it.owner] || OWNERS.site) + (it.who ? ' ' + it.who : '')];
    if (it.due) parts.push('期限 ' + label(it.due, today) + (isOverdue(it, today) ? '・期限切れ' : ''));
    else parts.push('期限なし');
    if (it.done && doneDate(it)) parts.push(label(doneDate(it), today) + ' 完了');
    var last = logs(it).slice(-1)[0];
    return (it.priority === 'high' ? '【優先】' : '') + (facName ? facName + ': ' : '') + it.text +
      '(' + parts.join('・') + ')' + (last && !it.done ? ' 経過: ' + last.text : '');
  }

  /** 期限切れの一覧の1行。何日過ぎたかを書く */
  function overdueLine(o, today) {
    var it = o.item, last = logs(it).slice(-1)[0];
    return (it.priority === 'high' ? '【優先】' : '') + o.facility.name + ': ' + it.text + '(' + (OWNERS[it.owner] || OWNERS.site) + (it.who ? ' ' + it.who : '') +
      '・期限 ' + label(it.due, today) + '、' + daysBetween(it.due, today) + '日過ぎ)' + (last ? ' 経過: ' + last.text : '');
  }

  function reportText(r, opt) {
    var t = r.totals, L = [];
    if (opt.sample) L.push('※架空の見本データで作成');
    L.push('巡回報告 ' + period(r.from, r.to));
    L.push('作成 ' + r.today.slice(0, 4) + '/' + label(r.today) + (opt.by ? ' ' + opt.by : ''));
    L.push('対象: ' + r.facilities.map(function (f) { return f.name; }).join('、'));
    L.push('');
    L.push('■ 要点');
    L.push('記録を書いた拠点 ' + t.visited + '/' + r.facilities.length + '(のべ' + t.visits + '日)、決定 ' + t.decisions + '件、完了した宿題 ' + t.done + '件');
    L.push((r.to < r.today ? '期間末に未完了の宿題 ' : '未完了の宿題 ') + t.open + '件(' + (t.doneLater ? 'その後完了 ' + t.doneLater + '件、' : '') +
      '期限切れ ' + t.overdue + '件、7日以内に期限 ' + t.soon + '件) ※' + label(r.today, r.today) + '時点');
    if (opt.note && opt.note.trim()) { L.push(''); L.push('■ 所見・相談'); L.push(opt.note.trim()); }
    if (r.overdue.length) {
      L.push('');
      L.push('■ 期限切れの宿題');
      r.overdue.forEach(function (o) { L.push('・' + overdueLine(o, r.today)); });
    }
    if (r.sections.length > 1) {
      L.push('');
      L.push('■ 拠点の比較');
      r.sections.forEach(function (s) {
        var later = s.open.filter(function (it) { return it.done; }).length;
        L.push('・' + s.facility.name + ': 記録を書いた日 ' + s.visits.length + '、完了 ' + s.done.length + '、' +
          (r.to < r.today ? '期間末に未完了 ' + s.open.length + (later ? '(その後完了 ' + later + ')' : '') + '、うち期限切れ(' + label(r.today, r.today) + '時点) ' : '未完了 ' + s.open.length + '、うち期限切れ ') + s.overdue);
      });
    }
    r.sections.forEach(function (s) {
      L.push('');
      L.push('■ ' + s.facility.name + (s.visits.length ? '(記録日 ' + s.visits.map(function (d) { return label(d, r.today); }).join('、') + ')' : '(この期間に書いた記録はなし)'));
      if (s.decisions.length) { L.push('決めたこと'); s.decisions.forEach(function (it) { L.push('・' + it.text + '(' + on(it, r.today) + ')'); }); }
      if (s.done.length) { L.push('完了'); s.done.forEach(function (it) { L.push('・' + it.text + '(' + label(doneDate(it), r.today) + ')'); }); }
      if (s.open.length) { L.push(r.to < r.today ? '期間末に未完了' : '未完了'); s.open.forEach(function (it) { L.push('・' + taskLine(it, r.today)); }); }
      if (s.notes.length) { L.push('気づき'); s.notes.forEach(function (it) { L.push('・' + it.text + '(' + on(it, r.today) + ')'); }); }
    });
    if (r.good.length) {
      L.push('');
      L.push('■ 良い取り組みと展開');
      r.good.forEach(function (g) {
        L.push('・' + g.item.text + '(' + g.origin.name + ')');
        var st = g.spread.filter(function (s) { return s.status !== 'none'; })
          .map(function (s) { return s.facility.name + ' ' + SPREAD[s.status]; });
        L.push('  展開: ' + (st.length ? st.join('、') : 'まだありません'));
      });
    }
    return L.join('\n');
  }

  /* ---------- CSV ---------- */
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    // 表計算ソフトが数式として実行しないように、先頭の = + - @(全角を含む)やタブ・改行の前に ' を置く
    if (/^[\s\u3000]*[=+\-@＝＋－＠]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function toCSV(data) {
    var byId = {};
    data.facilities.forEach(function (f) { byId[f.id] = f; });
    var rows = [['拠点', '種別', '記録日', '区分', '内容', '担当', '担当者', '期限', '優先', '状態', '完了日', '経過', '良い取り組み', '展開']];
    data.items.slice().sort(function (a, b) { return itemDate(a) < itemDate(b) ? -1 : 1; }).forEach(function (it) {
      var f = byId[it.facilityId] || {};
      var task = it.type === 'task';
      var spread = it.spread ? Object.keys(it.spread).map(function (id) {
        var s = it.spread[id];
        return byId[id] && s && SPREAD[s.status] && s.status !== 'none' ? byId[id].name + ':' + SPREAD[s.status] : '';
      }).filter(Boolean).join(' / ') : '';
      rows.push([
        f.name, f.kind, itemDate(it), TYPES[it.type] || TYPES.note, it.text,
        task ? (OWNERS[it.owner] || OWNERS.site) : '', it.who || '', task ? it.due || '' : '',
        it.priority === 'high' ? '優先' : '', task ? (it.done ? '完了' : '未完了') : '', doneDate(it),
        logs(it).map(function (l) { return l.date + ' ' + l.text; }).join(' / '),
        it.good ? '○' : '', spread
      ]);
    });
    // BOM と CRLF(Excel で文字化けしないように)
    return '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  /* ---------- 読み込み ---------- */
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function safeId(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(s) && s !== '__proto__'; }
  function str(v) { return typeof v === 'string' ? v : v == null ? '' : String(v); }

  /**
   * 保存データ・書き出しファイルを読める形にそろえる。v1 もそのまま読める。
   * 知らない項目は残す。読めない行は skipped に数える(呼び出し側が元データを退避して知らせる)。
   * 全体の形が違うときは null。
   */
  function normalize(raw) {
    if (!isObj(raw) || !Array.isArray(raw.facilities) || !Array.isArray(raw.items)) return null;
    var skipped = 0, ids = {};
    var facilities = [];
    raw.facilities.forEach(function (f) {
      if (!isObj(f) || !safeId(f.id) || ids[f.id]) { skipped++; return; }
      ids[f.id] = true;
      facilities.push(Object.assign({}, f, {
        name: str(f.name) || '名前のない拠点', leader: str(f.leader),
        kind: str(f.kind) || 'その他', createdAt: str(f.createdAt)
      }));
    });
    var seen = {};
    var items = [];
    raw.items.forEach(function (it) {
      if (!isObj(it) || !safeId(it.id) || seen[it.id] || !ids[it.facilityId] || !str(it.text)) { skipped++; return; }
      seen[it.id] = true;
      var o = Object.assign({}, it, {
        type: Object.prototype.hasOwnProperty.call(TYPES, it.type) ? it.type : 'note',
        text: str(it.text), createdAt: str(it.createdAt)
      });
      if (o.type === 'task') {
        o.owner = o.owner === 'hq' ? 'hq' : 'site';
        o.due = isDate(o.due) ? o.due : null;
        o.done = !!o.done;
      }
      if (o.who != null) o.who = str(o.who);
      items.push(o);
    });
    var notes = {};
    if (isObj(raw.reportNotes)) Object.keys(raw.reportNotes).forEach(function (k) {
      if (/^\d{4}-\d{2}$/.test(k) && typeof raw.reportNotes[k] === 'string') notes[k] = raw.reportNotes[k];
    });
    var data = { facilities: facilities, items: items, reportNote: str(raw.reportNote), reportNotes: notes };
    return { data: data, skipped: skipped };
  }

  /* ---------- 架空の見本(今日を基準に日付を組む) ---------- */
  function sampleData(today) {
    function at(n) { return addDays(today, n); }
    function iso(d) { return d + 'T10:00:00'; }
    var facilities = [
      { id: 's_f1', name: '見本クリニックA', leader: 'A', kind: 'クリニック', createdAt: iso(at(-90)) },
      { id: 's_f2', name: '見本デイサービスB', leader: 'B', kind: 'デイサービス', createdAt: iso(at(-89)) },
      { id: 's_f3', name: '見本訪問看護C', leader: 'C', kind: '訪問看護', createdAt: iso(at(-88)) }
    ];
    var n = 0;
    function item(fid, ago, type, text, more) {
      var it = { id: 's_i' + (++n), facilityId: fid, type: type, text: text, date: at(-ago), createdAt: iso(at(-ago)) };
      if (type === 'task') Object.assign(it, { owner: 'site', due: null, done: false });
      return Object.assign(it, more || {});
    }
    var items = [
      item('s_f1', 21, 'task', 'リハ室の予約枠の見直し案を作る', { who: 'Aさん', due: at(-3), priority: 'high', log: [{ date: at(-7), text: '現状の枠と待ち時間を集計中' }] }),
      item('s_f1', 21, 'decision', '朝礼では単位数ではなく実施率を共有する'),
      item('s_f1', 7, 'task', '新人PTの面談日程を調整する', { owner: 'hq', who: 'Dさん', due: at(2) }),
      item('s_f1', 7, 'note', '受付の掲示物が古い。更新の担当が決まっていない'),
      item('s_f2', 28, 'task', '送迎ルート再編の試算を出す', { owner: 'hq', who: '事務 Eさん' }),
      item('s_f2', 14, 'decision', '月次の打ち合わせは第2火曜16時に固定する'),
      item('s_f2', 14, 'task', '稼働率の報告様式をそろえる', { who: 'Bさん', due: at(10) }),
      item('s_f2', 14, 'note', '申し送りを始業前5分の立ち話にしてから、連絡漏れが話題にならない', {
        good: true, spread: { s_f1: { status: 'doing', date: at(-7) }, s_f3: { status: 'planned', date: at(-5) } }
      }),
      item('s_f3', 10, 'task', 'オンコール手当の規程を確認して回答する', { owner: 'hq', who: 'Dさん', due: at(3), priority: 'high' }),
      item('s_f3', 10, 'note', '記録の入力に時間がかかる、と現場から'),
      item('s_f3', 24, 'task', '緊急時の連絡先の一覧を更新する', { who: 'Cさん', due: at(-12), done: true, doneAt: iso(at(-5)) })
    ];
    return { facilities: facilities, items: items, reportNote: '', reportNotes: {} };
  }

  return {
    TYPES: TYPES, OWNERS: OWNERS, KINDS: KINDS, SPREAD: SPREAD, STALE_DAYS: STALE_DAYS,
    dateStr: dateStr, isDate: isDate, addDays: addDays, daysBetween: daysBetween, label: label,
    itemDate: itemDate, doneDate: doneDate, logs: logs, isOpen: isOpen, isOverdue: isOverdue,
    isDueSoon: isDueSoon, isStale: isStale, lastMoved: lastMoved, sortTasks: sortTasks,
    followUps: followUps, visitDates: visitDates, briefing: briefing, report: report,
    goodPractices: goodPractices, taskLine: taskLine, overdueLine: overdueLine, reportText: reportText, period: period,
    csvCell: csvCell, toCSV: toCSV, normalize: normalize, sampleData: sampleData
  };
});
