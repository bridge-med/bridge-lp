/* 最初の90日 — 画面に依存しない計算と保存の形(tests/ninety.test.mjs が確かめる)。
   端末の localStorage に置くだけで、外へは送らない。 */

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
const strMap = (o) => {
  const out = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v) out[k] = v;
  }
  return out;
};

/* 保存された文字列を読む。unreadable が true のときは、呼び出し側が原文を BACKUP_KEY に残してから書く
   (読めないデータを黙って消さない)。知らない項目 id の記録は、そのまま持ち続ける */
export function load(raw) {
  if (raw == null || raw === '') return { state: emptyState(), unreadable: false };
  let o;
  try { o = JSON.parse(raw); } catch (e) { return { state: emptyState(), unreadable: true }; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== VERSION) return { state: emptyState(), unreadable: true };
  const s = emptyState();
  s.start = isDate(o.start) ? o.start : '';
  s.prof = str(o.prof);
  s.done = strMap(o.done);
  s.memo = strMap(o.memo);
  s.focus = s.focus.map((f, i) => ({ issue: str(o.focus?.[i]?.issue), step: str(o.focus?.[i]?.step) }));
  s.next = str(o.next);
  s.ask = str(o.ask);
  return { state: s, unreadable: false };
}

export const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const jp = (iso) => (isDate(iso) ? iso.replace(/-0?/g, '/') : '');

/* 着任日を1日目として、今日が何日目か。着任日が無ければ null。着任前は 0 以下 */
export function dayNumber(start, today) {
  if (!isDate(start) || !isDate(today)) return null;
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(today) - t(start)) / 86400000) + 1;
}

export const isEmpty = (s) => JSON.stringify(s) === JSON.stringify(emptyState());

/* 二つのタブで直したとき: was(最後に読み書きした内容)から自分が直した所だけ mine を取り、ほかは theirs を残す */
export function merge(was, mine, theirs) {
  const pick = (a, b, c) => (b === a ? c : b);
  const map = (a, b, c) => Object.fromEntries([...new Set([a, b, c].flatMap(Object.keys))]
    .map((k) => [k, pick(a[k], b[k], c[k])]).filter(([, v]) => v));
  return {
    v: VERSION,
    start: pick(was.start, mine.start, theirs.start),
    prof: pick(was.prof, mine.prof, theirs.prof),
    done: map(was.done, mine.done, theirs.done),
    memo: map(was.memo, mine.memo, theirs.memo),
    focus: mine.focus.map((f, i) => ({ issue: pick(was.focus[i].issue, f.issue, theirs.focus[i].issue), step: pick(was.focus[i].step, f.step, theirs.focus[i].step) })),
    next: pick(was.next, mine.next, theirs.next),
    ask: pick(was.ask, mine.ask, theirs.ask),
  };
}

/* 端末へ書く。last は、画面の内容に取り込み済みの保存の原文。ほかのタブが書いていたら先に合わせ、
   合わせた相手の版を次の基準にする(書き込みに失敗しても、二度は合わせない)。keepBad(raw) は読めない原文を退避できたら true */
export function writeState(store, last, state, keepBad) {
  const out = { ok: false, state, last };
  try {
    const now = store.getItem(KEY);
    if (now !== out.last) {
      const theirs = load(now);
      if (!theirs.unreadable) out.state = merge(load(out.last).state, out.state, theirs.state);
      else if (!keepBad(now)) return out;
      out.last = now;
    }
    const next = JSON.stringify(out.state);
    store.setItem(KEY, next);
    out.last = next;
    out.ok = true;
  } catch (e) { /* 呼ぶ側が「保存できていない」と伝える */ }
  return out;
}

/* 控え(別の端末へ移す・手元に残す)。unread は、読み取れなかった前の記録の原文 */
export const BACKUP_APP = 'bridge-manager-starter';
export const toBackup = (state, unread) => JSON.stringify({ app: BACKUP_APP, kind: '90days', exported: new Date().toISOString(), state, ...(unread ? { unread } : {}) }, null, 1);
export function readBackup(text) {
  const other = { ok: false, why: '「最初の90日」の控えではありません' };
  let j;
  try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return other; }
  if (!j || j.app !== BACKUP_APP || j.kind !== '90days') return other;
  const r = load(JSON.stringify(j.state ?? null));
  if (r.unreadable) return { ok: false, why: '控えの形式を読み取れません(新しい版で書き出した可能性があります)' };
  if (isEmpty(r.state)) return { ok: false, why: '控えに記録がありません' };
  return { ok: true, state: r.state };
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
