/* =========================================================================
 * 本部長の巡回手帖 — store.js
 * 端末内の保存と、書き換えの操作。UI(app.js)はここを通してデータを扱う。
 * キー:
 *   round-note:v1          自分の記録(v1 から変えない)
 *   round-note:v1:v1copy   v1 の形のまま残した控え(最初に書き換える前に一度だけ)
 *   round-note:v1:before   読み込み・削除の直前の控え(元に戻すため)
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
  var SAMPLE = 'round-note:sample';
  var MODE = 'round-note:mode';

  return function createStore(storage, now) {
    now = now || function () { return new Date(); };
    var data = { facilities: [], items: [], reportNote: '' };
    var sample = false;
    var problem = '';   // 画面に出し続ける注意(読めない・保存できない)
    var locked = false; // 読めない内容を退避できないときは、上書きしない

    function today() { return RN.dateStr(now()); }
    function uid(p) { return p + '_' + now().getTime().toString(36) + Math.random().toString(36).slice(2, 8); }
    function get(k) { try { return storage.getItem(k); } catch (e) { return null; } }
    function set(k, v) { try { storage.setItem(k, v); return true; } catch (e) { return false; } }
    function del(k) { try { storage.removeItem(k); } catch (e) {} }
    function key() { return sample ? SAMPLE : KEY; }
    function serialize() {
      return JSON.stringify({ v: 2, facilities: data.facilities, items: data.items, reportNote: data.reportNote });
    }

    function load() {
      data = { facilities: [], items: [], reportNote: '' };
      problem = '';
      locked = false;
      sample = get(MODE) === 'sample';
      var raw = get(key());
      if (!raw) return;
      var res = null;
      try { res = RN.normalize(JSON.parse(raw)); } catch (e) {}
      if (!res || res.skipped) {
        // 同じ内容は1回だけ退避する
        var kept = store.brokenCopies().some(function (b) { return b.raw === raw; }) ||
          set(KEY + ':broken-' + now().getTime(), raw);
        locked = !kept;
        problem = (res ? '保存内容の一部(' + res.skipped + '件)を読み取れませんでした。' : '保存内容を読み取れませんでした。') +
          (kept ? '元の内容は端末に退避してあります。「データ」から書き出せます。' : '退避する空きがないため、上書きを止めています。');
      }
      if (res) data = res.data;
    }

    function save() {
      if (locked) return false;
      var cur = get(key());
      if (!sample && cur && !get(V1COPY) && !/^\{"v":2,/.test(cur)) set(V1COPY, cur);
      if (set(key(), serialize())) return true;
      problem = 'この端末に保存できませんでした。容量かブラウザの設定を確認し、「データ」から書き出してください。';
      return false;
    }

    function find(list, id) {
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }
    function text(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }

    /** 読み込み・削除の前に、いまの内容を控える。控えられないときは実行しない */
    function snapshot() {
      if (sample) return true;
      if (!data.facilities.length && !data.items.length) return true;
      return set(BEFORE, serialize());
    }

    var store = {
      get data() { return data; },
      get sample() { return sample; },
      get problem() { return problem; },
      today: today,
      reload: load,

      addFacility: function (d) {
        var f = {
          id: uid('f'), name: text(d.name, 40), leader: text(d.leader, 20),
          kind: RN.KINDS.indexOf(d.kind) >= 0 ? d.kind : 'その他', createdAt: now().toISOString()
        };
        if (!f.name) return null;
        data.facilities.push(f);
        save();
        return f;
      },
      updateFacility: function (id, d) {
        var f = find(data.facilities, id);
        if (!f) return;
        if (text(d.name, 40)) f.name = text(d.name, 40);
        f.leader = text(d.leader, 20);
        if (d.kind) f.kind = d.kind;
        save();
      },
      removeFacility: function (id) {
        if (!snapshot()) return false;
        data.facilities = data.facilities.filter(function (f) { return f.id !== id; });
        data.items = data.items.filter(function (it) { return it.facilityId !== id; });
        save();
        return true;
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
        save();
        return it;
      },
      updateItem: function (id, d) {
        var it = find(data.items, id);
        if (!it) return;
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
        save();
      },
      removeItem: function (id) {
        if (!snapshot()) return false;
        data.items = data.items.filter(function (it) { return it.id !== id; });
        save();
        return true;
      },
      toggleTask: function (id) {
        var it = find(data.items, id);
        if (!it || it.type !== 'task') return null;
        it.done = !it.done;
        it.doneAt = it.done ? now().toISOString() : null;
        save();
        return it;
      },
      addLog: function (id, t) {
        var it = find(data.items, id);
        t = text(t, 200);
        if (!it || !t) return false;
        it.log = RN.logs(it).concat({ date: today(), text: t });
        save();
        return true;
      },
      toggleGood: function (id) {
        var it = find(data.items, id);
        if (!it) return null;
        it.good = !it.good; // 外しても展開の記録は残し、付け直せば戻る
        save();
        return it;
      },
      setSpread: function (itemId, facilityId, status) {
        var it = find(data.items, itemId);
        if (!it || !find(data.facilities, facilityId) || !RN.SPREAD[status]) return;
        var sp = Object.assign({}, it.spread);
        if (status === 'none') delete sp[facilityId];
        else sp[facilityId] = { status: status, date: today() };
        it.spread = sp;
        save();
      },
      setReportNote: function (t) { data.reportNote = String(t || '').slice(0, 2000); save(); },

      /* ---------- 見本 ---------- */
      startSample: function () {
        var seed = RN.sampleData(today());
        if (!set(SAMPLE, JSON.stringify({ v: 2, facilities: seed.facilities, items: seed.items, reportNote: '' }))) return false;
        if (!set(MODE, 'sample')) return false;
        load();
        return true;
      },
      endSample: function () { del(MODE); del(SAMPLE); load(); },

      /* ---------- 入出力 ---------- */
      exportJSON: function () {
        return JSON.stringify({
          app: 'round-note', v: 2, exportedAt: now().toISOString(), sample: sample || undefined,
          facilities: data.facilities, items: data.items, reportNote: data.reportNote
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
        if (sample) return false;
        if (!snapshot()) return false;
        data = next;
        return save();
      },
      clearAll: function () {
        if (!snapshot()) return false;
        data = { facilities: [], items: [], reportNote: '' };
        save();
        return true;
      },
      hasBefore: function () { return !sample && !!get(BEFORE); },
      /** 直前の控えと、いまの内容を入れ替える */
      restoreBefore: function () {
        var raw = get(BEFORE);
        if (!raw || sample) return false;
        var res = null;
        try { res = RN.normalize(JSON.parse(raw)); } catch (e) {}
        if (!res) return false;
        var cur = serialize();
        data = res.data;
        if (!save()) return false;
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
    return store;
  };
});
