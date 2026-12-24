/* 押して印を付けるチェックリスト — 画面に依存しない計算と保存の形(tests/check.test.mjs が確かめる)。
   印は { 回: { 項目の k: 付けた日 } }。月ごとに付けるシートは回が「2026-12」の形、ほかは 'all' の1回だけ。
   端末の localStorage に、シートごとに置く。外へは送らない。 */
import { recordOf, strMap, mergeMap } from './record.mjs';

const VERSION = 1;
const rounds = (entries) => Object.fromEntries(entries.filter(([, m]) => Object.keys(m).length));
const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});

export const checkRecord = (id, label) => recordOf({
  key: `ms-check-${id}`,
  kind: `check-${id}`,
  label,
  version: VERSION,
  empty: () => ({ v: VERSION, marks: {} }),
  clean: (o) => ({ v: VERSION, marks: rounds(Object.entries(obj(o.marks)).map(([r, m]) => [r, strMap(m)])) }),
  merge: (was, mine, theirs) => ({
    v: VERSION,
    marks: rounds([...new Set([was, mine, theirs].flatMap((s) => Object.keys(s.marks)))].map((r) => [r, mergeMap(was.marks[r], mine.marks[r], theirs.marks[r])])),
  }),
});

/* いま印を付ける回 */
export const roundOf = (monthly, today) => (monthly ? today.slice(0, 7) : 'all');
export const marksOf = (state, round) => state.marks[round] || {};
/* 印を付ける・外す。空になった回は残さない */
export function setMark(state, round, k, date) {
  const m = { ...marksOf(state, round) };
  if (date) m[k] = date; else delete m[k];
  if (Object.keys(m).length) state.marks[round] = m; else delete state.marks[round];
}

const monthJp = (round) => `${+round.slice(5)}月`;
const lastMonth = (round) => (round.endsWith('-01') ? `${+round.slice(0, 4) - 1}-12` : `${round.slice(0, 5)}${String(+round.slice(5) - 1).padStart(2, '0')}`);

/* 印の数。keys は画面にある項目(前の版の項目の印は数えない)。月ごとのシートは、先月に印があれば並べる */
export function countText(state, keys, round) {
  const n = (r) => `${keys.filter((k) => marksOf(state, r)[k]).length} / ${keys.length}`;
  if (round === 'all') return `印の数 ${n(round)}`;
  const last = lastMonth(round);
  return `印の数 ${monthJp(round)} ${n(round)}${state.marks[last] ? `、${monthJp(last)} ${n(last)}` : ''}`;
}

/* 紙の列。月ごとのシートは新しい n か月を古い順に、ほかは1列(見出しは、最後に印を付けた日) */
export function paperCols(state, n) {
  return Object.keys(state.marks).sort().slice(-n).map((r) => {
    const marks = marksOf(state, r);
    const day = Object.values(marks).sort().pop();
    return { head: r === 'all' ? day.slice(5).replace('-', '/').replace(/\b0/g, '') : monthJp(r), marks };
  });
}
