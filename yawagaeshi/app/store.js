/* =========================================================================
 * やわ返 — store.js
 * データモデル・ローカル永続化・履歴/お気に入り・状態購読(pub/sub)。
 * UI(app.js)はこの層だけを通じてデータを読み書きする。
 * 返信文の「生成」は store ではなく replyService.js が担当（責務分離）。
 *
 * 型(参考・JSDocで表現):
 *   Relationship   : "患者・ご家族"|"他部署"|"取引先"|"上司"|"同僚"|"部下"|"友人"|"家族"|"その他"
 *   ReplyChannel   : "メール"|"Slack"|"LINE"|"DM"|"その他"
 *   ReplyTone      : "やわらかく"|"丁寧に"|"短く"|"きっぱり"|"催促"|"断る"|"謝る"|"感情を抜く"
 *   ReplyLength    : "短め"|"普通"|"丁寧に長め"
 *   ReplySuggestion: { id, label:"やわらかめ"|"ちょうどいい"|"短め", text, note?, isFavorite? }
 *   ReplyRiskCheck : { coldness, pressure, length, comment }   // 各 1〜3
 *   ReplyHistoryItem:{ id, createdAt, originalMessage?, userIntent, relationship?,
 *                      channel, tones[], length, suggestions[], selectedText?, riskCheck? }
 * ========================================================================= */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'yawagaeshi:v1';

  /** 相手との関係 */
  var RELATIONSHIPS = ['患者・ご家族', '取引先', '上司', '同僚', '部下', '他部署', '友人', '家族', 'その他'];
  /** 利用チャネル */
  var CHANNELS = ['メール', 'Slack', 'LINE', 'DM', 'その他'];
  /** トーン（複数選択） */
  var TONES = ['やわらかく', '丁寧に', '短く', 'きっぱり', '催促', '断る', '謝る', '感情を抜く'];
  /** 文章の長さ（単一選択） */
  var LENGTHS = ['短め', '普通', '丁寧に長め'];

  // ---- 内部状態 ------------------------------------------------------------
  var state = { history: [] };
  var listeners = [];

  // ---- ユーティリティ ------------------------------------------------------
  function uid(prefix) {
    return (prefix || 'y_') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ---- 永続化 --------------------------------------------------------------
  /* 画面が落ちない形にそろえる。読めない行は数えて、元の内容は控えに残す */
  function clean(list) {
    var lost = 0;
    var out = list.filter(function (h) {
      var ok = h && typeof h === 'object' && typeof h.id === 'string';
      if (!ok) lost++;
      return ok;
    });
    out.forEach(function (h) {
      if (!Array.isArray(h.tones)) h.tones = [];
      h.suggestions = Array.isArray(h.suggestions) ? h.suggestions.filter(function (s) { return s && typeof s.text === 'string'; }) : [];
    });
    return { list: out, lost: lost };
  }
  function backup(raw) {
    try { global.localStorage.setItem(STORAGE_KEY + ':bak', raw); } catch (e) {}
  }

  function load() {
    var raw = null;
    try {
      raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) { state.history = []; return true; }
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.history)) {
        var c = clean(parsed.history);
        state.history = c.list;
        if (c.lost) backup(raw);
        return true;
      }
    } catch (e) {
      /* 読めないデータは、下で控えを残す */
    }
    if (raw) { backup(raw); state.history = []; }
    return false;
  }

  /* 別のタブで増えた分を消さないように、書き換える前に読み直す。
     保存できていない下書きがある間は、読み直すと消えるので読み直さない */
  var unsaved = false;
  function sync() { if (!unsaved) load(); }

  function save() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ history: state.history, v: 1 }));
      unsaved = false;
      return true;
    } catch (e) {
      /* 保存できない端末でも下書きは使えるようにし、呼び出し側が「保存できていない」と伝える */
      unsaved = true;
      return false;
    }
  }

  /* 消す・印を付ける操作は、保存できなければ元に戻す。画面と端末の内容を食い違わせない */
  function commit(change) {
    sync();
    var before = JSON.stringify(state.history), was = unsaved;
    change();
    if (save()) return true;
    state.history = JSON.parse(before);
    unsaved = was;
    return false;
  }

  // ---- 取得 ----------------------------------------------------------------
  /** 履歴（新しい順） */
  function history() {
    return state.history.slice().sort(function (a, b) {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function getHistory(id) {
    for (var i = 0; i < state.history.length; i++) if (state.history[i].id === id) return state.history[i];
    return null;
  }

  /** お気に入りに入れた返信案を、親情報つきで横断的に集める */
  function favorites() {
    var out = [];
    history().forEach(function (h) {
      (h.suggestions || []).forEach(function (s) {
        if (s.isFavorite) {
          out.push({
            suggestion: s,
            historyId: h.id,
            createdAt: h.createdAt,
            channel: h.channel,
            relationship: h.relationship,
            tones: h.tones
          });
        }
      });
    });
    return out;
  }

  /** タイトル（履歴一覧の見出し）を内容から導出 */
  function deriveTitle(it) {
    var t = it.tones || [];
    if (t.indexOf('謝る') >= 0) return '謝罪文';
    if (t.indexOf('断る') >= 0) return '断り文';
    if (t.indexOf('催促') >= 0) return '催促文';
    var s = (it.userIntent || '').replace(/\s+/g, ' ').trim();
    if (s) return s.length > 14 ? s.slice(0, 14) + '…' : s;
    return '返信文';
  }

  /** 履歴一覧用の抜粋（選択文 or 1案目の先頭） */
  function excerptOf(it) {
    var base = it.selectedText || (it.suggestions && it.suggestions[0] && it.suggestions[0].text) || '';
    base = base.replace(/\s+/g, ' ').trim();
    return base.length > 48 ? base.slice(0, 48) + '…' : base;
  }

  /** 履歴検索（意図・相手の文・本文・タイトル・チャネルを対象） */
  function searchHistory(query) {
    var q = (query || '').trim().toLowerCase();
    var list = history();
    if (!q) return list;
    return list.filter(function (h) {
      var hay = [
        deriveTitle(h), h.userIntent, h.originalMessage, h.channel, h.relationship,
        (h.tones || []).join(' '),
        (h.suggestions || []).map(function (s) { return s.text; }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  // ---- 変更系 --------------------------------------------------------------
  /**
   * 生成結果を履歴に保存する。
   * @param {object} request ReplyRequest
   * @param {object} result  ReplyGenerateResult（suggestions, riskCheck）
   * @returns {string} 作成された履歴ID
   */
  function addGeneration(request, result) {
    var item = {
      id: uid(),
      createdAt: new Date().toISOString(),
      originalMessage: request.originalMessage || '',
      userIntent: request.userIntent || '',
      relationship: request.relationship || '',
      channel: request.channel || 'その他',
      tones: (request.tones || []).slice(),
      length: request.length || '普通',
      suggestions: (result.suggestions || []).map(function (s) {
        return { id: uid('s_'), label: s.label, text: s.text, note: s.note || '', isFavorite: false };
      }),
      selectedText: '',
      riskCheck: result.riskCheck || null
    };
    sync();
    state.history.unshift(item);
    save();
    emit();
    return item.id;
  }

  /** 返信案のテキスト等を差し替える（「もっと丁寧に / もっと短く」用）。保存できなくても画面には反映し、false を返す */
  function updateSuggestion(historyId, suggestionId, patch) {
    sync();
    var h = getHistory(historyId);
    if (!h) return false;
    (h.suggestions || []).forEach(function (s) {
      if (s.id === suggestionId) {
        if (patch.text != null) s.text = patch.text;
        if (patch.note != null) s.note = patch.note;
      }
    });
    var ok = save();
    emit();
    return ok;
  }

  /** お気に入りの ON/OFF を切り替える。保存できなければ null */
  function toggleFavorite(historyId, suggestionId) {
    var now = false;
    var ok = commit(function () {
      var h = getHistory(historyId);
      ((h && h.suggestions) || []).forEach(function (s) {
        if (s.id === suggestionId) { s.isFavorite = !s.isFavorite; now = s.isFavorite; }
      });
    });
    emit();
    return ok ? now : null;
  }

  /** 送信前チェック用に「採用した文」を保存する */
  function setSelected(historyId, text, riskCheck) {
    sync();
    var h = getHistory(historyId);
    if (!h) return false;
    h.selectedText = text;
    if (riskCheck) h.riskCheck = riskCheck;
    var ok = save();
    emit();
    return ok;
  }

  function removeHistory(id) {
    var ok = commit(function () {
      state.history = state.history.filter(function (h) { return h.id !== id; });
    });
    emit();
    return ok;
  }

  function clearAll() {
    var ok = commit(function () { state.history = []; });
    /* 「すべて消す」は、読めなかったときの控えも消す */
    if (ok) { try { global.localStorage.removeItem(STORAGE_KEY + ':bak'); } catch (e) {} }
    emit();
    return ok;
  }

  // ---- 購読 ----------------------------------------------------------------
  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
  }
  function emit() {
    listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  // ---- 初期化 --------------------------------------------------------------
  function init() {
    load();
  }

  // ---- 公開API -------------------------------------------------------------
  global.Store = {
    RELATIONSHIPS: RELATIONSHIPS,
    CHANNELS: CHANNELS,
    TONES: TONES,
    LENGTHS: LENGTHS,
    init: init,
    history: history,
    getHistory: getHistory,
    favorites: favorites,
    deriveTitle: deriveTitle,
    excerptOf: excerptOf,
    searchHistory: searchHistory,
    addGeneration: addGeneration,
    updateSuggestion: updateSuggestion,
    toggleFavorite: toggleFavorite,
    setSelected: setSelected,
    removeHistory: removeHistory,
    clearAll: clearAll,
    subscribe: subscribe,
    reload: sync,
    get unsaved() { return unsaved; }
  };
})(window);
