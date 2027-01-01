/* 掲示じたく — 画面遷移・保存・出力
 * 入力は localStorage にのみ保存する。外部送信はしない。AIも使わない。
 * 文面の型は data.js の KEIJI_TYPES。ここは型を描画して埋めるだけ。
 */

'use strict';

(function () {
  const STORAGE_KEY = 'keiji_v1';

  const views = {
    select: document.getElementById('view-select'),
    form: document.getElementById('view-form'),
    output: document.getElementById('view-output'),
  };
  const toastEl = document.getElementById('toast');

  /* state.data は型idごとの入力値。common(施設名など)は型をまたいで使い回す */
  let state = { typeId: null, common: { facility: '', signer: '', issueDate: '' }, data: {} };
  let outputTab = 'poster';

  /* ---------- 保存と復元 ---------- */

  /* 保存できないときは成功と言わず、画面の上に出し続ける。入力は画面に残り、掲示は作れる */
  /* このタブで変えて、まだ保存できていない項目。読み直した内容には、これだけを重ねる */
  const changed = new Map();
  function touch(path, apply) {
    changed.delete(path);
    changed.set(path, apply);
    apply(state);
  }
  function setField(typeId, key, value) {
    touch(typeId + '.' + key, (s) => { (s.data[typeId] || (s.data[typeId] = {}))[key] = value; });
  }
  function setCommon(key, value) { touch('common.' + key, (s) => { s.common[key] = value; }); }

  function save() {
    let ok = true;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { ok = false; }
    if (ok) changed.clear();
    document.getElementById('save-warn').hidden = ok;
    document.querySelector('.form-note').hidden = !ok;
    return ok;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        if (s.common && typeof s.common === 'object') state.common = Object.assign(state.common, s.common);
        if (s.data && typeof s.data === 'object') state.data = s.data;
        if (KEIJI_TYPES.some((t) => t.id === s.typeId)) state.typeId = s.typeId;
      }
    } catch (e) {
      /* 読めない保存データは、上書きする前に控えを残す */
      try { localStorage.setItem(STORAGE_KEY + '_bak', localStorage.getItem(STORAGE_KEY)); } catch (x) { /* 控えも残せない端末では何もしない */ }
    }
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

  /* 端末の「戻る」で、ひとつ前の画面に戻れるように履歴を積む */
  function show(name, fromHistory) {
    const current = Object.keys(views).find((k) => views[k].classList.contains('on'));
    Object.keys(views).forEach((k) => views[k].classList.remove('on'));
    void views[name].offsetWidth;
    views[name].classList.add('on');
    if (!fromHistory && current && current !== name) history.pushState({ keijiView: name }, '');
    if (current) {
      const heading = views[name].querySelector('h1, h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
    if (name === 'output') fitPoster();
  }

  function today() {
    const n = new Date();
    return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
  }

  function currentType() { return KEIJI_TYPES.find((t) => t.id === state.typeId) || null; }
  function fieldsOf(typeId) { return state.data[typeId] || (state.data[typeId] = {}); }

  /* ---------- ① 種類を選ぶ ---------- */

  function renderSelect() {
    const grid = document.getElementById('type-grid');
    grid.innerHTML = '';
    KEIJI_TYPES.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'type-card';
      btn.innerHTML = '<span class="type-name">' + esc(t.name) + '</span><span class="type-desc">' + esc(t.desc) + '</span>';
      btn.addEventListener('click', () => {
        state.typeId = t.id;
        save();
        renderForm();
        show('form');
      });
      grid.appendChild(btn);
    });
  }

  /* ---------- ② 埋める ---------- */

  function fieldControl(f, value) {
    const id = 'f-' + f.key;
    if (f.type === 'select') {
      const hasCustom = !!f.custom;
      const opts = f.options.map((o) => '<option value="' + esc(o) + '"' + (value === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('');
      const isCustom = hasCustom && value && !f.options.includes(value);
      return '<select id="' + id + '" data-key="' + f.key + '"' + (hasCustom ? ' data-custom="1"' : '') + '>'
        + opts
        + (hasCustom ? '<option value="__custom__"' + (isCustom ? ' selected' : '') + '>' + esc(f.custom) + '</option>' : '')
        + '</select>'
        + (hasCustom ? '<input type="text" id="' + id + '-custom" class="custom-input" data-custom-for="' + f.key + '" placeholder="' + esc(f.customPlaceholder || '') + '" value="' + (isCustom ? esc(value) : '') + '"' + (isCustom ? ' required' : ' hidden') + '>' : '');
    }
    if (f.type === 'textarea') {
      return '<textarea id="' + id + '" data-key="' + f.key + '" rows="3" placeholder="' + esc(f.placeholder || '') + '"' + (f.required ? ' required' : '') + '>' + esc(value || '') + '</textarea>';
    }
    return '<input type="' + (f.type === 'date' ? 'date' : 'text') + '" id="' + id + '" data-key="' + f.key + '" value="' + esc(value || '') + '" placeholder="' + esc(f.placeholder || '') + '"' + (f.required ? ' required' : '') + '>';
  }

  function fieldRow(f, value) {
    return '<div class="field" data-field="' + f.key + '">'
      + '<label for="f-' + f.key + '">' + esc(f.label) + (f.required ? '<span class="req">必須</span>' : '') + '</label>'
      + fieldControl(f, value)
      + (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '')
      + '</div>';
  }

  function renderForm() {
    const t = currentType();
    if (!t) return;
    document.getElementById('form-title').textContent = t.name;
    const data = fieldsOf(t.id);
    const formEl = document.getElementById('form-fields');
    /* 前回の「掲示する日」が過ぎていたら今日にする。古い日付のまま貼らないため */
    if (state.common.issueDate && state.common.issueDate < today()) { setCommon('issueDate', today()); save(); }

    const common = [
      { key: '_facility', label: '医院・施設の名前', type: 'text', required: true, placeholder: '例: ブリッジ内科クリニック' },
      { key: '_signer', label: '差出の肩書や名前', type: 'text', placeholder: '例: 院長', hint: '空欄なら、施設名だけが載ります' },
      { key: '_issueDate', label: '掲示する日', type: 'date', hint: '掲示の右上に載る日付です。空欄なら載りません' },
    ];
    formEl.innerHTML =
      t.fields.map((f) => fieldRow(f, data[f.key])).join('')
      + '<div class="field-sep">差出について</div>'
      + common.map((f) => fieldRow(f, state.common[f.key.slice(1)])).join('');

    applyShowIf(t);
    document.getElementById('form-clear').hidden = !Object.values(data).some(Boolean);
    markDates(t);

    formEl.querySelectorAll('input, select, textarea').forEach((el) => {
      el.addEventListener('input', () => onFieldInput(t, el));
      el.addEventListener('change', () => onFieldInput(t, el));
    });
  }

  /* 前回の日付が残っているとそのまま貼ってしまうので、過ぎた日付には注意を出す。前後関係の誤りは送信を止める */
  function markDates(t) {
    const errors = keijiCheckDates(t.id, fieldsOf(t.id));
    t.fields.filter((f) => f.type === 'date').forEach((f) => {
      const el = document.getElementById('f-' + f.key);
      const row = el.closest('.field');
      const err = errors.find((e) => e.key === f.key);
      el.setCustomValidity(err && !row.hidden ? err.message : '');
      const missing = row.hidden ? null : keijiMissingDates(t.id, fieldsOf(t.id)).find((e) => e.key === f.key);
      const msg = err ? err.message : missing ? missing.message : (el.value && el.value < today() ? '過ぎた日付が入っています' : '');
      let p = row.querySelector('.warn');
      if (!msg) { if (p) p.remove(); return; }
      if (!p) { p = document.createElement('p'); p.className = 'warn'; p.setAttribute('role', 'status'); row.appendChild(p); }
      p.textContent = msg;
    });
  }

  const taken = new WeakMap(); // 欄 → 最後に受け取った値
  function onFieldInput(t, el) {
    // 打った後に欄を離れただけなら、変えたことにしない。別のタブで直した欄を古い値で戻さないため
    if (taken.get(el) === el.value) { save(); return; }
    taken.set(el, el.value);
    if (el.dataset.customFor) {
      setField(t.id, el.dataset.customFor, el.value.trim());
      document.getElementById('form-clear').hidden = false;
      save();
      return;
    }
    const key = el.dataset.key;
    if (!key) return;
    if (key.startsWith('_')) {
      setCommon(key.slice(1), el.value.trim());
      save();
      return;
    }
    if (el.tagName === 'SELECT' && el.dataset.custom) {
      const customInput = document.getElementById('f-' + key + '-custom');
      if (el.value === '__custom__') {
        customInput.hidden = false;
        customInput.required = true;
        customInput.focus();
        setField(t.id, key, customInput.value.trim());
      } else {
        customInput.hidden = true;
        customInput.required = false;
        setField(t.id, key, el.value);
      }
    } else {
      setField(t.id, key, el.value.trim());
    }
    applyShowIf(t);
    markDates(t);
    document.getElementById('form-clear').hidden = false;
    save();
  }

  /* showIf: {until:'終了日が決まっている'} のような条件で行を出し入れする */
  function applyShowIf(t) {
    const data = fieldsOf(t.id);
    t.fields.forEach((f) => {
      if (!f.showIf) return;
      const row = document.querySelector('[data-field="' + f.key + '"]');
      if (!row) return;
      const on = Object.keys(f.showIf).every((k) => (data[k] || t.fields.find((x) => x.key === k).options[0]) === f.showIf[k]);
      row.hidden = !on;
    });
  }

  /* ---------- ③ できあがり ---------- */

  function buildResult() {
    const t = currentType();
    if (!t) return null;
    return t.build(fieldsOf(t.id));
  }

  function renderBlocks(blocks) {
    return blocks.map((b) => {
      if (b.t === 'big') return '<p class="poster-big">' + b.parts.map((s) => '<span>' + esc(s) + '</span>').join(' ') + '</p>';
      if (b.t === 'pre') {
        return '<div class="poster-pre">' + (b.label ? '<span class="poster-pre-label">' + esc(b.label) + '</span>' : '')
          + esc(b.text).split('\n').map((l) => '<span class="poster-pre-line">' + l + '</span>').join('') + '</div>';
      }
      if (b.t === 'kv') {
        return '<dl class="poster-kv">' + b.items.map((i) => '<div><dt>' + esc(i.k) + '</dt><dd>' + esc(i.v || '〇〇') + '</dd></div>').join('') + '</dl>';
      }
      return '<p' + (b.keep ? ' class="poster-keep"' : '') + '>' + esc(b.text) + '</p>';
    }).join('');
  }

  function renderOutput() {
    const r = buildResult();
    if (!r) return;
    const issue = keijiFormatIssueDate(state.common.issueDate);
    document.getElementById('poster').innerHTML =
      '<div class="poster-head">' + (issue ? '<span>' + esc(issue) + '</span>' : '') + '</div>'
      + '<h2 class="poster-title">' + esc(r.title) + '</h2>'
      + '<div class="poster-body">' + renderBlocks(r.blocks) + '</div>'
      + '<div class="poster-foot"><span>' + esc(state.common.facility || '〇〇クリニック')
      + (state.common.signer ? '</span><span class="poster-signer">' + esc(state.common.signer) : '') + '</span></div>';
    document.getElementById('web-text').textContent = r.web;
    document.getElementById('web-count').textContent = r.web.length + '字';
    setTab(outputTab);
  }

  /* 掲示の文字の大きさを A4 一枚に合わせる。短い掲示は大きく、長い掲示は小さくする。
     下限まで小さくしても入らないときは、2枚になることを画面で知らせる */
  const FIT_MAX = 1.3;
  const FIT_MIN = 0.7;
  const LONG_TEXT = 3000;
  function fitPoster() {
    const poster = document.getElementById('poster');
    /* とても長い文(A4 には入らない長さ)は、文節での折り返しをやめる。3 万字で画面が十数秒止まっていた。文は切らない。
       寸法を読むと折り返しの計算が走るので、読む前に付ける */
    poster.classList.toggle('is-long', poster.textContent.length > LONG_TEXT);
    if (!poster.clientWidth) return;
    /* 文字の大きさは紙の幅の比率で決まる。狭い画面は文字の丸めで折り返しが印刷と変わるため、
       いつも印刷と同じ幅(210mm=794px)にして測る */
    const box = poster.parentNode;
    box.style.width = (794 + box.offsetWidth - poster.offsetWidth) + 'px';
    const width = poster.clientWidth;
    const limit = width * 290 / 210; // 印刷の 294mm より少し手前で判定する
    poster.style.aspectRatio = 'auto';
    /* いちばん小さくしても入らない長さなら、大きい方から順に試さない(長い文で画面が十数秒止まっていた) */
    poster.style.setProperty('--fit', FIT_MIN.toFixed(2));
    let fit = poster.offsetHeight > limit ? FIT_MIN : FIT_MAX;
    for (;;) {
      poster.style.setProperty('--fit', fit.toFixed(2));
      if (poster.offsetHeight <= limit || fit <= FIT_MIN) break;
      fit = Math.max(FIT_MIN, fit - 0.05);
    }
    document.getElementById('fit-warn').hidden = poster.offsetHeight <= limit;
    poster.style.aspectRatio = '';
    box.style.width = '';
  }

  /* 掲示のテキスト版(メール等に貼る用) */
  function posterAsText() {
    const r = buildResult();
    if (!r) return '';
    const issue = keijiFormatIssueDate(state.common.issueDate);
    const lines = [];
    if (issue) lines.push(issue, '');
    lines.push(r.title, '');
    r.blocks.forEach((b) => {
      if (b.t === 'kv') b.items.forEach((i) => lines.push(i.k + ': ' + (i.v || '')));
      else if (b.t === 'pre') { if (b.label) lines.push('【' + b.label + '】'); lines.push(b.text); }
            else lines.push(b.text);
      lines.push('');
    });
    lines.push(state.common.facility + (state.common.signer ? ' ' + state.common.signer : ''));
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function setTab(name) {
    outputTab = name;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.getElementById('pane-poster').hidden = name !== 'poster';
    document.getElementById('pane-web').hidden = name !== 'web';
    if (name === 'poster') fitPoster();
  }

  function copyText(text, doneMsg) {
    const finish = () => toast(doneMsg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish, () => fallbackCopy(text, finish));
    } else {
      fallbackCopy(text, finish);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('コピーできませんでした。長押しで選択してください'); }
    document.body.removeChild(ta);
  }

  /* ---------- 起動 ---------- */

  function init() {
    load();
    renderSelect();

    document.getElementById('form-el').addEventListener('submit', (e) => {
      e.preventDefault();
      renderOutput();
      show('output');
    });
    document.getElementById('form-back').addEventListener('click', () => show('select'));
    document.getElementById('form-clear').addEventListener('click', () => {
      const cleared = state.typeId;
      [...changed.keys()].filter((k) => k.startsWith(cleared + '.')).forEach((k) => changed.delete(k));
      touch(cleared + '.*', (s) => { s.data[cleared] = {}; });
      const ok = save();
      renderForm();
      toast(ok ? 'この種類の入力を消しました' : '画面の入力は消しましたが、端末の保存は消せていません');
    });
    /* 別のタブで書いた内容を、古い内容で上書きしない */
    /* 別のタブの内容を読み直し、このタブで保存できていない項目だけを重ねる。開いている種類はこのタブのものを保つ */
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY) return;
      const typeId = state.typeId;
      load();
      changed.forEach((apply) => apply(state));
      state.typeId = typeId;
    });
    window.addEventListener('popstate', (e) => {
      const name = (e.state && e.state.keijiView) || 'select';
      if (name === 'form') renderForm();
      if (name === 'output') renderOutput();
      show(name, true);
    });
    document.fonts.ready.then(fitPoster);
    window.addEventListener('beforeprint', () => {
      if (!views.output.classList.contains('on')) return;
      const pane = document.getElementById('pane-poster');
      const was = pane.hidden;
      pane.hidden = false;
      fitPoster();
      pane.hidden = was;
    });
    document.getElementById('out-edit').addEventListener('click', () => { renderForm(); show('form'); });
    document.getElementById('out-restart').addEventListener('click', () => show('select'));

    document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
    document.getElementById('btn-print').addEventListener('click', () => window.print());
    document.getElementById('btn-copy-poster').addEventListener('click', () => copyText(posterAsText(), '掲示の文面をコピーしました'));
    document.getElementById('btn-copy-web').addEventListener('click', () => {
      const r = buildResult();
      if (r) copyText(r.web, 'ホームページ用の文面をコピーしました');
    });

    /* テーマ切替(bridge-theme は BRIDGE 全体で共通のキー) */
    document.getElementById('themeBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      try { localStorage.setItem('bridge-theme', cur); } catch (e) { /* 保存できなくても切替は効かせる */ }
    });

    show('select');
  }

  init();
})();
