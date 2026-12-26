/* 最初の90日 — 画面に依存しない計算と保存の形(tests/ninety.test.mjs が確かめる)。
   端末の localStorage に置くだけで、外へは送らない。 */

import { recordOf, strMap, pick, mergeMap } from './record.mjs';

export const KEY = 'ms-90days';
export const BACKUP_KEY = 'ms-90days-backup';
export const VERSION = 1;

export const emptyState = () => ({
  v: VERSION, start: '', prof: '', done: {}, memo: {},
  focus: [{ issue: '', step: '' }, { issue: '', step: '' }],
  next: '', ask: '',
});

const isDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};
const str = (v) => (typeof v === 'string' ? v : '');

/* 端末に置く記録。読めない記録の扱い・控え・別のタブとの合わせ方は record.mjs。知らない項目 id の記録は、そのまま持ち続ける */
export const RECORD = recordOf({
  key: KEY,
  kind: '90days',
  label: '最初の90日',
  version: VERSION,
  empty: emptyState,
  clean: (o) => ({
    v: VERSION,
    start: isDate(o.start) ? o.start : '',
    prof: str(o.prof),
    done: strMap(o.done),
    memo: strMap(o.memo),
    focus: [0, 1].map((i) => ({ issue: str(o.focus?.[i]?.issue), step: str(o.focus?.[i]?.step) })),
    next: str(o.next),
    ask: str(o.ask),
  }),
  merge: (was, mine, theirs) => ({
    v: VERSION,
    start: pick(was.start, mine.start, theirs.start),
    prof: pick(was.prof, mine.prof, theirs.prof),
    done: mergeMap(was.done, mine.done, theirs.done),
    memo: mergeMap(was.memo, mine.memo, theirs.memo),
    focus: mine.focus.map((f, i) => ({ issue: pick(was.focus[i].issue, f.issue, theirs.focus[i].issue), step: pick(was.focus[i].step, f.step, theirs.focus[i].step) })),
    next: pick(was.next, mine.next, theirs.next),
    ask: pick(was.ask, mine.ask, theirs.ask),
  }),
});
export const { load, isEmpty } = RECORD;

export const jp = (iso) => (isDate(iso) ? iso.replace(/-0?/g, '/') : '');

/* 着任日を1日目として、今日が何日目か。着任日が無ければ null。着任前は 0 以下 */
export function dayNumber(start, today) {
  if (!isDate(start) || !isDate(today)) return null;
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(today) - t(start)) / 86400000) + 1;
}

export function phaseOf(day) {
  if (day == null || day <= 30) return 'p30';
  if (day <= 60) return 'p60';
  return 'p90';
}

export function statusText(day) {
  if (day == null) return '着任日を入れると、いまの時期にやることが先に出ます。';
  if (day <= 0) return `着任まであと${1 - day}日です。30日の項目を、先に読んでおけます。`;
  if (day <= 30) return `着任${day}日目。いまは「知る」時期です。`;
  if (day <= 60) return `着任${day}日目。いまは「絞る」時期です。`;
  if (day <= 90) return `着任${day}日目。いまは「続ける」時期です。`;
  return `着任${day}日目。90日を過ぎました。残った項目は、次の四半期の材料にします。`;
}

/* 先にやる3つ。指定の時期の未完了を並び順に。その時期が終わっていれば後の時期から。
   後にも残っていなければ、前の時期の残りを出す(空になるのは全部済んだときだけ) */
export function nextThree(items, done, phase, n = 3) {
  const order = ['p30', 'p60', 'p90'];
  const later = order.slice(order.indexOf(phase));
  const open = (phases) => phases.flatMap((p) => items.filter((i) => i.phase === p && !done[i.id]));
  const rest = open(later);
  return (rest.length ? rest : open(order)).slice(0, n);
}

/* 指定の時期より前に残っている項目の数 */
export function leftBefore(items, done, phase) {
  const order = ['p30', 'p60', 'p90'];
  const earlier = order.slice(0, order.indexOf(phase));
  return items.filter((i) => earlier.includes(i.phase) && !done[i.id]).length;
}

/* 1on1 に持っていく要約。画面・コピー・印刷で同じものを使う */
export function summary(state, items, today) {
  const day = dayNumber(state.start, today);
  const one = (s) => s.replace(/\s*\n\s*/g, ' / ').trim();
  const withMemo = (i) => i.title + (state.memo[i.id] ? ` … ${one(state.memo[i.id])}` : '');
  const sections = [];
  sections.push({ h: '確かめたこと・済んだこと', rows: items.filter((i) => state.done[i.id]).map(withMemo) });
  sections.push({ h: '途中のこと', rows: items.filter((i) => !state.done[i.id] && state.memo[i.id]).map(withMemo) });
  sections.push({
    h: '絞った課題',
    rows: state.focus.filter((f) => f.issue.trim() || f.step.trim())
      .map((f) => [one(f.issue), f.step.trim() ? `試すこと: ${one(f.step)}` : ''].filter(Boolean).join(' / ')),
  });
  sections.push({ h: 'これからやること', rows: nextThree(items, state.done, phaseOf(day)).map((i) => i.title) });
  sections.push({ h: '次の四半期', rows: state.next.trim() ? state.next.trim().split('\n').filter(Boolean) : [] });
  sections.push({ h: '相談したいこと', rows: state.ask.trim() ? state.ask.trim().split('\n').filter(Boolean) : [] });
  const head = [jp(today), day != null && day > 0 ? `着任${day}日目` : ''].filter(Boolean).join(' ・ ');
  return { title: '上司との面談メモ', head, sections: sections.filter((s) => s.rows.length) };
}

export function summaryText(sum) {
  return [`${sum.title}(${sum.head})`,
    ...sum.sections.map((s) => `\n■ ${s.h}\n` + s.rows.map((r) => `・${r}`).join('\n'))].join('\n');
}
