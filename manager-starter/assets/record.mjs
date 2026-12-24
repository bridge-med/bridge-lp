/* 端末に置く記録の共通の扱い。「最初の90日」(ninety)と、押して印を付けるチェックリスト(check)が使う。
   置くのは localStorage だけで、外へは送らない。
   ・読めない記録は、控えの場所へ写してから書く(黙って消さない)
   ・別のタブが書いていたら、自分が直した所だけを重ねる
   ・保存できなければ、閉じる前に知らせ、もう一度試せる
   recordOf … 保存の形。画面に依存しない(tests/ninety.test.mjs・check.test.mjs)
   connect  … 画面のつなぎ。操作の HTML は scripts/manager-starter/html.mjs の recordTools(tests/save.e2e.cjs) */

export const BACKUP_APP = 'bridge-manager-starter';

/* 端末の日付(YYYY-MM-DD) */
export const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* 文字の入った欄だけを残す */
export const strMap = (o) => {
  const out = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v) out[k] = v;
  }
  return out;
};
/* 三つの版の重ね方: was(最後に読み書きした内容)から自分が変えていれば mine、変えていなければ theirs */
export const pick = (was, mine, theirs) => (mine === was ? theirs : mine);
export const mergeMap = (was = {}, mine = {}, theirs = {}) => Object.fromEntries(
  [...new Set([was, mine, theirs].flatMap(Object.keys))].map((k) => [k, pick(was[k], mine[k], theirs[k])]).filter(([, v]) => v));

/* key: 置き場所 / kind・label: 控えの見分け / empty(): 空の記録 / clean(o): 読んだ中身を形に合わせる / merge(was, mine, theirs) */
export function recordOf({ key, kind, label, version = 1, empty, clean, merge }) {
  const isEmpty = (s) => JSON.stringify(s) === JSON.stringify(empty());

  /* unreadable が true のときは、呼び出し側が原文を backupKey に残してから書く */
  const load = (raw) => {
    if (raw == null || raw === '') return { state: empty(), unreadable: false };
    let o;
    try { o = JSON.parse(raw); } catch (e) { return { state: empty(), unreadable: true }; }
    if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== version) return { state: empty(), unreadable: true };
    return { state: clean(o), unreadable: false };
  };

  /* 端末へ書く。last は、画面の内容に取り込み済みの保存の原文。ほかのタブが書いていたら先に合わせ、
     合わせた相手の版を次の基準にする(書き込みに失敗しても、二度は合わせない)。keepBad(raw) は読めない原文を退避できたら true */
  const writeState = (store, last, state, keepBad) => {
    const out = { ok: false, state, last };
    try {
      const now = store.getItem(key);
      if (now !== out.last) {
        const theirs = load(now);
        if (!theirs.unreadable) out.state = merge(load(out.last).state, out.state, theirs.state);
        else if (!keepBad(now)) return out;
        out.last = now;
      }
      const next = JSON.stringify(out.state);
      store.setItem(key, next);
      out.last = next;
      out.ok = true;
    } catch (e) { /* 呼ぶ側が「保存できていない」と伝える */ }
    return out;
  };

  /* 控え(別の端末へ移す・手元に残す)。unread は、読み取れなかった前の記録の原文 */
  const toBackup = (state, unread) => JSON.stringify({ app: BACKUP_APP, kind, exported: new Date().toISOString(), state, ...(unread ? { unread } : {}) }, null, 1);
  const other = { ok: false, why: `「${label}」の控えではありません` };
  const readBackup = (text) => {
    let j;
    try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return other; }
    if (!j || j.app !== BACKUP_APP || j.kind !== kind) return other;
    const r = load(JSON.stringify(j.state ?? null));
    if (r.unreadable) return { ok: false, why: '控えの形式を読み取れません(新しい版で書き出した可能性があります)' };
    if (isEmpty(r.state)) return { ok: false, why: '控えに記録がありません' };
    return { ok: true, state: r.state };
  };

  return { key, backupKey: `${key}-backup`, label, other, empty, load, isEmpty, writeState, toBackup, readBackup };
}

/* 記録を画面につなぎ、保存の関数を返す。
   show(state, jump) … 記録を画面に出す。渡した state を直接書き替えて save() を呼ぶ。jump は、開いた・読み込んだ・消したとき
   rescue … 保存できないときに勧める、もう一つの残し方 / clearAsk … 消す前の確認 / today() … 控えのファイル名に使う日付 */
