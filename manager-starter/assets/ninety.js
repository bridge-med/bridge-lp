/* 最初の90日 — 画面の操作。項目の HTML は build.mjs が作ってある。
   記録は端末の localStorage だけ。この頁から外へ送る操作はない */
import { KEY, BACKUP_KEY, emptyState, load, merge, isEmpty, toBackup, readBackup, toISO, dayNumber, phaseOf, statusText, nextThree, leftBefore, summary, summaryText } from './ninety-core.mjs';
import { ITEMS, PHASES } from '../data/ninety.mjs';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const app = $('#d90');
const notice = $('#dNotice');
const say = (t) => { notice.textContent = t; notice.hidden = !t; $('#dDataMsg').textContent = t; };

const FAILED = 'この端末に保存できていません。閉じる前に、控えを書き出すか、面談メモをコピーしてください。';
let state = emptyState();
let last = null;    /* 最後に読み書きした原文。保存できたときだけ進める */
let unkept = null;  /* 読めない記録のうち、控えにまだ写せていないもの。写せるまで上書きしない */
let dirty = false;  /* 画面の記録が、端末にまだ保存できていない */

const setDirty = (v) => { dirty = v; $('#dSave').hidden = !v; $('#dSaveText').textContent = v ? FAILED : ''; };
const keep = (raw) => { try { localStorage.setItem(BACKUP_KEY, raw); unkept = null; } catch (e) { unkept = raw; } return unkept === null; };

/* 保存できたら true。失敗しても次の操作でまた試す */
const save = () => {
  $('#dUndo').hidden = true;
  try {
    if (unkept !== null && !keep(unkept)) throw new Error('full');
    const now = localStorage.getItem(KEY);
    if (now !== last) {
      const theirs = load(now);
      if (theirs.unreadable) { if (!keep(now)) throw new Error('full'); }
      else { state = merge(load(last).state, state, theirs.state); fill(); paint(); }
    }
    const next = JSON.stringify(state);
    localStorage.setItem(KEY, next);
    last = next;
    setDirty(false);
    return true;
  } catch (e) {
    setDirty(true);
    return false;
  }
};

const today = () => toISO(new Date());

const select = (phase, focus) => {
  $$('[role="tab"]').forEach((t) => {
    const on = t.dataset.phase === phase;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  });
  $$('[role="tabpanel"]').forEach((p) => { p.hidden = p.dataset.phase !== phase; });
};

const el = (tag, text, attrs = {}) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

const paintSummary = () => {
  const sum = summary(state, ITEMS, today());
  const box = $('#dSummary');
  box.replaceChildren(el('p', sum.title, { class: 'd-sum-title' }), el('p', sum.head, { class: 'd-sum-head' }));
  sum.sections.forEach((s) => {
    box.append(el('h3', s.h));
    const ul = el('ul');
    s.rows.forEach((r) => ul.append(el('li', r)));
    box.append(ul);
  });
  $('#dCopyMsg').textContent = '';
};

const paint = () => {
  const day = dayNumber(state.start, today());
  const now = phaseOf(day);
  $('#dStatus').textContent = statusText(day);

  const list = $('#dNext');
  const three = nextThree(ITEMS, state.done, now);
  list.replaceChildren(...three.map((i) => {
    const li = el('li');
    const a = el('a', i.title, { href: `#i-${i.id}` });
    li.append(a, el('span', `${PHASES.find((p) => p.id === i.phase).day} ・ 聞く相手: ${i.who}`));
    return li;
  }));
  $('#dNextEmpty').hidden = three.length > 0;

  const left = leftBefore(ITEMS, state.done, now);
  const before = $('#dBefore');
  before.hidden = !(day != null && left);
  before.textContent = `前の時期の項目が${left}件残っています。見る`;

  $$('[role="tab"]').forEach((t) => t.toggleAttribute('data-now', day != null && t.dataset.phase === now));
  $$('.d-item').forEach((li) => {
    const id = li.dataset.id;
    const on = !!state.done[id];
    li.classList.toggle('done', on);
    li.querySelector('input[type="checkbox"]').checked = on;
    li.querySelector('.d-date').textContent = on ? `${state.done[id].slice(5).replace('-', '/')} 済` : '';
  });
  $$('.d-prof').forEach((p) => { p.hidden = p.dataset.prof !== state.prof; });
  paintSummary();
};

const fill = () => {
  $('#dStart').value = state.start;
  $('#dProf').value = state.prof;
  $$('.d-item').forEach((li) => {
    const memo = state.memo[li.dataset.id] || '';
    li.querySelector('textarea').value = memo;
    li.querySelector('.d-memo').open = !!memo;
  });
  $$('[data-focus]').forEach((f) => { f.value = state.focus[+f.dataset.focus][f.dataset.part]; });
  $('#dNextQ').value = state.next;
  $('#dAsk').value = state.ask;
};

app.classList.add('js');
$$('.d-item input[type="checkbox"]').forEach((c) => { c.disabled = false; });
$$('.d-need-js').forEach((n) => { n.hidden = false; });

$('#dStart').addEventListener('change', (e) => {
  state.start = e.target.value;
  save(); paint();
  select(phaseOf(dayNumber(state.start, today())));
});
$('#dProf').addEventListener('change', (e) => { state.prof = e.target.value; save(); paint(); });

