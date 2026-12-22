/* ================================================================
   医療管理実務ライブラリ — 書式の画面
   入力欄は build.mjs が HTML に書いてある。ここは、読み込み・保存・期限の計算・持ち出しだけを足す。
   記入した内容は端末のブラウザの中だけに置き、どこへも送らない。
   ================================================================ */
import {
  STORE_PREFIX, emptyState, parseState, isEmptyState, rowFilled, orphans, progress, dueOf, dateLabel, defaultRows, tableRows, toCsv, toText,
} from './sheet-core.mjs';

const root = document.getElementById('sheet');
if (root) start(root, JSON.parse(document.getElementById('sheetModel').textContent));

function start(el, model) {
  const key = STORE_PREFIX + model.id;
  const $ = (s, r = el) => r.querySelector(s);
  const $$ = (s, r = el) => Array.from(r.querySelectorAll(s));
  const say = $('[data-say]');
  const undoBtn = $('[data-undo]');
  const items = new Map(model.blocks.filter((b) => b.type === 'checks').flatMap((b) => b.items).map((i) => [i.k, i]));
  const letters = new Map(model.blocks.filter((b) => b.type === 'letters').flatMap((b) => b.items).map((i) => [i.k, i.body]));
  const tables = model.blocks.filter((b) => b.type === 'table');
  let state = emptyState();
  let undo = null;
  let canSave = true;

  const tell = (msg, withUndo) => { say.textContent = msg; undoBtn.hidden = !withUndo; if (!withUndo) undo = null; };

  /* ---- 読み書き ---- */
  const load = () => {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch { canSave = false; }
    const r = parseState(raw);
    if (!r.ok) {
      /* 読めない記録は消さない。別の名前に写せたときだけ、新しい記録で上書きする */
      try { localStorage.setItem(key + ':unread', raw); } catch { canSave = false; }
      tell('前の記録を読み取れませんでした。元の記録は端末に残したまま、新しく始めます。');
    }
    state = r.state;
  };
  const save = () => {
    if (canSave) {
      try {
        if (isEmptyState(state)) localStorage.removeItem(key);
        else { state.updated = new Date().toISOString(); localStorage.setItem(key, JSON.stringify(state)); }
        tell('この端末に保存しました');
        return;
      } catch { /* 下で伝える */ }
    }
    tell('この端末に保存できません。閉じる前に、CSV か印刷で残してください。');
  };
  let timer = 0;
  const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; save(); }, 400); };
  const flush = () => { if (timer) { clearTimeout(timer); timer = 0; save(); } };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  /* 同じ書式を別のタブで直したら、こちらの古い内容で上書きしないよう読み直す */
  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    clearTimeout(timer); timer = 0;
    state = parseState(e.newValue).state; paint();
    tell('別のタブで直した内容に合わせました');
  });

  /* ---- 描く ---- */
  const grow = (t) => { if (t.tagName !== 'TEXTAREA') return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  const setVal = (n, v) => { if (n.value !== v) n.value = v; grow(n); };
  const row = (k) => (state.rows[k] = state.rows[k] || { c: 0, d: '', o: '', m: '' });

  const paintDue = (li) => {
    const i = items.get(li.dataset.k); const r = state.rows[i.k] || {};
    const auto = dueOf(i, state.base);
    const n = $('[data-f="d"]', li);
    setVal(n, r.d || auto);
    li.classList.toggle('is-own', !!r.d && r.d !== auto);
  };
  const paintCount = () => {
    const p = progress(model, state); const c = $('[data-count]');
    if (c) c.textContent = `${p.done} / ${p.total} 済み`;
  };
  const tableEl = (id) => $(`[data-table="${id}"]`);
  const paintTable = (b) => {
    const box = tableEl(b.id); const body = $('[data-rows]', box);
    body.textContent = '';
    tableRows(b, state).forEach((r, n) => {
      const d = document.createElement('div');
      d.className = 'st-row'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', `${b.title} ${n + 1}行目`);
      b.cols.forEach((c) => {
        const l = document.createElement('label'); l.className = c.num ? 'st-cell num' : 'st-cell';
        const s = document.createElement('span'); s.className = 'st-lab'; s.textContent = c.label;
        const t = document.createElement('textarea');
        t.rows = 1; t.className = 'in'; t.dataset.n = n; t.dataset.c = c.k; t.value = r[c.k] || '';
        if (c.num) t.inputMode = 'decimal';
        l.append(s, t); d.append(l);
      });
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'st-del'; x.dataset.del = n; x.setAttribute('aria-label', `${n + 1}行目を消す`); x.textContent = '×';
      d.append(x); body.append(d);
    });
    $$('textarea', body).forEach(grow);
  };
  const paint = () => {
    const base = $('[data-base]'); if (base) setVal(base, state.base);
    $$('.sc').forEach((li) => {
      const r = state.rows[li.dataset.k] || {};
      $('[data-f="c"]', li).checked = !!r.c; li.classList.toggle('is-done', !!r.c);
      setVal($('[data-f="o"]', li), r.o || ''); setVal($('[data-f="m"]', li), r.m || '');
      paintDue(li);
    });
    $$('[data-field]').forEach((n) => setVal(n, state.fields[n.dataset.field] ?? letters.get(n.dataset.field) ?? ''));
    tables.forEach(paintTable);
    paintCount();
    const old = orphans(model, state); const ob = $('[data-old]');
    ob.hidden = !old.length;
    $('ul', ob).replaceChildren(...old.map(([, v]) => { const li = document.createElement('li'); li.textContent = v; return li; }));
  };

  /* ---- 入力 ---- */
  el.addEventListener('input', (e) => {
    const n = e.target;
    if (n.matches('[data-only]')) { el.classList.toggle('only-open', n.checked); return; }
    if (n.matches('[data-base]')) { state.base = n.value; $$('.sc').forEach(paintDue); }
    else if (n.dataset.field) {
      const k = n.dataset.field;
      if (letters.get(k) === n.value) delete state.fields[k]; else state.fields[k] = n.value;
      grow(n);
    } else if (n.dataset.f) {
      const li = n.closest('.sc'); const r = row(li.dataset.k); const f = n.dataset.f;
      if (f === 'c') { r.c = n.checked ? 1 : 0; li.classList.toggle('is-done', n.checked); paintCount(); }
      else if (f === 'd') { r.d = n.value === dueOf(items.get(li.dataset.k), state.base) ? '' : n.value; li.classList.toggle('is-own', !!r.d); }
      else { r[f] = n.value; grow(n); }
      if (!rowFilled(r)) delete state.rows[li.dataset.k];
    } else if (n.dataset.c) {
      const b = tables.find((t) => t.id === n.closest('[data-table]').dataset.table);
      state.tables[b.id] = tableRows(b, state);
      state.tables[b.id][+n.dataset.n][n.dataset.c] = n.value; grow(n);
    } else return;
    saveSoon();
  });

  const change = (msg, fn) => { flush(); undo = JSON.stringify(state); const keep = undo; fn(); paint(); save(); undo = keep; if (canSave) tell(msg, true); else undoBtn.hidden = false; };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) {
      const t = tables.find((x) => x.id === b.dataset.add);
      state.tables[t.id] = [...tableRows(t, state), Object.fromEntries(t.cols.map((c) => [c.k, '']))];
      paintTable(t); save();
      const rows = $$('.st-row', tableEl(t.id)); $('textarea', rows[rows.length - 1]).focus();
    } else if (b.dataset.del) {
      const box = b.closest('[data-table]'); const t = tables.find((x) => x.id === box.dataset.table);
      change('1行消しました', () => { state.tables[t.id] = tableRows(t, state).filter((_, n) => n !== +b.dataset.del); });
      $('[data-add]', box).focus();
    } else if ('clear' in b.dataset) {
      if (isEmptyState(state)) { tell('記入した内容はありません'); return; }
      if (!window.confirm('この書式に記入した内容を、すべて消しますか。')) return;
      change('記入した内容を消しました', () => { state = emptyState(); });
    } else if ('undo' in b.dataset) {
      if (undo) { state = parseState(undo).state; paint(); save(); tell('元に戻しました'); }
    } else if ('copy' in b.dataset) {
      flush(); copy(toText(model, state));
    } else if (b.dataset.copyLetter) {
      copy($(`[data-field="${b.dataset.copyLetter}"]`).value);
    } else if (b.dataset.reset) {
      const k = b.dataset.reset;
      if (!(k in state.fields)) { tell('元の文のままです'); return; }
      change('元の文に戻しました', () => { delete state.fields[k]; });
    } else if ('csv' in b.dataset) {
      flush();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([toCsv(model, state)], { type: 'text/csv;charset=utf-8' }));
      a.download = `${model.title}${state.base ? '_' + state.base : ''}.csv`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      tell('CSV を書き出しました。Excel やスプレッドシートで開けます');
    } else if ('print' in b.dataset) { flush(); window.print(); }
  });
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); tell('コピーしました'); } catch { tell('コピーできませんでした。CSV か印刷を使ってください'); }
  };

  /* ---- 印刷: 入力欄は高さが切れるので、書いた内容を文字にして並べる ---- */
  const forPrint = () => {
    $$('.pv').forEach((n) => n.remove());
    $$('.in').forEach((n) => {
      const p = document.createElement('span'); p.className = 'pv';
      p.textContent = n.type === 'date' ? dateLabel(n.value) : n.value;
      n.after(p);
    });
  };
  window.addEventListener('beforeprint', forPrint);
  window.addEventListener('afterprint', () => $$('.pv').forEach((n) => n.remove()));

  load();
  const msg = say.textContent;
  paint();
  if (!msg && !isEmptyState(state)) {
    const u = new Date(state.updated);
    tell(isNaN(u) ? '前回の記入を開きました' : `${u.getMonth() + 1}/${u.getDate()} に記入した内容を開きました`);
  }
  if (!canSave && !msg) tell('この端末に保存できません。閉じる前に、CSV か印刷で残してください。');
  el.classList.add('is-ready');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => $$('textarea').forEach(grow));
  let w = window.innerWidth;
  window.addEventListener('resize', () => { if (w !== window.innerWidth) { w = window.innerWidth; $$('textarea').forEach(grow); } });
}
