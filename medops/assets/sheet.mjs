/* ================================================================
   医療管理実務ライブラリ — 書式の画面
   入力欄は build.mjs が HTML に書いてある。ここは、読み込み・保存・期限の計算・持ち出しだけを足す。
   記入した内容は端末のブラウザの中だけに置き、どこへも送らない。
   ================================================================ */
import {
  STORE_PREFIX, emptyState, parseState, isEmptyState, rowFilled, orphans, progress, dueIn, endOf, endOdd, writeSheet, newRowId, dateLabel, baseText, dowLabel, diffText, defaultRows, tableRows, toCsv, toText, toBackup, readBackup,
} from './sheet-core.mjs';

const root = document.getElementById('sheet');
if (root) start(root, JSON.parse(document.getElementById('sheetModel').textContent));

function start(el, model) {
  const key = STORE_PREFIX + model.id;
  const unreadKey = key + ':unread';
  const $ = (s, r = el) => r.querySelector(s);
  const $$ = (s, r = el) => Array.from(r.querySelectorAll(s));
  const say = $('[data-say]');
  const undoBtn = $('[data-undo]');
  const items = new Map(model.blocks.filter((b) => b.type === 'checks').flatMap((b) => b.items).map((i) => [i.k, i]));
  const letters = new Map(model.blocks.filter((b) => b.type === 'letters').flatMap((b) => b.items).map((i) => [i.k, i.body]));
  const tables = model.blocks.filter((b) => b.type === 'table');
  let state = emptyState();
  let undo = null;
  let undoUnread = null;
  let dirty = false; /* 画面の内容が、まだ端末に保存できていない */
  let unkept = null; /* 読めない記録のうち、別の名前にまだ写せていないもの。写せるまで上書きしない */
  let merged = ''; /* 別のタブの行を足した知らせ。次の入力まで残す */
  let last = null; /* 最後に読み書きした記録(別のタブが間に書いていないかを見る)。保存できたときだけ進める */

  const retry = $('[data-retry]');
  const NOT_SAVED = '端末に保存できていません。閉じる前に、控えの書き出し・CSV・印刷で残してください。';
  const tell = (msg, withUndo) => { say.textContent = msg; undoBtn.hidden = !withUndo; if (!withUndo) undo = null; };
  const setDirty = (v) => { dirty = v; retry.hidden = !v; };

  /* ---- 読み書き。save は保存できたら true ---- */
  const keep = (raw) => { try { localStorage.setItem(unreadKey, raw); unkept = null; } catch { unkept = raw; } return unkept === null; };
  const load = () => {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch { setDirty(true); tell(NOT_SAVED); return; }
    const r = parseState(raw);
    state = r.state; last = raw;
    if (r.ok) return;
    /* 読めない記録は消さない。別の名前に写せたときだけ、新しい記録で上書きする */
    if (keep(raw)) tell('前の記録を読み取れませんでした。元の記録は端末に残したまま、新しく始めます。');
    else { setDirty(true); tell('前の記録を読み取れず、控えを作る空きもありません。元の記録は変えていません。' + NOT_SAVED); }
  };
  const save = () => {
    let ok = false;
    try {
      if (unkept === null || keep(unkept)) {
        const r = writeSheet(localStorage, key, last, state, tables, keep);
        const moved = r.state !== state;
        state = r.state; last = r.last; ok = r.ok;
        if (moved) paint();
        if (r.notes.length) merged = '別のタブの内容と合わせました。表に行の重なりや、消したはずの行がないか確かめてください';
      }
    } catch { /* localStorage に触れない端末 */ }
    setDirty(!ok);
    tell(ok ? merged || 'この端末に保存しました' : NOT_SAVED);
    return ok;
  };
  let timer = 0;
  const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; save(); }, 400); };
  const flush = () => { if (timer) { clearTimeout(timer); timer = 0; save(); } };
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', (e) => { flush(); if (dirty && !isEmptyState(state)) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  /* 同じ書式を別のタブで直したら読み直す。まだ保存していない自分の入力があれば、それを重ねて保存する */
  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    if (timer || dirty) { clearTimeout(timer); timer = 0; save(); return; }
    const raw = localStorage.getItem(key); const r = parseState(raw);
    if (!r.ok) return;
    state = r.state; last = raw; paint();
    tell('別のタブで直した内容に合わせました');
  });

  /* ---- 描く ---- */
  const grow = (t) => { if (t.tagName !== 'TEXTAREA') return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  const setVal = (n, v) => { if (n.value !== v) n.value = v; grow(n); };
  const row = (k) => (state.rows[k] = state.rows[k] || { c: 0, d: '', o: '', m: '' });

  const paintDow = (li) => { const d = dowLabel($('[data-f="d"]', li).value); const o = $('[data-dow]', li); if (o) o.textContent = d; };
  const paintDue = (li) => {
    const i = items.get(li.dataset.k); const r = state.rows[i.k] || {};
    const auto = dueIn(model, state, i);
    const n = $('[data-f="d"]', li);
    setVal(n, r.d || auto);
    paintDow(li);
    li.classList.toggle('is-own', !!r.d && r.d !== auto);
  };
  const paintEnd = () => {
    const end = $('[data-end]'); if (!end) return;
    setVal(end, endOf(model, state));
    const odd = endOdd(model, state);
    $('[data-end-odd]').textContent = odd && `${model.end.label}も確かめてください。${odd}`;
  };
  /* 狭い画面では、期限・担当・メモを1行にまとめておき、押したら書く欄を開く */
  const paintSum = (li) => {
    const r = state.rows[li.dataset.k] || {}; const due = $('[data-f="d"]', li).value; const memo = (r.m || '').replace(/\s+/g, ' ');
    const short = memo.length > 40 ? `${memo.slice(0, 40)}…` : memo;
    $('[data-sum]', li).textContent = [due && !r.n && `期限 ${dateLabel(due)}`, r.o && `担当 ${r.o}`, short].filter(Boolean).join(' / ');
  };
  /* 数の表の増減。前月・前年同月の数の下に「今月は -258 (-11.2%)」と添える。b.diff は [今月の列, くらべる列, くらべる相手の名前] */
  const paintDiff = (d, b, r) => (b.diff || []).forEach((x) => { $(`[data-df="${x[1]}"]`, d).textContent = diffText(r, x, `${b.cols.find((c) => c.k === x[0]).label}は`); });
  const paintCount = () => {
    const p = progress(model, state); const c = $('[data-count]');
    if (c) c.textContent = `${p.done} / ${p.total} 済み${p.na ? `(該当なし ${p.na})` : ''}`;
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
        if ((b.diff || []).some((v) => v[1] === c.k)) { const o = document.createElement('small'); o.className = 'st-df'; o.dataset.df = c.k; l.append(o); }
      });
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'st-del'; x.dataset.del = n; x.setAttribute('aria-label', `${n + 1}行目を消す`); x.textContent = '×';
      d.append(x); body.append(d); paintDiff(d, b, r);
    });
    $$('textarea', body).forEach(grow);
  };
  const paint = () => {
    const base = $('[data-base]'); if (base) setVal(base, state.base);
    paintEnd();
    $$('.sc').forEach((li) => {
      const r = state.rows[li.dataset.k] || {};
      $('[data-f="c"]', li).checked = !!r.c; li.classList.toggle('is-done', !!r.c);
      const na = $('[data-f="n"]', li); if (na) { na.checked = !!r.n; li.classList.toggle('is-na', !!r.n); }
      setVal($('[data-f="o"]', li), r.o || ''); setVal($('[data-f="m"]', li), r.m || '');
      paintDue(li); paintSum(li);
    });
    $$('[data-field]').forEach((n) => setVal(n, state.fields[n.dataset.field] ?? letters.get(n.dataset.field) ?? ''));
    tables.forEach(paintTable);
    paintCount();
    const old = orphans(model, state); const ob = $('[data-old]');
    ob.hidden = !old.length;
    $('ul', ob).replaceChildren(...old.map(([, v]) => { const li = document.createElement('li'); li.textContent = v; return li; }));
  };

  /* ---- 入力 ---- */
  const paintDates = () => $$('.sc').forEach((li) => { paintDue(li); paintSum(li); });
  el.addEventListener('input', (e) => {
    const n = e.target;
    if (n.matches('[data-only]')) { el.classList.toggle('only-open', n.checked); return; }
    if (n.matches('[data-base]')) {
      state.base = n.value;
      paintEnd();
      paintDates();
    } else if (n.matches('[data-end]')) {
      state.end = ''; if (n.value !== endOf(model, state)) state.end = n.value;
      if (n.value) paintEnd(); /* 空は打ち直しの途中かもしれないので、離れたときに前日を入れ直す */
      paintDates();
    }
    else if (n.dataset.field) {
      const k = n.dataset.field;
      if (letters.get(k) === n.value) delete state.fields[k]; else state.fields[k] = n.value;
      grow(n);
    } else if (n.dataset.f) {
      const li = n.closest('.sc'); const r = row(li.dataset.k); const f = n.dataset.f;
      if (f === 'c') { r.c = n.checked ? 1 : 0; li.classList.toggle('is-done', n.checked); paintCount(); }
      else if (f === 'n') { if (n.checked) r.n = 1; else delete r.n; li.classList.toggle('is-na', n.checked); paintCount(); }
      else if (f === 'd') { r.d = n.value === dueIn(model, state, items.get(li.dataset.k)) ? '' : n.value; li.classList.toggle('is-own', !!r.d); paintDow(li); }
      else { r[f] = n.value; grow(n); }
      if (!rowFilled(r)) delete state.rows[li.dataset.k];
      paintSum(li);
    } else if (n.dataset.c) {
      const b = tables.find((t) => t.id === n.closest('[data-table]').dataset.table);
      state.tables[b.id] = tableRows(b, state);
      state.tables[b.id][+n.dataset.n][n.dataset.c] = n.value; grow(n);
      paintDiff(n.closest('.st-row'), b, state.tables[b.id][+n.dataset.n]);
    } else return;
    merged = '';
    saveSoon();
  });

  el.addEventListener('focusout', (e) => { if (e.target.matches('[data-end]')) paintEnd(); });

  /* 消す・戻す・読み込むは、保存できたかで知らせを分ける。どちらでも元に戻せる */
  const change = (msg, fn) => {
    flush(); undoUnread = null;
    const before = JSON.stringify(state);
    fn(); paint();
    const ok = save();
    tell(ok ? msg : `${msg.replace(/。$/, '')}(画面の上だけです)。${NOT_SAVED}`, true);
    undo = before;
  };
  const unreadNow = () => { try { return localStorage.getItem(unreadKey); } catch { return unkept; } };
  const download = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importFile = async (file) => {
    let r;
    try { r = file.size > 2e6 ? { ok: false, why: 'この書式の控えではありません' } : readBackup(await file.text(), model); } catch { r = { ok: false, why: 'ファイルを読めませんでした' }; }
    if (!r.ok) { tell(`${r.why}。いまの記入は変えていません。`); return; }
    flush();
    if (!isEmptyState(state) && !window.confirm('いまの記入を、控えの内容に置き換えますか。')) return;
    change('控えを読み込みました', () => { state = r.state; });
  };
  el.addEventListener('change', (e) => {
    const n = e.target;
    if (!n.matches('[data-import]')) return;
    const f = n.files && n.files[0]; n.value = '';
    if (f) importFile(f);
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('more' in b.dataset) {
      const li = b.closest('.sc'); const on = li.classList.toggle('is-open');
      b.setAttribute('aria-expanded', String(on)); $('b', b).textContent = on ? '閉じる' : '書く';
      if (on) $$('textarea', li).forEach(grow);
    } else if (b.dataset.add) {
      const t = tables.find((x) => x.id === b.dataset.add);
      state.tables[t.id] = [...tableRows(t, state), { _id: newRowId(), ...Object.fromEntries(t.cols.map((c) => [c.k, ''])) }];
      paintTable(t); save();
      const rows = $$('.st-row', tableEl(t.id)); $('textarea', rows[rows.length - 1]).focus();
    } else if (b.dataset.del) {
      const box = b.closest('[data-table]'); const t = tables.find((x) => x.id === box.dataset.table);
      change('1行消しました', () => { state.tables[t.id] = tableRows(t, state).filter((_, n) => n !== +b.dataset.del); });
      $('[data-add]', box).focus();
    } else if ('clear' in b.dataset) {
      const unread = unreadNow();
      if (isEmptyState(state) && unread === null) { tell('記入した内容はありません'); return; }
      if (!window.confirm(`この書式に記入した内容${unread === null ? '' : 'と、読み取れなかった前の記録'}を、すべて消しますか。`)) return;
      change('記入した内容を消しました', () => { state = emptyState(); unkept = null; if (unread !== null) { try { localStorage.removeItem(unreadKey); } catch { /* 下の save が伝える */ } } });
      undoUnread = unread;
    } else if ('undo' in b.dataset) {
      if (undo) {
        state = parseState(undo).state; paint();
        if (undoUnread !== null) { keep(undoUnread); undoUnread = null; }
        if (save()) tell('元に戻しました');
        else tell(`元に戻しました(画面の上だけです)。${NOT_SAVED}`);
      }
    } else if ('retry' in b.dataset) {
      clearTimeout(timer); timer = 0; save();
    } else if ('export' in b.dataset) {
      flush();
      download(new Blob([toBackup(model, state, unreadNow())], { type: 'application/json' }), `${model.title}_控え${state.base ? '_' + state.base : ''}.json`);
      tell('控えを書き出しました。別の端末では、この書式の「控えを読み込む」で開きます');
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
      download(new Blob([toCsv(model, state, today())], { type: 'text/csv;charset=utf-8' }), `${model.title}${state.base ? '_' + state.base : ''}.csv`);
      tell('CSV を書き出しました。Excel やスプレッドシートで開けます');
    } else if ('print' in b.dataset) { flush(); window.print(); }
  });
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); tell('コピーしました'); } catch { tell('コピーできませんでした。CSV か印刷を使ってください'); }
  };

  /* ---- 印刷: 入力欄は高さが切れるので、書いた内容を文字にして並べる。
     記入があるときは人に渡す紙なので、使い方の文と「迷いやすい場面」は載せず、印刷した日と進み具合を載せる(CSS の .pv-filled) ---- */
  const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
  const forPrint = () => {
    $$('.pv').forEach((n) => n.remove());
    const filled = !isEmptyState(state); const p = progress(model, state); const at = $('[data-printed]');
    document.documentElement.classList.toggle('pv-filled', filled);
    if (at) at.textContent = filled ? [`${dateLabel(today())} 印刷`, p.total && `${p.done} / ${p.total} 済み${p.na ? `(該当なし ${p.na})` : ''}`].filter(Boolean).join('　') : '';
    $$('.in').forEach((n) => {
      const p = document.createElement('span'); p.className = 'pv';
      p.textContent = n.matches('[data-base]') ? baseText(model, n.value) : n.type === 'date' ? dateLabel(n.value) : n.value;
      n.after(p);
    });
    /* 書いた行のある表では、まるごと空の行を紙に出さない(何も書いていない表は、手で書けるように残す) */
    $$('[data-rows]').forEach((t) => {
      const rows = $$('.st-row', t); const blank = rows.map((r) => $$('.in', r).every((n) => !n.value.trim()));
      rows.forEach((r, n) => r.classList.toggle('is-blank', blank[n] && blank.includes(false)));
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
  el.classList.add('is-ready');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => $$('textarea').forEach(grow));
  let w = window.innerWidth;
  window.addEventListener('resize', () => { if (w !== window.innerWidth) { w = window.innerWidth; $$('textarea').forEach(grow); } });
}