app.addEventListener('change', (e) => {
  const box = e.target.closest('.d-item input[type="checkbox"]');
  if (!box) return;
  const id = box.closest('.d-item').dataset.id;
  if (box.checked) state.done[id] = today(); else delete state.done[id];
  save(); paint();
});
app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches('.d-item textarea')) {
    const id = t.closest('.d-item').dataset.id;
    if (t.value) state.memo[id] = t.value; else delete state.memo[id];
  } else if (t.dataset.focus) state.focus[+t.dataset.focus][t.dataset.part] = t.value;
  else if (t.id === 'dNextQ') state.next = t.value;
  else if (t.id === 'dAsk') state.ask = t.value;
  else return;
  save(); paintSummary();
});

const tabs = $$('[role="tab"]');
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t.dataset.phase));
  t.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    select(tabs[(i + step + tabs.length) % tabs.length].dataset.phase, true);
  });
});

/* 「先にやる3つ」と「前の時期」から、その項目へ移る */
const goTo = (id) => {
  const li = document.getElementById(id);
  if (!li) return;
  select(li.closest('[role="tabpanel"]').dataset.phase);
  li.scrollIntoView({ block: 'center' });
  li.querySelector('input[type="checkbox"]').focus({ preventScroll: true });
};
$('#dNext').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  goTo(a.getAttribute('href').slice(1));
});
$('#dBefore').addEventListener('click', () => {
  const first = ITEMS.find((i) => !state.done[i.id]);
  if (first) goTo(`i-${first.id}`);
});

$('#dCopy').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  const msg = $('#dCopyMsg');
  try {
    await navigator.clipboard.writeText(summaryText(summary(state, ITEMS, today())));
    msg.textContent = 'コピーしました。';
  } catch (err) {
    const range = document.createRange();
    range.selectNodeContents($('#dSummary'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    msg.textContent = 'コピーできませんでした。選択した文を手でコピーしてください。';
  }
  b.focus();
});
$('#dPrint').addEventListener('click', () => window.print());

/* ---- 控え ---- */
const unreadNow = () => { try { return localStorage.getItem(BACKUP_KEY) || unkept; } catch (e) { return unkept; } };
const exportFile = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toBackup(state, unreadNow())], { type: 'application/json' }));
  a.download = `最初の90日_控え_${today()}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say('控えを書き出しました。別の端末では、この頁の「控えを読み込む」で開きます。');
};
$('#dExport').addEventListener('click', exportFile);
$('#dSaveExport').addEventListener('click', exportFile);
$('#dRetry').addEventListener('click', () => {
  if (save()) say('この端末に保存しました。');
  else $('#dSaveText').textContent = `もう一度試しましたが、保存できませんでした。${FAILED}`;
});
/* 読み込みは1回だけ戻せる。次に何か記入すると、戻すボタンは消える */
let beforeImport = null;
$('#dUndo').addEventListener('click', () => {
  if (!beforeImport) return;
  state = beforeImport; beforeImport = null;
  fill(); paint(); select(phaseOf(dayNumber(state.start, today())));
  say(save() ? '読み込む前の記録に戻しました。' : '読み込む前の内容に戻しましたが、この端末には保存できていません。');
});
$('#dImport').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let r;
  try { r = file.size > 2e6 ? { ok: false, why: '「最初の90日」の控えではありません' } : readBackup(await file.text()); } catch (err) { r = { ok: false, why: 'ファイルを読めませんでした' }; }
  if (!r.ok) { say(`${r.why}。いまの記録は変えていません。`); return; }
  if (!isEmpty(state) && !confirm('いまの記録を、控えの内容に置き換えますか。すぐ後なら「元に戻す」で戻せます。')) return;
  beforeImport = state;
  state = r.state;
  try { last = localStorage.getItem(KEY); } catch (err) { /* 下の save が伝える */ }
  fill(); paint(); select(phaseOf(dayNumber(state.start, today())));
  say(save() ? '控えを読み込みました。' : '控えを読み込みましたが、この端末には保存できていません。');
  $('#dUndo').hidden = false;
});
$('#dClear').addEventListener('click', () => {
  if (!confirm('着任日、チェック、メモをこの端末から消します。消した後は、書き出した控えからしか戻せません。')) return;
  try { localStorage.removeItem(KEY); localStorage.removeItem(BACKUP_KEY); } catch (e) {
    say('この端末の記録を消せませんでした。画面の内容もそのままです。');
    return;
  }
  state = emptyState(); last = null; unkept = null; setDirty(false);
  fill(); paint(); select('p30');
  say('記録を消しました。');
});
window.addEventListener('beforeunload', (e) => { if (dirty && !isEmpty(state)) { e.preventDefault(); e.returnValue = ''; } });
/* 同じ頁を2つのタブで開いたとき、古いほうで上書きしない。保存できていない自分の記入は残す */
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  if (dirty) { save(); return; }
  const r = load(e.newValue);
  if (r.unreadable) return;
  state = r.state; last = e.newValue;
  fill(); paint();
});
/* 日付をまたいで開いたままでも、何日目かを今日に合わせる */
document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });

/* ---- 読み込み ---- */
try {
  const raw = localStorage.getItem(KEY);
  const r = load(raw);
  state = r.state;
  last = raw;
  if (r.unreadable) {
    if (keep(raw)) say('前の記録を読み取れなかったため、控えを端末に残して、空の状態で開いています。');
    else { setDirty(true); say('前の記録を読み取れず、控えを作る空きもありません。元の記録は変えていません。'); }
  }
} catch (e) {
  setDirty(true);
}
fill();
paint();
select(phaseOf(dayNumber(state.start, today())));
