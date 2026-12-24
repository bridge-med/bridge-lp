/* 二度手間さがし — 画面遷移・保存・出力整形
 * チェックは localStorage にのみ保存する。外部送信はしない。AIも使わない。
 * 時間は利用者の入力(頻度×1回あたり)から計算した目安であり、測定値ではない。
 */

'use strict';

(function () {
  const STORAGE_KEY = 'nidodema_v1';

  const views = {
    intro: document.getElementById('view-intro'),
    dept: document.getElementById('view-dept'),
    check: document.getElementById('view-check'),
    result: document.getElementById('view-result'),
  };
  const toastEl = document.getElementById('toast');

  // sel: 項目idキーの { f: FREQ id, m: MINS id }(選ぶまでは null。選んでいない頻度や時間を、こちらで決めて合計に入れない) / custom: { label, cls, f, m } の配列
  // memo: 渡すときに添える記入者と、相談したいこと
  let state = { dept: null, sel: {}, custom: [], memo: { author: '', ask: '' } };

  /* ---------- 保存と復元 ---------- */

  /* 保存できないときは成功と言わず、画面の上に出し続ける。チェックは画面に残り、結果は渡せる */
  /* このタブで変えて、まだ保存できていない項目。読み直した同じ部署の内容には、これだけを重ねる */
  const changed = new Map();
  const known = (list, id) => (list.some((x) => x.id === id) ? id : null);
  function touch(path, apply) {
    changed.delete(path);
    changed.set(path, apply);
    apply(state);
  }
  function setSel(id, value) {
    touch('sel.' + id, (s) => { if (value) s.sel[id] = { f: value.f, m: value.m }; else delete s.sel[id]; });
  }
  /* 自分で足した項目は、名前と分類で同じものとみなす */
  function setCustom(item, removed) {
    const same = (c) => c.label === item.label && c.cls === item.cls;
    touch('custom.' + item.cls + '.' + item.label, (s) => {
      const i = s.custom.findIndex(same);
      if (removed) { if (i >= 0) s.custom.splice(i, 1); }
      else if (i >= 0) s.custom[i] = Object.assign({}, item);
      else s.custom.push(Object.assign({}, item));
    });
  }

  function save() {
    let ok = true;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { ok = false; }
    if (ok) changed.clear();
    document.getElementById('save-warn').hidden = ok;
    return ok;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return;
      const dept = DEPTS.some((x) => x.id === d.dept) ? d.dept : null;
      const sel = {};
      if (dept && d.sel && typeof d.sel === 'object') {
        TASKS[dept].forEach((t) => {
          const s = d.sel[t.id];
          if (s && typeof s === 'object') sel[t.id] = { f: known(FREQ, s.f), m: known(MINS, s.m) };
        });
      }
      const custom = Array.isArray(d.custom)
        ? d.custom.filter((c) => c && typeof c.label === 'string' && c.label.trim() && CLASSES[c.cls])
            .map((c) => ({ label: c.label.trim().slice(0, 80), cls: c.cls, f: known(FREQ, c.f), m: known(MINS, c.m) }))
        : [];
      const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
      const memo = { author: text(d.memo && d.memo.author, 40), ask: text(d.memo && d.memo.ask, 200) };
      state = { dept, sel, custom, memo };
    } catch (e) {
      /* 読めない保存データは最初から始める。上書きする前に控えを残す */
      try { localStorage.setItem(STORAGE_KEY + '_bak', localStorage.getItem(STORAGE_KEY)); } catch (x) { /* 控えも残せない端末では何もしない */ }
    }
  }

  function hasAnyInput() {
    return Object.keys(state.sel).length > 0 || state.custom.length > 0;
  }

  /* ---------- 共通 ---------- */

  /* 端末の「戻る」で、ひとつ前の画面に戻れるように履歴を積む */
  function show(name, fromHistory) {
    const current = Object.keys(views).find((k) => views[k].classList.contains('on'));
    Object.keys(views).forEach((k) => views[k].classList.remove('on'));
    void views[name].offsetWidth;
    views[name].classList.add('on');
    if (!fromHistory && current && current !== name) history.pushState({ nidodemaView: name }, '');
    if (current) {
      const heading = views[name].querySelector('h1, h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  const freqOf = (id) => FREQ.find((f) => f.id === id);
  const minsOf = (id) => MINS.find((m) => m.id === id);

  /* 月あたり分数 → 「月およそ◯時間/◯分」。0.5時間単位に丸めた目安 */
  function fmtMonthly(mins) {
    if (mins < 60) return '月およそ' + mins + '分';
    const h = Math.round(mins / 30) / 2;
    return '月およそ' + (Number.isInteger(h) ? h : h.toFixed(1)) + '時間';
  }

  function monthlyMins(s) {
    return s.f && s.m ? freqOf(s.f).n * minsOf(s.m).n : 0;
  }

  function estText(e) {
    if (e.mins) return freqOf(e.f).label + ' × ' + minsOf(e.m).label + ' → ' + fmtMonthly(e.mins);
    if (e.f) return freqOf(e.f).label + '、時間は未選択';
    return e.m ? '1回' + minsOf(e.m).label + '、頻度は未選択' : '頻度と時間は未選択';
  }

  const anyTime = (g) => [...g.a, ...g.b, ...g.c].some((e) => e.mins);

  /* 見直せそうな手作業の合計と、頻度か時間が選ばれていない件数 */
  function reducibleOf(g) {
    const items = [...g.a, ...g.b];
    return { count: items.length, mins: items.reduce((s, e) => s + e.mins, 0), unset: items.filter((e) => !e.mins).length };
  }

  /* ---------- ① 入口 ---------- */

  function renderIntro() {
    const started = hasAnyInput() || state.dept;
    document.getElementById('intro-start').hidden = !!started;
    document.getElementById('intro-continue').hidden = !started;
    document.getElementById('intro-restart').hidden = !started;
    show('intro');
  }

  document.getElementById('intro-start').addEventListener('click', () => {
    state.dept ? enterCheck() : show('dept');
  });
  document.getElementById('intro-continue').addEventListener('click', () => {
    state.dept ? enterCheck() : show('dept');
  });
  document.getElementById('intro-restart').addEventListener('click', () => {
    if (!confirm('チェックをすべて消して、最初からやり直します。よろしいですか。')) return;
    state = { dept: null, sel: {}, custom: [], memo: { author: '', ask: '' } };
    changed.clear();
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(STORAGE_KEY + '_bak'); document.getElementById('save-warn').hidden = true; }
    catch (e) { toast('端末の保存は消せていません'); }
    show('dept');
  });

  /* ---------- ② 部署選択 ---------- */

  function renderDepts() {
    const list = document.getElementById('dept-list');
    list.innerHTML = DEPTS.map((d) =>
      '<button type="button" class="dept-item" data-dept="' + d.id + '">' +
        '<span>' + esc(d.name) + '</span><span class="arrow" aria-hidden="true">→</span>' +
      '</button>'
    ).join('');
    list.querySelectorAll('.dept-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.dept;
        if (state.dept && state.dept !== next && hasAnyInput()) {
          if (!confirm('部署を変えると、いまのチェックは消えます。よろしいですか。')) return;
          state.sel = {};
          state.custom = [];
        }
        if (state.dept !== next) changed.clear();
        state.dept = next;
        save();
        enterCheck();
      });
    });
  }

  document.getElementById('dept-back').addEventListener('click', () => renderIntro());

  /* ---------- ③ 手作業チェック ---------- */

  function chipRow(kind, list, chosen, taskId) {
    return '<div class="chips" role="group" aria-label="' + (kind === 'f' ? '頻度' : '1回あたりの時間') + '">' +
      '<span class="chips-k">' + (kind === 'f' ? '頻度' : '1回') + '</span>' +
      list.map((o) =>
        '<button type="button" aria-pressed="' + (o.id === chosen) + '" class="chip' + (o.id === chosen ? ' on' : '') + '" data-task="' + taskId + '" data-' + kind + '="' + o.id + '">' + o.label + '</button>'
      ).join('') +
      '</div>';
  }

  function taskRow(t, s, removable) {
    const on = !!s;
    return '<div class="task' + (on ? ' on' : '') + '">' +
      '<button type="button" class="task-head" data-toggle="' + t.id + '" aria-expanded="' + on + '">' +
        '<span class="task-box" aria-hidden="true"></span>' +
        '<span class="task-label">' + esc(t.label) + '</span>' +
        (on && monthlyMins(s) ? '<span class="task-est">' + fmtMonthly(monthlyMins(s)) + '</span>' : '') +
      '</button>' +
      (on
        ? '<div class="task-detail">' +
            chipRow('f', FREQ, s.f, t.id) +
            chipRow('m', MINS, s.m, t.id) +
            (removable ? '<div class="task-ops"><button type="button" class="task-del" data-del="' + t.id + '">この項目を消す</button></div>' : '') +
          '</div>'
        : '') +
      '</div>';
  }

  /* 描き直しても、キーボードの現在地を保つ */
  function focusKey(el) {
    if (!el || !el.dataset) return null;
    if (el.dataset.toggle) return '[data-toggle="' + el.dataset.toggle + '"]';
    if (el.dataset.task) return '[data-task="' + el.dataset.task + '"]' + (el.dataset.f ? '[data-f="' + el.dataset.f + '"]' : '[data-m="' + el.dataset.m + '"]');
    return null;
  }

  function renderCheck() {
    const key = focusKey(document.activeElement);
    document.getElementById('check-dept').textContent = DEPTS.find((d) => d.id === state.dept).name;

    const listEl = document.getElementById('task-list');
    listEl.innerHTML =
      TASKS[state.dept].map((t) => taskRow(t, state.sel[t.id], false)).join('') +
      state.custom.map((c, i) => taskRow({ id: 'c' + i, label: c.label }, { f: c.f, m: c.m }, true)).join('');

    // 行のタップで選択/解除。頻度と時間は、選ぶまで空のまま
    listEl.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggle;
        if (id.startsWith('c')) return; // 自由追加の行は消すボタンでのみ外す
        setSel(id, state.sel[id] ? null : { f: null, m: null });
        save();
        renderCheck();
      });
    });
    listEl.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = chip.dataset.task;
        const target = id.startsWith('c') ? state.custom[Number(id.slice(1))] : state.sel[id];
        if (!target) return;
        const next = Object.assign({}, target);
        if (chip.dataset.f) next.f = chip.dataset.f;
        if (chip.dataset.m) next.m = chip.dataset.m;
        if (id.startsWith('c')) setCustom(next); else setSel(id, next);
        save();
        renderCheck();
      });
    });
    listEl.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.custom[Number(btn.dataset.del.slice(1))];
        if (item) setCustom(item, true);
        save();
        renderCheck();
      });
    });

    if (key) { const again = listEl.querySelector(key); if (again) again.focus({ preventScroll: true }); }

    const count = Object.keys(state.sel).length + state.custom.length;
    const next = document.getElementById('check-result');
    next.disabled = !count;
    next.textContent = count ? '結果を見る(' + count + '件)' : '結果を見る';
  }

  function enterCheck() {
    renderCheck();
    show('check');
  }

  /* 自由追加:1欄+分類の3択 */
  let customCls = null;

  function renderCustomCls() {
    document.querySelectorAll('#custom-cls .chip').forEach((c) => {
      c.classList.toggle('on', c.dataset.cls === customCls);
      c.setAttribute('aria-pressed', c.dataset.cls === customCls);
    });
  }

  document.querySelectorAll('#custom-cls .chip').forEach((c) => {
    c.addEventListener('click', () => {
      customCls = c.dataset.cls === customCls ? null : c.dataset.cls;
      renderCustomCls();
    });
  });

  document.getElementById('custom-add').addEventListener('click', () => {
    const input = document.getElementById('custom-label');
    const label = input.value.trim().slice(0, 80);
    if (!label) { toast('手作業をひとことで書いてください'); input.focus(); return; }
    if (!customCls) { toast('三つの分けかたから、近いものを選んでください'); return; }
    setCustom({ label, cls: customCls, f: null, m: null });
    input.value = '';
    customCls = null;
    renderCustomCls();
    save();
    renderCheck();
  });

  document.getElementById('check-dept-change').addEventListener('click', () => show('dept'));
  document.getElementById('check-back').addEventListener('click', () => renderIntro());
  document.getElementById('check-result').addEventListener('click', () => {
    renderResult();
    show('result');
  });

  /* ---------- ④ 結果 ---------- */

  function entriesByCls() {
    const groups = { a: [], b: [], c: [] };
    TASKS[state.dept].forEach((t) => {
      const s = state.sel[t.id];
      if (s) groups[t.cls].push({ label: t.label, step: t.step, why: WHY[t.id], mins: monthlyMins(s), f: s.f, m: s.m });
    });
    state.custom.forEach((c) => {
      groups[c.cls].push({ label: c.label, step: CUSTOM_STEP[c.cls], why: CUSTOM_WHY[c.cls], mins: monthlyMins(c), f: c.f, m: c.m, custom: true });
    });
    groups.a.sort((x, y) => y.mins - x.mins);
    groups.b.sort((x, y) => y.mins - x.mins);
    return groups;
  }

  function renderResult() {
    const g = entriesByCls();
    const r = reducibleOf(g);

    const stmt = r.mins ? ['見直せそうな手作業が、', fmtMonthly(r.mins) + 'ぶん見つかりました。']
      : r.count ? ['見直せそうな手作業が、', r.count + '件見つかりました。']
        : ['チェックが付いたのは、', '人がやるべき仕事だけでした。'];
    document.getElementById('result-stmt').innerHTML = stmt.map((s) => '<span class="ph">' + esc(s) + '</span>').join('');
    const unset = document.getElementById('result-unset');
    unset.hidden = !r.unset;
    unset.textContent = r.mins
      ? r.unset + '件は頻度か時間が未選択のため、合計に入れていません。「チェックにもどる」で選べます。'
      : '頻度と1回あたりの時間を選ぶと、月の目安が出ます。「チェックにもどる」で選べます。';

    const wrap = document.getElementById('result-groups');
    const timed = anyTime(g); // ひとつも時間が無いときは、行ごとに「未選択」を繰り返さない
    wrap.innerHTML = ['a', 'b', 'c'].map((k) => {
      const items = g[k];
      if (!items.length) return '';
      const cls = CLASSES[k];
      const total = items.reduce((s, e) => s + e.mins, 0);
      const sub = k === 'c' || !total ? '' : '<span class="grp-sum">合計 ' + fmtMonthly(total) + '</span>';
      return '<section class="grp grp-' + k + '">' +
        '<div class="grp-head"><h3>' + esc(cls.name) + '</h3>' + sub + '</div>' +
        '<p class="grp-desc">' + esc(cls.desc) + '</p>' +
        items.map((e) =>
          '<div class="res-row">' +
            '<div class="res-label">' + esc(e.label) +
              (e.custom ? '<span class="res-mine">自分で足した項目</span>' : '') + '</div>' +
            (timed ? '<div class="res-est">' + esc(estText(e)) + '</div>' : '') +
            '<div class="res-step"><span class="k">理由</span>' + esc(e.why) + '</div>' +
            '<div class="res-step"><span class="k">' + (k === 'c' ? '守りかた' : '最初の一歩') + '</span>' + esc(e.step) + '</div>' +
          '</div>'
        ).join('') +
      '</section>';
    }).join('');

    document.getElementById('memo-author').value = state.memo.author;
    document.getElementById('memo-ask').value = state.memo.ask;
    renderSheet(g);
  }

  function today() {
    const n = new Date();
    return n.getFullYear() + '年' + (n.getMonth() + 1) + '月' + n.getDate() + '日';
  }

  /* 上司や他部署へ渡す紙。画面の結果を、表1枚に詰め直す */
  function renderSheet(g) {
    const dept = DEPTS.find((d) => d.id === state.dept).name;
    const r = reducibleOf(g);
    const timed = anyTime(g);
    const table = (k, stepHead) => !g[k].length ? '' :
      '<h2>' + esc(CLASSES[k].name) + (k === 'c' ? '(削らずに残す)' : '') + '</h2>' +
      '<table><thead><tr><th>手作業と理由</th>' + (timed ? '<th class="num">月の目安</th>' : '') + '<th>' + stepHead + '</th></tr></thead><tbody>' +
      g[k].map((e) => '<tr><td>' + esc(e.label) + '<span class="why">' + esc(e.why) + '</span></td>' +
        (timed ? '<td class="num">' + (e.mins ? fmtMonthly(e.mins).replace('月およそ', '') : '未選択') + '</td>' : '') + '<td>' + esc(e.step) + '</td></tr>').join('') +
      '</tbody></table>';
    document.getElementById('sheet').innerHTML =
      '<header><h1>' + esc(dept) + 'の手作業の棚卸し</h1><p>' + today() +
      (state.memo.author ? ' 記入: ' + esc(state.memo.author) : '') + '</p></header>' +
      (r.count ? '<p class="sum">見直せそうな手作業: ' + r.count + '件' + (r.mins ? '、' + fmtMonthly(r.mins) + '(入力にもとづく目安' + (r.unset ? '。時間が未選択の' + r.unset + '件は含まない' : '') + ')' : '') + '</p>' : '') +
      (state.memo.ask ? '<p class="ask"><b>相談したいこと</b> ' + esc(state.memo.ask) + '</p>' : '') +
      table('a', '最初の一歩') + table('b', '最初の一歩') + table('c', '守りかた') +
      (timed ? '<p class="note">時間は、選んだ頻度と1回あたりの時間から計算した目安で、測定値ではありません(毎日22回、週に数回12回、週に1回4回、月に数回2回)。</p>' : '');
  }

  function buildCopyText() {
    const g = entriesByCls();
    const dept = DEPTS.find((d) => d.id === state.dept).name;
    const parts = [dept + 'の手作業の棚卸し(二度手間さがし)', ''];
    if (state.memo.author) parts.push('記入: ' + state.memo.author);
    if (state.memo.ask) parts.push('相談したいこと: ' + state.memo.ask, '');
    [['a', ''], ['b', ''], ['c', '(削らずに残す)']].forEach(([k, suffix]) => {
      const items = g[k];
      if (!items.length) return;
      const total = items.reduce((s, e) => s + e.mins, 0);
      const sum = k === 'c' || !total ? '' : ' 合計 ' + fmtMonthly(total);
      parts.push('■ ' + CLASSES[k].name + suffix + sum);
      if (k === 'c') parts.push('  ' + CLASSES.c.desc);
      items.forEach((e) => {
        parts.push('・' + e.label + '(' + estText(e) + ')');
        parts.push('  理由:' + e.why);
        parts.push('  ' + (k === 'c' ? '守りかた' : '最初の一歩') + ':' + e.step);
      });
      parts.push('');
    });
    if (anyTime(g)) parts.push('※時間は入力にもとづく目安です。月の回数は、' +
      FREQ.map((f) => f.label + 'を' + f.n + '回').join('、') + 'として計算しています。');
    return parts.join('\n');
  }

  document.getElementById('result-copy').addEventListener('click', () => {
    const text = buildCopyText();
    const done = () => toast('コピーしました');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  });

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('コピーできませんでした'); }
    document.body.removeChild(ta);
  }

  /* 別のタブで付けたチェックを、古い内容で上書きしない */
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    /* 別のタブが違う部署を開いたときは、このタブの画面と中身を変えない */
    try { if (state.dept && JSON.parse(e.newValue).dept !== state.dept) return; } catch (x) { return; }
    load();
    changed.forEach((apply) => apply(state));
    if (!state.dept) return;
    if (views.check.classList.contains('on')) renderCheck();
    if (views.result.classList.contains('on')) renderResult();
  });

  ['author', 'ask'].forEach((k) => {
    document.getElementById('memo-' + k).addEventListener('input', (ev) => {
      const value = ev.target.value.trim();
      touch('memo.' + k, (s) => { s.memo[k] = value; });
      save();
      renderSheet(entriesByCls());
    });
  });
  document.getElementById('result-print').addEventListener('click', () => window.print());

  window.addEventListener('popstate', (e) => {
    let name = (e.state && e.state.nidodemaView) || 'intro';
    if ((name === 'check' || name === 'result') && !state.dept) name = 'intro';
    if (name === 'check') renderCheck();
    if (name === 'result') renderResult();
    if (name === 'intro') renderIntro();
    show(name, true);
  });

  document.getElementById('result-back').addEventListener('click', () => enterCheck());
  document.getElementById('result-top').addEventListener('click', () => renderIntro());

  /* ---------- テーマ切替 ---------- */

  document.getElementById('themeBtn').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bridge-theme', next); } catch (e) {}
  });

  /* ---------- 起動 ---------- */

  load();
  renderDepts();
  renderIntro();
})();
