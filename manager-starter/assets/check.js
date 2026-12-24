/* 押して印を付けるチェックリスト — 画面の操作。項目の HTML は scripts/manager-starter/html.mjs が作ってある。
   印は端末の localStorage だけに置き、この頁から外へは送らない。保存・控え・消すは record.mjs */
import { connect, toISO } from './record.mjs';
import { checkRecord, roundOf, marksOf, setMark, countText, paperCols } from './check-core.mjs';

const root = document.getElementById('clCheck');
const { id, name, monthly } = root.dataset;
const boxes = Array.from(root.querySelectorAll('input[data-k]'));
const keys = boxes.map((b) => b.dataset.k);
const today = () => toISO(new Date());
const round = () => roundOf(monthly, today());
let state; /* 印。下の connect が渡す */

const paint = () => {
  const now = round();
  boxes.forEach((b) => {
    const date = marksOf(state, now)[b.dataset.k];
    b.checked = !!date;
    b.closest('li').querySelector('.d-date').textContent = date ? date.slice(5).replace('-', '/') : '';
  });
  document.getElementById('clCount').textContent = countText(state, keys, now);
  const month = document.getElementById('clMonth');
  if (month) month.textContent = `${+now.slice(5)}月`;
  /* 印刷する紙にも、付けた印を写す */
  const paper = document.querySelector('.paper');
  const heads = Array.from(paper.querySelectorAll('.pp-m'));
  const cols = paperCols(state, heads.length || 1);
  heads.forEach((th, i) => { th.dataset.blank ??= th.textContent; th.textContent = cols[i] ? cols[i].head : th.dataset.blank; });
  paper.querySelectorAll('tr[data-k]').forEach((tr) => {
    const on = (i) => !!(cols[i] && cols[i].marks[tr.dataset.k]);
    const box = tr.querySelector('.pp-box');
    if (box) { box.classList.toggle('on', on(0)); return; }
    Array.from(tr.cells).slice(1).forEach((td, i) => { td.className = on(i) ? 'pp-on' : ''; td.textContent = on(i) ? '✓' : ''; });
  });
  const sum = paper.querySelector('.pp-sum');
  if (sum) Array.from(sum.cells).slice(1).forEach((td, i) => { td.textContent = cols[i] ? keys.filter((k) => cols[i].marks[k]).length : ''; });
};

root.querySelectorAll('.d-need-js').forEach((n) => { n.hidden = false; });
boxes.forEach((b) => {
  b.disabled = false;
  b.addEventListener('change', () => { setMark(state, round(), b.dataset.k, b.checked ? today() : ''); save(); paint(); });
});
/* 開いたまま月が替わっても、今月の印にする */
document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });

const save = connect(checkRecord(id, name), {
  show: (s) => { state = s; paint(); },
  rescue: '内容をコピーしてください',
  clearAsk: `「${name}」に付けた印を、この端末から消します。消した後は、書き出した控えからしか戻せません。`,
  today,
});