export function connect(rec, { show, rescue, clearAsk, today }) {
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('dNotice').textContent = t; $('dNotice').hidden = !t; $('dDataMsg').textContent = t; };
  const failed = `この端末に保存できていません。閉じる前に、控えを書き出すか、${rescue}。`;

  let state = rec.empty();
  let last = null;          /* 最後に読み書きした原文。保存できたときだけ進める */
  let unkept = null;        /* 読めない記録のうち、控えにまだ写せていないもの。写せるまで上書きしない */
  let dirty = false;        /* 画面の記録が、端末にまだ保存できていない */
  let beforeImport = null;  /* 読み込みを戻せるのは、次に何かが変わるまで(記入、消去、別のタブの更新) */

  const setDirty = (v) => { dirty = v; $('dSave').hidden = !v; $('dSaveText').textContent = v ? failed : ''; };
  const keep = (raw) => { try { localStorage.setItem(rec.backupKey, raw); unkept = null; } catch (e) { unkept = raw; } return unkept === null; };
  const dropUndo = () => { beforeImport = null; $('dUndo').hidden = true; };
  const put = (s, jump) => { state = s; show(state, jump); };

  /* 保存できたら true。失敗しても次の操作でまた試す */
  const save = () => {
    dropUndo();
    let ok = false;
    try {
      if (unkept === null || keep(unkept)) {
        const r = rec.writeState(localStorage, last, state, keep);
        const moved = r.state !== state;
        state = r.state; last = r.last; ok = r.ok;
        if (moved) show(state);
      }
    } catch (e) { /* localStorage に触れない端末 */ }
    setDirty(!ok);
    return ok;
  };

  const unreadNow = () => { try { return localStorage.getItem(rec.backupKey) || unkept; } catch (e) { return unkept; } };
  const exportFile = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rec.toBackup(state, unreadNow())], { type: 'application/json' }));
    a.download = `${rec.label}_控え_${today()}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('控えを書き出しました。別の端末では、この頁の「控えを読み込む」で開きます。');
  };
  $('dExport').addEventListener('click', exportFile);
  $('dSaveExport').addEventListener('click', exportFile);
  $('dRetry').addEventListener('click', () => {
    if (save()) say('この端末に保存しました。');
    else $('dSaveText').textContent = `もう一度試しましたが、保存できませんでした。${failed}`;
  });
  $('dUndo').addEventListener('click', () => {
    if (!beforeImport) return;
    put(beforeImport, true);
    say(save() ? '読み込む前の記録に戻しました。' : '読み込む前の内容に戻しましたが、この端末には保存できていません。');
  });
  $('dImport').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let r;
    try { r = file.size > 2e6 ? rec.other : rec.readBackup(await file.text()); } catch (err) { r = { ok: false, why: 'ファイルを読めませんでした' }; }
    if (!r.ok) { say(`${r.why}。いまの記録は変えていません。`); return; }
    if (!rec.isEmpty(state) && !confirm('いまの記録を、控えの内容に置き換えますか。すぐ後なら「元に戻す」で戻せます。')) return;
    const before = state;
    try { last = localStorage.getItem(rec.key); } catch (err) { /* 下の save が伝える */ }
    put(r.state, true);
    say(save() ? '控えを読み込みました。' : '控えを読み込みましたが、この端末には保存できていません。');
    beforeImport = before;
    $('dUndo').hidden = false;
  });
  $('dClear').addEventListener('click', () => {
    if (!confirm(clearAsk)) return;
    try { localStorage.removeItem(rec.key); localStorage.removeItem(rec.backupKey); } catch (e) {
      say('この端末の記録を消せませんでした。画面の内容もそのままです。');
      return;
    }
    last = null; unkept = null; setDirty(false); dropUndo();
    put(rec.empty(), true);
    say('記録を消しました。');
  });
  window.addEventListener('beforeunload', (e) => { if (dirty && !rec.isEmpty(state)) { e.preventDefault(); e.returnValue = ''; } });
  /* 同じ頁を2つのタブで開いたとき、古いほうで上書きしない。保存できていない自分の記入は残す */
  window.addEventListener('storage', (e) => {
    if (e.key !== rec.key && e.key !== null) return;
    dropUndo();
    if (dirty) { save(); return; }
    const r = rec.load(e.key === null ? null : e.newValue);
    if (r.unreadable) return;
    last = e.newValue;
    put(r.state);
  });

  /* 読み込み */
  try {
    const raw = localStorage.getItem(rec.key);
    const r = rec.load(raw);
    state = r.state;
    last = raw;
    if (r.unreadable) {
      if (keep(raw)) say('前の記録を読み取れなかったため、控えを端末に残して、空の状態で開いています。');
      else { setDirty(true); say('前の記録を読み取れず、控えを作る空きもありません。元の記録は変えていません。'); }
    }
  } catch (e) {
    setDirty(true);
  }
  show(state, true);
  return save;
}
