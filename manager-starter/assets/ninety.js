/* 最初の90日 — 画面の操作。項目の HTML は build.mjs が作ってある。
   記録は端末の localStorage だけ。この頁から外へ送る操作はない */
import { KEY, BACKUP_KEY, emptyState, load, toISO, dayNumber, phaseOf, statusText, nextThree, leftBefore, summary, summaryText } from './ninety-core.mjs';
import { ITEMS, PHASES } from '../data/ninety.mjs';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const app = $('#d90');
const notice = $('#dNotice');
const say = (t) => { notice.textContent = t; notice.hidden = !t; };

let state = emptyState();
let canSave = true;
try {
  const raw = localStorage.getItem(KEY);
  const r = load(raw);
  state = r.state;
  if (r.unreadable) {
    localStorage.setItem(BACKUP_KEY, raw);
    say('前の記録を読み取れなかったため、控えを端末に残して、空の状態で開いています。');
  }
} catch (e) {
  canSave = false;
  say('この端末のブラウザでは記録を保存できません。閉じる前に、下の要約をコピーしてください。');
}
const save = () => {
  if (!canSave) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {
    canSave = false;
    say('記録を保存できませんでした。下の要約をコピーして残してください。');
  }
};

const today = () => toISO(new Date());
let shown = null;   /* 開いている時期 */

const select = (phase, focus) => {
  shown = phase;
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
  before.textContent = `前の時期の項目が${left}つ残っています。見る`;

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
fill();
paint();
select(phaseOf(dayNumber(state.start, today())));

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
$('#dClear').addEventListener('click', () => {
  if (!confirm('着任日、チェック、メモをこの端末から消します。元に戻せません。')) return;
  state = emptyState();
  try { localStorage.removeItem(KEY); localStorage.removeItem(BACKUP_KEY); } catch (e) {}
  fill(); paint(); select('p30');
  say('記録を消しました。');
});
/* 同じ頁を2つのタブで開いたとき、古いほうで上書きしない */
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = load(e.newValue).state;
  fill(); paint();
});
