/* ================================================================
   医療管理実務ライブラリ — 書式の計算と入出力(画面に触れない部分)
   ブラウザ(sheet.mjs)・生成(scripts/medops)・テスト(medops/tests)が同じものを使う。
   ここは外部へ何も送らない。
   ================================================================ */

export const STORE_PREFIX = 'medops-sheet:';
export const VERSION = 1;

/* ---- 日付(時差の影響を受けないよう、UTC の年月日だけで計算する) ---- */
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
export const parseDate = (s) => {
  const m = ISO.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
};
const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => {
  const d = parseDate(s);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
/* 月の足し算。その月にない日は月末にそろえる(1/31 の 1か月後は 2/28 か 2/29) */
export const addMonths = (s, n) => {
  const d = parseDate(s);
  if (!d) return '';
  const y = d.getUTCFullYear(); const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))));
};
/* 「n か月以内」の末日。初日は数えず(民法140条)、翌日から暦で数える(民法143条)。
   起算日に応当する日の前日まで。応当する日がない月は、その月の末日。
   例: 2/28 の出来事の1か月以内は、3/1 から数えて 3/31。4/30 なら 5/31 */
export const monthsWithin = (s, n) => {
  const start = parseDate(addDays(s, 1));
  if (!start) return '';
  const y = start.getUTCFullYear(); const m = start.getUTCMonth() + n; const day = start.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, day > last ? last : day - 1)));
};
/* 「n か月前まで」: 期限の日と基準日の間を丸 n か月空ける早いほう。同じ日の前日(4/1 の6か月前までは 9/30) */
export const monthsBefore = (s, n) => addDays(addMonths(s, -n), -1);
/* 基準日から期限の日を出す。「10日以内」は基準日の翌日から数えて10日目 */
export const dueOf = (item, base) => {
  if (!parseDate(base)) return '';
  /* 月の初め(1)・半ば(15)・終わり(31 と書いて末日)。基準日が月の途中でも、その月の中の日にする */
  if (Number.isInteger(item.inMonth)) {
    const [y, m] = base.split('-').map(Number);
    return base.slice(0, 8) + String(Math.min(item.inMonth, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0');
  }
  if (Number.isInteger(item.nextMonth)) {
    const first = addMonths(base.slice(0, 8) + '01', 1);
    return first.slice(0, 8) + String(item.nextMonth).padStart(2, '0');
  }
  /* 「以内」の期限は民法の数え方。前もって済ませる目安(負の月)と「3か月後」は暦の同じ日 */
  if (Number.isInteger(item.m) && item.m < 0 && /前まで|より前/.test(item.when || '')) return monthsBefore(base, -item.m);
  /* incl は「退職の日以後1か月以内」のように、その日を1日目と数える期限 */
  if (Number.isInteger(item.m)) return item.m > 0 && /以内/.test(item.when || '') ? monthsWithin(item.incl ? addDays(base, -1) : base, item.m) : addMonths(base, item.m);
  if (Number.isInteger(item.d)) return addDays(base, item.d);
  return '';
};
/* 基準日の書式に「旧の側の最後の日」があるとき(model.end)、その日。自分で直していなければ基準日から計算する */
export const endOf = (model, state) => (model.end ? state.end || addDays(state.base, model.end.off) : '');
/* 確かめてほしい日付のとき、その理由(基準日だけを動かして、古い日付が残った場合を知らせる)。
   ふつうは基準日の前日か同日。model.end.before は、前に離れていてよい日(有給休暇の前の最終出勤日)で、後ろか3か月以上前だけを知らせる */
export const endOdd = (model, state) => {
  if (!model.end || !parseDate(state.base)) return '';
  const e = endOf(model, state); const name = model.baseLabel.replace(/\(.*/, '');
  if (model.end.before) return e > state.base ? `${name}より後の日です。` : e < addMonths(state.base, -3) ? `${name}の3か月以上前の日です。` : '';
  return [addDays(state.base, -1), state.base].includes(e) ? '' : `${name}の前日でも同日でもありません。`;
};
/* 行の期限。from:'end' の行(旧の側の届出)は、最後の日から数える */
export const dueIn = (model, state, item) => dueOf(item, item.from === 'end' ? endOf(model, state) : state.base);
export const dateLabel = (s) => {
  const d = parseDate(s);
  return d ? `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}(${'日月火水木金土'[d.getUTCDay()]})` : '';
};

/* 書式の基準日の書き方。月を選ぶ書式(model.baseMonth)は「2027年2月」 */
export const baseText = (model, s) => (model.baseMonth && parseDate(s) ? `${+s.slice(0, 4)}年${+s.slice(5, 7)}月` : dateLabel(s));

/* 画面の期限に添える曜日。祝日は判定しない */
export const dowLabel = (s) => {
  const d = parseDate(s);
  if (!d) return '';
  const w = d.getUTCDay();
  return `(${'日月火水木金土'[w]})${w === 0 || w === 6 ? ' 土日です。窓口の扱いを確認' : ''}`;
};

/* ---- 端末に置くデータ ----
   { v, base, end 自分で直した「旧の側の最後の日」,
     rows:{ 項目の k:{ c 済み, d 自分で直した期限, o 担当, m メモ, n 該当しない(付けた行だけ) } },
     fields:{ k:文字 }, tables:{ id:[{列の k:文字}] }, updated }
   end と n は後から足した欄。ない記録もそのまま読める */
const str = (x) => (typeof x === 'string' ? x : '');
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export const emptyState = () => ({ v: VERSION, base: '', end: '', rows: {}, fields: {}, tables: {}, updated: '' });

/* 読めないときは ok:false を返す。呼ぶ側は、元の文字列を残したまま新しく始める */
export function parseState(raw) {
  if (raw === null || raw === undefined || raw === '') return { ok: true, state: emptyState() };
  let j;
  try { j = JSON.parse(raw); } catch { return { ok: false, state: emptyState() }; }
  if (!isObj(j) || !(j.v >= 1 && j.v <= VERSION)) return { ok: false, state: emptyState() };
  const s = emptyState();
  s.base = parseDate(j.base) ? j.base : '';
  s.end = parseDate(j.end) ? j.end : '';
  s.updated = str(j.updated);
  for (const [k, r] of Object.entries(isObj(j.rows) ? j.rows : {})) {
    if (isObj(r)) s.rows[k] = { c: r.c ? 1 : 0, d: parseDate(r.d) ? r.d : '', o: str(r.o), m: str(r.m), ...(r.n ? { n: 1 } : {}) };
  }
  for (const [k, v] of Object.entries(isObj(j.fields) ? j.fields : {})) if (typeof v === 'string') s.fields[k] = v;
  for (const [k, v] of Object.entries(isObj(j.tables) ? j.tables : {})) {
    if (Array.isArray(v)) s.tables[k] = withIds(v.filter(isObj).map((r) => Object.fromEntries(Object.entries(r).map(([a, b]) => [a, str(b)]))));
  }
  return { ok: true, state: s };
}

export const rowFilled = (r) => !!r && !!(r.c || r.d || r.o || r.m || r.n);
export const isEmptyState = (s) => !s.base && !s.end && !Object.values(s.rows).some(rowFilled)
  && !Object.values(s.fields).some(Boolean) && !Object.keys(s.tables).length;

/* 表の行には固有の id(_id)を持たせ、合わせるときは位置ではなく id で突き合わせる。
   id の無い以前の記録と初めからある行は、並び順の id(s0, s1 …)を付ける。どのタブで読んでも同じになる */
export const newRowId = () => 'n' + Math.random().toString(36).slice(2, 10);
const withIds = (rows) => {
  const used = new Set();
  return rows.map((r, i) => {
    let id = r._id || `s${i}`;
    while (used.has(id)) id += '+';
    used.add(id);
    return { ...r, _id: id };
  });
};

/* a は最後に合わせた版、b は自分、c は相手。
   行を足すのはどちらも残す。消した行は、もう一方が直していなければ消える。直していれば残して知らせる。
   同じ欄を両方が直したら自分の字を残し、相手の行を下に写して知らせる。並び順は、自分が並べ替えていれば自分の順 */
function mergeTable(id, a, b, c, defs, notes) {
  if (!a && !b && !c) return undefined;
  /* 片方が表ごと消し(記入を消す)、もう片方が何も直していなければ、消えたままにする */
  const kept = JSON.stringify(a);
  if (a && ((!c && JSON.stringify(b) === kept) || (!b && JSON.stringify(c) === kept))) return undefined;
  const def = defs.find((t) => t.id === id);
  const d = def ? defaultRows(def) : [];
  const [was, mine, theirs] = [a, b, c].map((x) => withIds(x || d));
  const cols = [...new Set([...d, ...was, ...mine, ...theirs].flatMap(Object.keys))].filter((f) => f !== '_id');
  const same = (x, y) => cols.every((f) => (x[f] || '') === (y[f] || ''));
  const [A, B, C] = [was, mine, theirs].map((rows) => new Map(rows.map((r) => [r._id, r])));
  const out = new Map(); /* id → 残す行(相手の写しがあれば2行) */
  for (const k of new Set([...A.keys(), ...B.keys(), ...C.keys()])) {
    const x = A.get(k); const y = B.get(k); const z = C.get(k);
    if (!y && !z) continue; /* 両方が消した */
    if (x && (!y || !z)) {
      const left = y || z;
      if (left && !same(x, left)) { out.set(k, [left]); notes.push(id); }
      continue;
    }
    if (!y || !z) { out.set(k, [y || z]); continue; }
    const v = { _id: k }; let clash = false;
    for (const f of cols) {
      const [p, q, r] = [x ? x[f] || '' : '', y[f] || '', z[f] || ''];
      v[f] = q === p ? r : q;
      if (q !== p && r !== p && q !== r) clash = true;
    }
    out.set(k, [v]);
    if (clash) {
      /* 前に写して、まだ手を付けていない行があれば、それを相手の新しい字に差し替える(打つたびに写しを増やさない) */
      let id = [...B.keys()].find((i) => i.startsWith(`${k}~`) && !A.has(i) && !C.has(i) && x && same(B.get(i), x));
      if (id) B.delete(id);
      else { let n = 2; while (A.has(`${k}~${n}`) || B.has(`${k}~${n}`) || C.has(`${k}~${n}`)) n += 1; id = `${k}~${n}`; }
      out.get(k).push({ ...z, _id: id });
      notes.push(id);
    }
  }
  const order = (rows, keys) => rows.map((r) => r._id).filter((k) => keys.has(k)).join();
  const [first, second] = order(mine, A) === order(was, B) ? [theirs, mine] : [mine, theirs];
  const rows = [...new Set([...first, ...second].map((r) => r._id))].flatMap((k) => out.get(k) || []);
  const asDefault = def && rows.length === d.length && rows.every((r, i) => r._id === d[i]._id && same(r, d[i]));
  return asDefault ? undefined : rows;
}

/* 二つのタブで同時に直したとき: was(最後に読み書きした内容)から自分が直した欄だけ mine を取り、ほかは theirs を残す */
export function mergeState(was, mine, theirs, defs = [], notes = []) {
  const pick = (a, b, c) => (JSON.stringify(b) === JSON.stringify(a) ? c : b);
  const keys = (...o) => [...new Set(o.flatMap((x) => Object.keys(x || {})))];
  const out = { ...emptyState(), base: pick(was.base, mine.base, theirs.base), end: pick(was.end, mine.end, theirs.end), updated: theirs.updated || mine.updated };
  for (const k of keys(was.rows, mine.rows, theirs.rows)) {
    const [a, b, c] = [was, mine, theirs].map((s) => ({ c: 0, d: '', o: '', m: '', n: 0, ...s.rows[k] }));
    const { n, ...r } = Object.fromEntries(Object.keys(a).map((f) => [f, pick(a[f], b[f], c[f])]));
    if (n) r.n = 1;
    if (rowFilled(r)) out.rows[k] = r;
  }
  for (const k of keys(was.fields, mine.fields, theirs.fields)) {
    const v = pick(was.fields[k], mine.fields[k], theirs.fields[k]);
    if (v !== undefined) out.fields[k] = v;
  }
  for (const k of keys(was.tables, mine.tables, theirs.tables)) {
    const v = mergeTable(k, was.tables[k], mine.tables[k], theirs.tables[k], defs, notes);
    if (v) out.tables[k] = v;
  }
  return out;
}

/* どの書式にも付く頭書き。渡した相手が、どこの・誰の書いたものか分かるようにする。fields に置く */
export const HEAD = [{ k: '_org', t: '施設・部門' }, { k: '_by', t: '作成した人' }];

/* 数の欄の差(今月 − 前月 など)。「18,400」「１２」は数として読み、「2 / 1」や空欄は数えない */
export const numOf = (s) => { const t = String(s ?? '').normalize('NFKC').replace(/[,\s]/g, ''); return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
export const diffOf = (r, [a, b]) => { const [x, y] = [numOf(r[a]), numOf(r[b])]; return x === null || y === null ? null : Math.round((x - y) * 1000) / 1000; };
/* lead は「今月は」のように、くらべる相手の数の下に添えるときの言い出し。なければ「前月より」 */
export const diffText = (r, d, lead = `${d[2]}より`) => {
  const n = diffOf(r, d); if (n === null) return '';
  const s = n > 0 ? '+' : n < 0 ? '-' : ''; const y = numOf(r[d[1]]);
  return `${lead} ${s}${Math.abs(n).toLocaleString('ja-JP')}${y > 0 ? ` (${s}${Math.abs((n / y) * 100).toFixed(1)}%)` : ''}`;
};

const itemsOf = (model, type) => model.blocks.filter((b) => b.type === type).flatMap((b) => b.items);

/* 書式が新しくなって項目がなくなっても、書いた内容は消さずに返す */
export function orphans(model, state) {
  const checks = new Set(itemsOf(model, 'checks').map((i) => i.k));
  const fields = new Set(itemsOf(model, 'fields').concat(itemsOf(model, 'letters'), HEAD).map((i) => i.k));
  const tables = new Set(model.blocks.filter((b) => b.type === 'table').map((b) => b.id));
  const out = [];
  for (const [k, r] of Object.entries(state.rows)) {
    if (!checks.has(k) && rowFilled(r)) out.push([k, [r.n ? '該当なし' : r.c ? '済み' : '', dateLabel(r.d), r.o, r.m].filter(Boolean).join(' / ')]);
  }
  for (const [k, v] of Object.entries(state.fields)) if (!fields.has(k) && v) out.push([k, v]);
  for (const [k, rows] of Object.entries(state.tables)) {
    if (!tables.has(k)) rows.forEach((r) => { const v = textOf(r).join(' / '); if (v) out.push([k, v]); });
  }
  return out;
}

export const progress = (model, state) => {
  const all = itemsOf(model, 'checks').map((i) => state.rows[i.k] || {});
  const items = all.filter((r) => !r.n);
  return { done: items.filter((r) => r.c).length, total: items.length, na: all.length - items.length };
};

export const defaultRows = (b) => {
  const blank = () => Object.fromEntries(b.cols.map((c) => [c.k, '']));
  return withIds((b.seeds || []).map((s) => ({ ...blank(), ...s })).concat(Array.from({ length: b.rows || 0 }, blank)));
};
export const tableRows = (b, state) => state.tables[b.id] || defaultRows(b);
const textOf = (r) => Object.entries(r).filter(([k, v]) => k !== '_id' && v).map(([, v]) => v);
const hasText = (r) => textOf(r).length > 0;

/* ---- 持ち出し ---- */
/* 表計算ソフトで式として動く先頭の文字(= + - @ タブ 改行)は、' を付けて文字にする。
   ただの数(-1200 など)はそのまま */
export const csvCell = (v) => {
  let s = String(v ?? '').replace(/\r\n?/g, '\n');
  if (/^[=+\-@\t\n＝＋－＠]/.test(s) && !/^[+-]?\d[\d,]*(\.\d+)?%?$/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const line = (cells) => cells.map(csvCell).join(',');

export function toCsv(model, state, today = '') {
  const out = [[model.title], ...HEAD.map((i) => [i.t, state.fields[i.k] || ''])];
  if (today) out.push(['書き出した日', today]);
  if (model.baseLabel) out.push([model.baseLabel, model.baseMonth ? baseText(model, state.base) : state.base]);
  if (model.end) out.push([model.end.label, endOf(model, state)]);
  for (const b of model.blocks) {
    if (b.type === 'letters') continue;
    out.push([], [b.title]);
    if (b.type === 'checks') {
      out.push(['済', '項目', '期限', '曜日', '期限の目安', '担当', '担当の目安', '提出先', '持っていくもの', 'メモ', '補足', '根拠']);
      for (const i of b.items) {
        const r = state.rows[i.k] || {}; const due = r.n ? '' : r.d || dueIn(model, state, i);
        out.push([r.n ? '該当なし' : r.c ? '済' : '', i.t, due, (dowLabel(due).match(/\((.)\)/) || [])[1] || '', i.when || '', r.o, i.who || '', i.to || '', i.doc || '', r.m, [i.only && `${i.only}だけ。`, i.note].filter(Boolean).join(''), i.src || '']);
      }
    } else if (b.type === 'fields') {
      out.push(['項目', '記入']);
      for (const i of b.items) out.push([i.t, state.fields[i.k] || '']);
    } else if (b.type === 'table') {
      const df = b.diff || [];
      out.push([...b.cols.map((c) => c.label), ...df.map((d) => `${d[2]}との差`)]);
      for (const r of tableRows(b, state)) out.push([...b.cols.map((c) => r[c.k] || ''), ...df.map((d) => diffOf(r, d) ?? '')]);
    }
  }
  const old = orphans(model, state);
  if (old.length) out.push([], ['前の版で記入した項目'], ...old);
  return '﻿' + out.map(line).join('\r\n') + '\r\n';
}

export function toText(model, state) {
  const out = [model.title, ...HEAD.filter((i) => state.fields[i.k]).map((i) => `${i.t}: ${state.fields[i.k]}`)];
  if (model.baseLabel) out.push(`${model.baseLabel}: ${baseText(model, state.base)}`);
  if (model.end) out.push(`${model.end.label}: ${dateLabel(endOf(model, state))}`);
  for (const b of model.blocks) {
    if (b.type === 'letters') continue;
    out.push('', `■ ${b.title}`);
    if (b.type === 'checks') {
      for (const i of b.items) {
        const r = state.rows[i.k] || {};
        if (r.n) { out.push(`－ ${i.t} (該当なし)`, ...(r.m ? r.m.split('\n').map((l) => `   ${l}`) : [])); continue; }
        const due = dateLabel(r.d || dueIn(model, state, i));
        const tail = [due || i.when, r.o || (i.who ? `担当の目安: ${i.who}` : '')].filter(Boolean).join('・');
        out.push(`${r.c ? '☑' : '□'} ${i.t}${tail ? ` (${tail})` : ''}`);
        if (i.to) out.push(`   提出先: ${i.to} / 持っていくもの: ${i.doc}`);
        if (r.m) out.push(...r.m.split('\n').map((l) => `   ${l}`));
      }
    } else if (b.type === 'fields') {
      for (const i of b.items) out.push(`・${i.t}: ${state.fields[i.k] || ''}`);
    } else if (b.type === 'table') {
      out.push(b.cols.map((c) => c.label).join('\t'));
      for (const r of tableRows(b, state).filter(hasText)) {
        const df = (b.diff || []).map((d) => diffText(r, d)).filter(Boolean).join('、');
        out.push(b.cols.map((c) => (r[c.k] || '').replace(/\s*\n\s*/g, ' ')).join('\t') + (df ? `\t${df}` : ''));
      }
    }
  }
  const old = orphans(model, state);
  if (old.length) out.push('', '■ 前の版で記入した項目', ...old.map(([k, v]) => `・${k}: ${v}`));
  return out.join('\n') + '\n';
}

/* ---- 端末への書き込み ----
   store は localStorage と同じ形。last は、画面の内容に取り込み済みの保存の原文。
   ほかのタブが書いていたら先に合わせ、合わせた相手の版を次の基準にする(書き込みに失敗しても、二度は合わせない)。
   keepBad(raw) は、読めない原文を退避できたら true */
export function writeSheet(store, key, last, state, defs, keepBad) {
  const out = { ok: false, state, last, notes: [] };
  try {
    const now = store.getItem(key);
    if (now !== out.last) {
      const theirs = parseState(now);
      if (theirs.ok) out.state = mergeState(parseState(out.last).state, out.state, theirs.state, defs, out.notes);
      else if (!keepBad(now)) return out;
      out.last = now;
    }
    if (isEmptyState(out.state)) { store.removeItem(key); out.last = null; }
    else {
      out.state.updated = new Date().toISOString();
      const next = JSON.stringify(out.state);
      store.setItem(key, next);
      out.last = next;
    }
    out.ok = true;
  } catch { /* 呼ぶ側が「保存できていない」と伝える */ }
  return out;
}

/* ---- 控え(別の端末へ移す・手元に残す) ---- */
export const BACKUP_APP = 'bridge-medops';
export const toBackup = (model, state, unread) => JSON.stringify({ app: BACKUP_APP, sheet: model.id, title: model.title, exported: new Date().toISOString(), state, ...(unread ? { unread } : {}) }, null, 1);
export function readBackup(text, model) {
  let j;
  try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return { ok: false, why: 'この書式の控えではありません' }; }
  if (!isObj(j) || j.app !== BACKUP_APP || !isObj(j.state)) return { ok: false, why: 'この書式の控えではありません' };
  if (j.sheet !== model.id) return { ok: false, why: `これは「${str(j.title) || '別の書式'}」の控えです。その書式を開いて読み込んでください` };
  const r = parseState(JSON.stringify(j.state));
  if (!r.ok || isEmptyState(r.state)) return { ok: false, why: r.ok ? '控えに記入がありません' : '控えの形式を読み取れません(新しい版で書き出した可能性があります)' };
  return { ok: true, state: r.state };
}

/* ---- 検索 ----
   全角・半角と大文字・小文字をそろえ、空白で区切った語をすべて含むものを返す。
   言いかえは、語がまるごと一致したときだけ広げる。 */
const SYNONYMS = [
  ['開業', '開設', '新規開業', 'クリニック開業', '立ち上げ'],
  ['承継', '事業承継', '継承', 'm&a', '譲渡', '買収', '法人化', '開設者変更'],
  ['閉院', '廃院', '廃止', '閉鎖', '閉める', '休止'],
  ['統合', '合併', '集約', '拠点統合'],
  ['pmi', '引き継いだ後', '買収後', '統合後'],
  ['採用', '求人', '募集', '入職', '雇用', '雇い入れ'],
  ['退職', '離職', '辞める', '辞めた', '退社', '退職者'],
  ['引き継ぎ', '引継ぎ', '引継', '属人化'],
  ['管理医師', '管理医師変更', '管理者変更', '院長交代', '院長変更'],
  ['リハビリテーション', 'リハビリ', 'リハ', '理学療法', '療法士'],
  ['在宅医療', '在宅', '訪問診療', '往診'],
  ['医療安全', '安全管理', 'インシデント', 'ヒヤリハット', '事故'],
  ['感染対策', '院内感染', '感染症対策', '感染'],
  ['サイバーセキュリティ', 'セキュリティ', 'サイバー攻撃', 'ランサムウェア'],
  ['業務改善', '改善', '効率化', 'カイゼン'],
  ['経営管理', '経営', '経営会議', '数字', '収支', 'kpi'],
  ['労務', '社会保険', '雇用保険', '社保'],
  ['人事', '評価', '人材'],
  ['1on1', '面談', '1対1'],
  ['電子カルテ', 'カルテ', 'レセコン', 'システム移行'],
  ['36協定', '三六協定', 'サブロク協定', '時間外労働'],
  ['レセプト', '診療報酬請求', '返戻'],
  ['源泉徴収票', '住民税', '退職金'],
  ['施設基準', '届出', '厚生局'],
  ['文例', '例文', 'メール', '問い合わせ文'],
  ['チェックリスト', '点検表', 'チェック表'],
  ['テンプレート', '書式', 'ひな形', '雛形', 'フォーマット'],
];
export const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const GROUPS = SYNONYMS.map((g) => g.map(norm));
export const termsOf = (q) => norm(q).split(' ').filter(Boolean).map((t) => {
  const g = GROUPS.filter((x) => x.includes(t)).flat();
  return [...new Set([t, ...g])];
});
export const matches = (text, q) => { const t = norm(text); return termsOf(q).every((alts) => alts.some((a) => t.includes(a))); };
/* 一覧の順位: 0 名前にある / 1 用事・説明にある / 2 中の項目にある / -1 ない。
   項目の文字は、言いかえを広げずに当てる(広げると、どの言葉でもほとんどの書式が残る) */
const inItems = (items, alts) => items.find((i) => norm(i).includes(alts[0]));
export function rankOf({ title = '', text = '', items = [] }, q) {
  const terms = termsOf(q); const t = norm(text);
  if (!terms.length) return { rank: 0, hit: '' };
  const main = terms.map((alts) => alts.some((a) => t.includes(a)));
  const sub = terms.map((alts, n) => (main[n] ? '' : inItems(items, alts)));
  if (sub.some((x) => x === undefined)) return { rank: -1, hit: '' };
  if (main.every(Boolean)) return { rank: terms.some((alts) => norm(title).includes(alts[0])) ? 0 : 1, hit: '' };
  return { rank: 2, hit: sub.find(Boolean) };
}
