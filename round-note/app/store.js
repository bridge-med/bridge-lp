/* =========================================================================
 * 本部長の巡回手帖 — store.js
 * 端末内の保存と、書き換えの操作。UI(app.js)はここを通してデータを扱う。
 * キー:
 *   round-note:v1          自分の記録(v1 から変えない)
 *   round-note:v1:notes    所見(月ごと)。旧版は知らないキーを消さないので、旧版へ戻しても残る
 *   round-note:v1:by       報告に載せる作成した人の名前(旧版は使わない)
 *   round-note:v1:v1copy   v1 の形のまま残した控え(最初に書き換える前に一度だけ)
 *   round-note:v1:before   読み込み・全削除の直前の控え(全体を戻すため)
 *   round-note:v1:removed  1件ずつ・拠点ごとに削除した行(削除した分だけを戻すため。直近20回)
 *   round-note:v1:broken-* 読めなかった保存内容の退避
 *   round-note:sample      架空の見本(自分の記録とは混ざらない)
 *   round-note:mode        'sample' の間は見本を表示する
 * ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.createStore = factory(root.RN);
})(this, function (RN) {
  'use strict';

  var KEY = 'round-note:v1';
  var V1COPY = KEY + ':v1copy';
  var BEFORE = KEY + ':before';
  var REMOVED = KEY + ':removed';
  var SAMPLE = 'round-note:sample';
  var NOTES = ':notes';
  var BY = KEY + ':by';
  var MODE = 'round-note:mode';

  return function createStore(storage, now) {
    now = now || function () { return new Date(); };
    var data = { facilities: [], items: [], reportNote: '', reportNotes: {} };
    var saveError = ''; // 直前の保存が失敗している間の注意
    var sample = false;
    var problem = '';   // 画面に出し続ける注意(保存内容が読めない)
    var locked = false; // 読めない内容を退避できないときは、上書きしない
    var good = '';      // 最後に保存できた(読み込んだ)内容。保存に失敗したら、ここへ戻す
    // 保存できなかった所見。{ text, base: 書き始めた時点で保存されていた文 }。保存できるまで残す
    var unsavedNotes = {};
    var mergedNote = ''; // 別のタブの所見と両方を残した月("YYYY-MM")

    function today() { return RN.dateStr(now()); }
    function uid(p) { return p + '_' + now().getTime().toString(36) + Math.random().toString(36).slice(2, 8); }
    function get(k) { try { return storage.getItem(k); } catch (e) { return null; } }
    function set(k, v) { try { storage.setItem(k, v); return true; } catch (e) { return false; } }
    function del(k) { try { storage.removeItem(k); } catch (e) {} }
    function key() { return sample ? SAMPLE : KEY; }
    function serialize() {
      return JSON.stringify({ v: 2, facilities: data.facilities, items: data.items, reportNote: data.reportNote, reportNotes: data.reportNotes });
    }
    function pending() { var k = key(); return unsavedNotes[k] || (unsavedNotes[k] = {}); }
    function storedNote(month) {
      try {
        var raw = get(key() + NOTES);
        var notes = raw ? JSON.parse(raw) : JSON.parse(good).reportNotes;
        return typeof notes[month] === 'string' ? notes[month] : '';
      } catch (e) { return ''; }
    }
    /** 別の文があるときは、どちらも捨てずにつなぐ */
    function both(month, theirs, mine) {
      if (!theirs || !mine || theirs === mine) return mine || theirs;
      mergedNote = month;
      return theirs + '\n' + mine;
    }
    /** 端末に書く。所見は別のキーに置く。本体が書けなければ所見も元に戻す */
    function write() {
      var main = JSON.stringify({ v: 2, facilities: data.facilities, items: data.items, reportNote: data.reportNote });
      var nk = key() + NOTES, before = get(nk), notes = JSON.stringify(data.reportNotes);
      var changed = notes !== (before || '{}');
      if (changed && !set(nk, notes)) return false;
      if (set(key(), main)) return true;
      if (changed) { if (before === null) del(nk); else set(nk, before); }
      return false;
    }

    function load() {
      data = { facilities: [], items: [], reportNote: '', reportNotes: {} };
      problem = '';
      locked = false;
      sample = get(MODE) === 'sample';
      var raw = get(key());
      var notes = null, noteRaw = get(key() + NOTES);
      if (noteRaw) {
        try {
          var parsed = JSON.parse(noteRaw);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('notes');
          notes = RN.normalize({ facilities: [], items: [], reportNotes: parsed }).data.reportNotes;
        } catch (e) {
          var saved = store.brokenCopies().some(function (b) { return b.raw === noteRaw; }) ||
            set(KEY + ':broken-' + now().getTime() + '-notes', noteRaw);
          locked = !saved;
          problem = '保存していた所見を読み取れませんでした。' +
            (saved ? '元の内容は端末に退避してあります。「データ」から書き出せます。' : '退避する空きがないため、上書きを止めています。');
        }
      }
      if (!raw) { if (notes) data.reportNotes = notes; good = serialize(); return; }
      var res = null;
      try { res = RN.normalize(JSON.parse(raw)); } catch (e) {}
      if (!res || res.skipped) {
        // 同じ内容は1回だけ退避する
        var kept = store.brokenCopies().some(function (b) { return b.raw === raw; }) ||
          set(KEY + ':broken-' + now().getTime(), raw);
        locked = locked || !kept;
        problem = (res ? '保存内容の一部(' + res.skipped + '件)を読み取れませんでした。' : '保存内容を読み取れませんでした。') +
          (kept ? '元の内容は端末に退避してあります。「データ」から書き出せます。' : '退避する空きがないため、上書きを止めています。');
      }
      if (res) data = res.data;
      if (notes) data.reportNotes = Object.assign({}, data.reportNotes, notes);
      // 期間を持たない所見(以前の形)は、今月分として引き継ぐ
      if (data.reportNote && !Object.keys(data.reportNotes).length) {
        data.reportNotes[today().slice(0, 7)] = data.reportNote;
        data.reportNote = '';
      }
      good = serialize();
    }

    /** 保存できなければメモリを戻す。画面と端末の内容を食い違わせない */
    function save() {
      var cur = get(key());
      if (!locked && !sample && cur && !get(V1COPY) && !/^\{"v":2,/.test(cur)) set(V1COPY, cur);
      var waiting = pending(), merged = mergedNote;
      Object.keys(waiting).forEach(function (m) {
        var w = waiting[m], cur = storedNote(m);
        var t = cur === w.base ? w.text : both(m, cur, w.text);
        if (t) data.reportNotes[m] = t; else delete data.reportNotes[m];
      });
      if (!locked && write()) { good = serialize(); unsavedNotes[key()] = {}; saveError = ''; return true; }
      mergedNote = merged;
      data = JSON.parse(good);
      delete data.v;
      saveError = 'この端末に保存できなかったため、直前の操作は反映していません。書いた文は閉じる前にコピーし、空き容量を確かめて、もう一度押してください。';
      return false;
    }

    /** 中身を丸ごと置き換える(読み込み・全削除・控え)。keep なら未保存の所見は置き換え先に足す */
    function swap(next, keep) {
      var waiting = pending(), merged = mergedNote;
      unsavedNotes[key()] = {};
      data = next;
      if (keep) Object.keys(waiting).forEach(function (m) {
        var t = both(m, data.reportNotes[m] || '', waiting[m].text);
        if (t) data.reportNotes[m] = t;
      });
      if (save()) return true;
      unsavedNotes[key()] = waiting;
      mergedNote = merged;
      return false;
    }

    function find(list, id) {
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }
    function text(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }

    /** 読み込み・全削除の前に、いまの内容を控える。控えられないときは実行しない */
    function snapshot() {
      if (sample) return true;
      if (!data.facilities.length && !data.items.length) return true;
      return set(BEFORE, JSON.stringify({ at: now().toISOString(), data: JSON.parse(serialize()) }));
    }
    /** 控えてから入れ替える。入れ替えられなかったら、控えも前のものに戻す(戻せる先を、いまと同じ内容で上書きしない) */
    function exchange(next, keep) {
      var before = get(BEFORE);
      if (!snapshot()) return false;
      if (swap(next, keep)) return true;
      if (before === null) del(BEFORE); else set(BEFORE, before);
      return false;
    }
    function readBefore() {
      try {
        var b = JSON.parse(get(BEFORE));
        var res = RN.normalize(b.data);
        return res ? { at: b.at, data: res.data } : null;
      } catch (e) { return null; }
    }
    function removedStack() {
      try { var a = JSON.parse(get(REMOVED)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    /** 消す行だけを控える。控えられないときは消さない */
    function remember(facility, index, items) {
      if (sample) return true;
      var stack = removedStack().concat({ at: now().toISOString(), facility: facility, index: index, items: items });
      return set(REMOVED, JSON.stringify(stack.slice(-20)));
    }
    /** 削除を控えてから保存する。保存できなければ、控えも元に戻す */
    function saveRemoval(before) {
      if (save()) return true;
      if (before === null) del(REMOVED); else set(REMOVED, before);
      return false;
    }

    var store = {
      get data() { return data; },
      get sample() { return sample; },
      get problem() { return saveError || problem; },
      get saveFailed() { return !!saveError || locked; },
      today: today,
      get mergedNote() { return mergedNote; },
      clearMerged: function () { mergedNote = ''; },
      reload: load,

      addFacility: function (d) {
        var f = {
          id: uid('f'), name: text(d.name, 40), leader: text(d.leader, 20),
          kind: RN.KINDS.indexOf(d.kind) >= 0 ? d.kind : 'その他', createdAt: now().toISOString()
        };
        if (!f.name) return null;
        data.facilities.push(f);
        return save() ? f : null;
      },
      updateFacility: function (id, d) {
        var f = find(data.facilities, id);
        if (!f) return false;
        if (text(d.name, 40)) f.name = text(d.name, 40);
        f.leader = text(d.leader, 20);
        if (d.kind) f.kind = d.kind;
        return save();
      },
      removeFacility: function (id) {
        var f = find(data.facilities, id);
        if (!f) return false;
        var mine = data.items.filter(function (it) { return it.facilityId === id; });
        var before = get(REMOVED);
        if (!remember(f, data.facilities.indexOf(f), mine)) return false;
        data.facilities = data.facilities.filter(function (f) { return f.id !== id; });
        data.items = data.items.filter(function (it) { return it.facilityId !== id; });
        return saveRemoval(before);
      },

      addItem: function (d) {
        var type = RN.TYPES[d.type] ? d.type : 'note';
        var it = {
          id: uid('i'), facilityId: d.facilityId, type: type, text: text(d.text, 500),
          date: RN.isDate(d.date) ? d.date : today(), createdAt: now().toISOString()
        };
        if (!it.text || !find(data.facilities, it.facilityId)) return null;
        if (type === 'task') {
          it.owner = d.owner === 'hq' ? 'hq' : 'site';
          it.who = text(d.who, 30);
          it.due = RN.isDate(d.due) ? d.due : null;
          if (d.priority) it.priority = 'high';
          it.done = false;
        }
        data.items.push(it);
        return save() ? it : null;
      },
      updateItem: function (id, d) {
        var it = find(data.items, id);
        if (!it) return false;
        var oldDue = it.due || null;
        if (text(d.text, 500)) it.text = text(d.text, 500);
        if (RN.TYPES[d.type]) it.type = d.type;
        if (RN.isDate(d.date)) it.date = d.date;
        if (it.type === 'task') {
          it.owner = d.owner === 'hq' ? 'hq' : 'site';
          it.who = text(d.who, 30);
          it.due = RN.isDate(d.due) ? d.due : null;
          it.priority = d.priority ? 'high' : '';
          it.done = !!it.done;
          if (oldDue && it.due !== oldDue) {
            it.log = RN.logs(it).concat({
              date: today(),
              text: '期限を ' + RN.label(oldDue) + ' から ' + (it.due ? RN.label(it.due) : 'なし') + ' に変更'
            });
          }
        }
        return save();
      },
      removeItem: function (id) {
        var it = find(data.items, id);
        var before = get(REMOVED);
        if (!it || !remember(null, 0, [it])) return false;
        data.items = data.items.filter(function (it) { return it.id !== id; });
        return saveRemoval(before);
      },
      toggleTask: function (id) {
        var it = find(data.items, id);
        if (!it || it.type !== 'task') return null;
        it.done = !it.done;
        it.doneAt = it.done ? now().toISOString() : null;
        return save() ? it : null;
      },
      addLog: function (id, t) {
        var it = find(data.items, id);
        t = text(t, 200);
        if (!it || !t) return false;
        it.log = RN.logs(it).concat({ date: today(), text: t });
        return save();
      },
      toggleGood: function (id) {
        var it = find(data.items, id);
        if (!it) return null;
        it.good = !it.good; // 外しても展開の記録は残し、付け直せば戻る
        return save() ? it : null;
      },
      setSpread: function (itemId, facilityId, status) {
        var it = find(data.items, itemId);
        if (!it || !find(data.facilities, facilityId) || !RN.SPREAD[status]) return false;
        var sp = Object.assign({}, it.spread);
        if (status === 'none') delete sp[facilityId];
        else sp[facilityId] = { status: status, date: today() };
        it.spread = sp;
        return save();
      },
      /** 所見・相談は月ごと("YYYY-MM"。報告の終了日の月) */
      reportNote: function (month) {
        var w = pending();
        return Object.prototype.hasOwnProperty.call(w, month) ? w[month].text : data.reportNotes[month] || '';
      },
      setReportNote: function (month, t) {
        // 欄の上限は2000字。両方を残した文はそれより長くなるので、ここでは切らない
        t = String(t || '').slice(0, 10000);
        var w = pending();
        w[month] = { text: t, base: w[month] ? w[month].base : storedNote(month) };
        return save();
      },

      /* ---------- 見本 ---------- */
      startSample: function () {
        var seed = RN.sampleData(today());
        del(SAMPLE + NOTES);
        delete unsavedNotes[SAMPLE];
        if (!set(SAMPLE, JSON.stringify({ v: 2, facilities: seed.facilities, items: seed.items, reportNote: '' }))) return false;
        if (!set(MODE, 'sample')) { del(SAMPLE); return false; }
        load();
        return true;
      },
      endSample: function () { del(MODE); del(SAMPLE); del(SAMPLE + NOTES); delete unsavedNotes[SAMPLE]; load(); },

      /* ---------- 入出力 ---------- */
      exportJSON: function () {
        return JSON.stringify({
          app: 'round-note', v: 2, exportedAt: now().toISOString(), sample: sample || undefined,
          facilities: data.facilities, items: data.items, reportNotes: data.reportNotes
        }, null, 1);
      },
      /** ファイルの中身を確かめる(まだ書き換えない) */
      inspect: function (json) {
        var parsed;
        try { parsed = JSON.parse(String(json).replace(/^\uFEFF/, '')); } catch (e) { return { error: 'JSON として読めないファイルです' }; }
        if (parsed && parsed.sample) return { error: '架空の見本の書き出しは読み込めません' };
        var res = RN.normalize(parsed);
        if (!res) return { error: '巡回手帖の書き出しファイルではありません' };
        if (!res.data.facilities.length) return { error: '拠点が1件も入っていません' };
        return res;
      },
      replaceAll: function (next) {
        return sample ? false : exchange(next, true);
      },
      clearAll: function () {
        return exchange({ facilities: [], items: [], reportNote: '', reportNotes: {} });
      },
      /** 控え・退避も含めて、この道具の保存内容をすべて消す。戻せない */
      purgeAll: function () {
        if (sample) return false;
        unsavedNotes = {};
        [KEY, KEY + NOTES, BY, V1COPY, BEFORE, REMOVED].concat(store.brokenCopies().map(function (b) { return b.key; })).forEach(del);
        load();
        return ![KEY, KEY + NOTES, BY, V1COPY, BEFORE, REMOVED].some(function (k) { return get(k) !== null; });
      },
      /** 報告に載せる作成した人。見本の間は使わない */
      reportBy: function () { return sample ? '' : get(BY) || ''; },
      setReportBy: function (v) {
        if (sample) return true;
        if (v) return set(BY, v);
        del(BY);
        return get(BY) === null;
      },
      hasCopies: function () {
        return !sample && (!!get(V1COPY) || !!get(BEFORE) || !!get(REMOVED) || store.brokenCopies().length > 0);
      },
      /** 直前に削除した分 */
      lastRemoved: function () {
        var stack = sample ? [] : removedStack();
        return stack[stack.length - 1] || null;
      },
      /** 削除した行だけを戻す。あとから書いた記録はそのまま */
      undoRemove: function () {
        var stack = removedStack(), e = stack.pop();
        if (!e || sample) return false;
        if (e.facility && !find(data.facilities, e.facility.id)) data.facilities.splice(e.index, 0, e.facility);
        if ((e.items || []).some(function (it) { return !find(data.facilities, it.facilityId); })) return false;
        e.items.forEach(function (it) { if (!find(data.items, it.id)) data.items.push(it); });
        if (!save()) return false;
        set(REMOVED, JSON.stringify(stack));
        return true;
      },
      /** 控えの日時と、いまとの差。控えがなければ null */
      beforeInfo: function () {
        var b = sample ? null : readBefore();
        if (!b) return null;
        return {
          at: b.at, facilities: b.data.facilities.length, items: b.data.items.length,
          lost: data.items.filter(function (it) { return !find(b.data.items, it.id); }).length
        };
      },
      /** 直前の控えと、いまの内容を入れ替える */
      restoreBefore: function () {
        var b = sample ? null : readBefore();
        if (!b) return false;
        var cur = JSON.stringify({ at: now().toISOString(), data: JSON.parse(serialize()) });
        if (!swap(b.data, true)) return false;
        set(BEFORE, cur);
        return true;
      },
      brokenCopies: function () {
        var out = [];
        try {
          for (var i = 0; i < storage.length; i++) {
            var k = storage.key(i);
            if (k && k.indexOf(KEY + ':broken-') === 0) out.push({ key: k, raw: get(k) });
          }
        } catch (e) {}
        return out;
      }
    };

    load();
    // 保存できない端末は、書き始める前に知らせる
    if (set('round-note:probe', '1')) del('round-note:probe');
    else saveError = 'このブラウザには、いま保存できません。記録を残すには、空き容量、Cookie とサイトデータの許可、プライベートブラウズを確かめて開き直してください。';
    return store;
  };
});
