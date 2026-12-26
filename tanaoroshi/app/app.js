/* 経験の棚卸し — 画面遷移・保存・出力整形
 * 答えは localStorage にのみ保存する。外部送信はしない。AIも使わない。
 * 出力は「決まった型に流し込むだけ」— 型は data.js の INTERVIEW と下の format 群。
 */

'use strict';

(function () {
  const STORAGE_KEY = 'tanaoroshi_v1';
  const TOTAL = QUESTIONS.length;

  const views = {
    intro: document.getElementById('view-intro'),
    role: document.getElementById('view-role'),
    quest: document.getElementById('view-quest'),
    materials: document.getElementById('view-materials'),
    output: document.getElementById('view-output'),
  };
  const toastEl = document.getElementById('toast');

  // answers: 質問indexキーの { scene, action, change, later }
  let state = { role: null, idx: 0, answers: {} };
  let outputTab = 'resume'; // 'resume' | 'interview'
  let dirty = false; // 質問の欄を手で変えたか。変えていなければ書き戻さない

  /* ---------- 保存と復元 ----------
   * 別のタブの答えを消さないように、書く前に保存済みを読み、ここで変えた答えだけを重ねる。
   * 保存できなかった答えは pending に残し、画面の上で知らせて、次の保存でもう一度書く */
  const BROKEN_KEY = STORAGE_KEY + '_broken';
  const pending = new Map(); // 質問index → 答え(消したものは null)
  let failed = false;
  let blocked = false; // 読めない元データの控えが作れないときは上書きしない

  // 保存済みを読む。なければ null。読めない中身は控えを取ってから捨てる
  function readStored() {
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
    if (!raw) return null;
    let data = null;
    try { data = JSON.parse(raw); } catch (e) {}
    const answers = {};
    let lost = !(data && typeof data === 'object' && data.answers && typeof data.answers === 'object');
    if (!lost) {
      Object.keys(data.answers).forEach((k) => {
        const a = data.answers[k];
        if (!a || typeof a !== 'object') { lost = true; return; }
        const item = { later: !!a.later };
        ['scene', 'action', 'change'].forEach((f) => { item[f] = typeof a[f] === 'string' ? a[f] : a[f] == null ? '' : String(a[f]); });
        if (QUESTIONS[k]) answers[k] = item;
      });
    }
    if (lost) {
      try {
        const kept = localStorage.getItem(BROKEN_KEY);
        if (kept === null) localStorage.setItem(BROKEN_KEY, raw);
        else if (kept !== raw && !localStorage.getItem(BROKEN_KEY + '.2')) localStorage.setItem(BROKEN_KEY + '.2', raw);
        blocked = false;
      } catch (e) { blocked = true; }
      if (!(data && data.answers)) return null;
    }
    return { role: data.role, idx: data.idx, answers };
  }

  function save() {
    const stored = readStored();
    if (stored) {
      pending.forEach((a, k) => { if (a) stored.answers[k] = a; else delete stored.answers[k]; });
      state.answers = stored.answers;
    }
    try {
      if (blocked) throw new Error('blocked');
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ role: state.role, idx: state.idx, answers: state.answers }));
      pending.clear();
      failed = false;
    } catch (e) { failed = true; }
    notice();
    return !failed;
  }

  function setAnswer(i, a) {
    if (a) state.answers[i] = a; else delete state.answers[i];
    pending.set(String(i), a);
    return save();
  }

  function apply(data) {
    state.role = ROLES.some((r) => r.id === data.role) ? data.role : null;
    state.idx = Number.isInteger(data.idx) && data.idx >= 0 && data.idx < TOTAL ? data.idx : 0;
    state.answers = data.answers;
  }

  function load() {
    const data = readStored();
    if (data) apply(data);
    try { if (localStorage.getItem(BROKEN_KEY) !== null) notice(); } catch (e) {}
  }

  // 読めなかった元データの控え(1つ目と2つ目)。なければ null
  function brokenText() {
    const kept = [BROKEN_KEY, BROKEN_KEY + '.2'].map((k) => localStorage.getItem(k)).filter((v) => v !== null);
    return kept.length ? kept.join('\n\n') : null;
  }

  /* 知らせ。保存できないときと、読めない控えがあるとき */
  let noticeEl = null;
  function notice() {
    let broken = null;
    try {
      broken = brokenText();
      // 閉じた知らせは出し直さない(控えは消さない)
      if (broken !== null && localStorage.getItem(STORAGE_KEY + '.seen') === String(broken.length)) broken = null;
    } catch (e) {}
    if (!noticeEl) {
      if (!failed && broken === null) return;
      noticeEl = document.createElement('div');
      noticeEl.className = 'save-note';
      noticeEl.setAttribute('role', 'alert');
      noticeEl.appendChild(document.createElement('p'));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ghost';
      btn.addEventListener('click', () => {
        if (failed) download('経験の棚卸し.txt', fullText());
        else download('経験の棚卸し-元のデータ.txt', brokenText() || '');
      });
      noticeEl.appendChild(btn);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn quiet';
      close.textContent = 'この知らせを閉じる';
      close.addEventListener('click', () => {
        try { localStorage.setItem(STORAGE_KEY + '.seen', String((brokenText() || '').length)); } catch (e) {}
        noticeEl.hidden = true;
      });
      noticeEl.appendChild(close);
      document.querySelector('main').prepend(noticeEl);
    }
    noticeEl.hidden = !failed && broken === null;
    noticeEl.firstChild.textContent = failed
      ? 'この端末に保存できていません。閉じたり再読み込みしたりすると、書いた内容が消えます。'
      : '前に保存された内容の一部を読めませんでした。元のデータは残しています。';
    noticeEl.children[1].textContent = failed ? 'いまの内容をファイルに残す' : '元のデータを書き出す';
    noticeEl.lastChild.hidden = failed;
  }

  window.addEventListener('beforeunload', (e) => {
    if (failed && hasAnyInput()) { e.preventDefault(); e.returnValue = ''; }
  });

  // 別のタブで書いた答えを取り込む。いま書いている欄は変えない
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    if (e.newValue === null) { state = { role: null, idx: 0, answers: {} }; pending.clear(); renderIntro(); return; }
    const data = readStored();
    if (!data) return;
    pending.forEach((a, k) => { if (a) data.answers[k] = a; else delete data.answers[k]; });
    state.answers = data.answers;
    if (views.quest.classList.contains('on') && !dirty) renderQuest();
    else if (views.materials.classList.contains('on')) renderMaterials();
    else if (views.output.classList.contains('on')) renderOutput();
  });

  function hasAnyInput() {
    return Object.keys(state.answers).some((k) => {
      const a = state.answers[k];
      return a && (a.scene || a.action || a.change || a.later);
    });
  }

  function answeredEntries() {
    // 実文がある回答だけ(下書き印のみは含めない)。質問順。
    const list = [];
    for (let i = 0; i < TOTAL; i++) {
      const a = state.answers[i];
      if (a && (a.scene || a.action || a.change)) list.push({ i, q: QUESTIONS[i], a });
    }
    return list;
  }

  /* ---------- 画面切替 ---------- */

  function show(name) {
    Object.keys(views).forEach((k) => views[k].classList.remove('on'));
    // 再表示時にもアニメーションが走るよう reflow を挟む
    void views[name].offsetWidth;
    views[name].classList.add('on');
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

  /* ---------- ① 入口 ---------- */

  function renderIntro() {
    const started = hasAnyInput() || state.role;
    document.getElementById('intro-continue').hidden = !started;
    document.getElementById('intro-start').hidden = !!started;
    document.getElementById('intro-restart').hidden = !started;
    show('intro');
  }

  document.getElementById('intro-start').addEventListener('click', () => {
    state.role ? startQuest() : show('role');
  });
  document.getElementById('intro-continue').addEventListener('click', () => {
    state.role ? startQuest() : show('role');
  });
  document.getElementById('intro-restart').addEventListener('click', () => {
    if (!confirm('答えをすべて消して、最初からやり直します。よろしいですか。')) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    state = { role: null, idx: 0, answers: {} };
    pending.clear();
    failed = false;
    notice();
    show('role');
  });

  /* ---------- ② 職種選択 ---------- */

  function renderRoles() {
    const list = document.getElementById('role-list');
    list.innerHTML = ROLES.map((r) =>
      '<button type="button" class="role-item" data-role="' + r.id + '">' +
        '<span>' + esc(r.name) + '</span><span class="arrow" aria-hidden="true">→</span>' +
      '</button>'
    ).join('');
    list.querySelectorAll('.role-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.role = btn.dataset.role;
        save();
        startQuest();
      });
    });
  }

  document.getElementById('role-back').addEventListener('click', () => renderIntro());

  /* ---------- ③ 質問 ---------- */

  function startQuest() {
    // 途中再開:未回答・未着手の最初の質問へ(全問見終わっていたら材料一覧へ)
    if (!(state.idx >= 0 && state.idx < TOTAL)) state.idx = 0;
    renderQuest();
    show('quest');
  }

  function currentFields() {
    return {
      scene: document.getElementById('f-scene').value.trim(),
      action: document.getElementById('f-action').value.trim(),
      change: document.getElementById('f-change').value.trim(),
    };
  }

  function storeCurrent(extra) {
    if (!dirty && !extra) { save(); return; }
    dirty = false;
    const f = currentFields();
    const prev = state.answers[state.idx] || {};
    const later = extra && 'later' in extra ? extra.later : prev.later;
    setAnswer(state.idx, f.scene || f.action || f.change || later
      ? { scene: f.scene, action: f.action, change: f.change, later: !!later }
      : null);
  }

  function renderQuest() {
    const q = QUESTIONS[state.idx];
    const cat = CATEGORIES.find((c) => c.id === q.cat);

    // 現在地:6カテゴリのドット。残数は数えない
    const answeredCats = new Set(
      Object.keys(state.answers)
        .filter((k) => { const a = state.answers[k]; return a && (a.scene || a.action || a.change); })
        .map((k) => QUESTIONS[k].cat)
    );
    document.getElementById('waypoints').innerHTML = CATEGORIES.map((c) =>
      '<span class="wp' + (c.id === q.cat ? ' here' : answeredCats.has(c.id) ? ' visited' : '') + '"></span>'
    ).join('');

    document.getElementById('quest-cat').innerHTML =
      esc(cat.en) + '<span class="jp">' + esc(cat.name) + '</span>';
    document.getElementById('quest-q').textContent = q.question;

    // ヒント:選択職種の1行。「その他」は4職種の例をそのまま並べる
    const hintEl = document.getElementById('quest-hint');
    if (state.role && q.hint[state.role]) {
      hintEl.innerHTML = esc(q.hint[state.role]);
    } else {
      hintEl.innerHTML = ['nurse', 'reha', 'clerk', 'care'].map((r) => esc(q.hint[r])).join('<br>');
    }

    const a = state.answers[state.idx] || {};
    dirty = false;
    document.getElementById('f-scene').value = a.scene || '';
    document.getElementById('f-action').value = a.action || '';
    document.getElementById('f-change').value = a.change || '';

    document.getElementById('quest-prev').disabled = state.idx === 0;
    document.getElementById('quest-next').textContent = state.idx === TOTAL - 1 ? '材料を見る' : '次へ';
    document.getElementById('quest-later').classList.toggle('marked', !!a.later);
    document.getElementById('quest-later').textContent = a.later ? 'あとで書く にしてあります' : 'あとで書く';
    document.getElementById('quest-to-materials').hidden = !hasAnyInput();
  }

  document.getElementById('quest-prev').addEventListener('click', () => {
    storeCurrent();
    if (state.idx > 0) { state.idx--; save(); renderQuest(); show('quest'); }
  });
  document.getElementById('quest-next').addEventListener('click', () => {
    storeCurrent();
    if (state.idx < TOTAL - 1) {
      state.idx++;
      save();
      renderQuest();
      show('quest');
    } else {
      renderMaterials();
      show('materials');
    }
  });
  document.getElementById('quest-later').addEventListener('click', () => {
    const prev = state.answers[state.idx] || {};
    storeCurrent({ later: !prev.later });
    if (state.idx < TOTAL - 1) { state.idx++; save(); renderQuest(); show('quest'); }
    else { renderMaterials(); show('materials'); }
  });
  document.getElementById('quest-to-materials').addEventListener('click', () => {
    storeCurrent();
    renderMaterials();
    show('materials');
  });
  document.getElementById('quest-back').addEventListener('click', () => {
    storeCurrent();
    renderIntro();
  });

  // 入力のたびに静かに保存(端末内のみ)。閉じる直前は待たずに保存する
  // 押している間は待つ。知らせが出て画面がずれると、ボタンを押し損ねるため
  let pressing = false;
  document.addEventListener('pointerdown', () => { pressing = true; }, true);
  ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { setTimeout(() => { pressing = false; }, 0); }, true));
  ['f-scene', 'f-action', 'f-change'].forEach((id) => {
    let t = null;
    const later = (ms) => { clearTimeout(t); t = setTimeout(() => { if (pressing) later(100); else storeCurrent(); }, ms); };
    document.getElementById(id).addEventListener('input', () => {
      dirty = true;
      later(400);
    });
  });
  const flushIfQuest = () => { if (views.quest.classList.contains('on') && dirty) storeCurrent(); };
  window.addEventListener('pagehide', flushIfQuest);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushIfQuest();
  });

  document.getElementById('quest-role')?.addEventListener('click', () => {
    storeCurrent();
    show('role');
  });

  /* ---------- ④ 材料一覧 ---------- */

  const FIELD_LABEL = { scene: '場面', action: 'やったこと', change: 'そのあとの変化' };

  function renderMaterials() {
    const listEl = document.getElementById('mat-list');
    const entries = [];
    for (let i = 0; i < TOTAL; i++) {
      const a = state.answers[i];
      if (a && (a.scene || a.action || a.change || a.later)) entries.push({ i, q: QUESTIONS[i], a });
    }

    if (!entries.length) {
      listEl.innerHTML = '<div class="mat-empty">まだ材料はありません。質問に一つ答えると、ここに残ります。</div>';
    } else {
      listEl.innerHTML = CATEGORIES.map((c) => {
        const items = entries.filter((e) => e.q.cat === c.id);
        if (!items.length) return '';
        return items.map((e, k) => {
          const body = ['scene', 'action', 'change']
            .filter((f) => e.a[f])
            .map((f) => '<span class="k">' + FIELD_LABEL[f] + '</span>' + esc(e.a[f]))
            .join('<br>');
          const draft = e.a.later && !(e.a.scene || e.a.action || e.a.change);
          return (
            '<div class="mat-row">' +
              (k === 0 ? '<div class="cat">' + esc(c.name) + '(' + items.length + '件)</div>' : '') +
              '<div class="q">' + esc(e.q.question) + (draft ? '<span class="draft">下書き</span>' : '') + '</div>' +
              (body ? '<div class="a">' + body + '</div>' : '<div class="a"><span class="k">まだ書いていません</span></div>') +
              '<div class="ops">' +
                '<button type="button" data-edit="' + e.i + '">書き直す</button>' +
                '<button type="button" data-del="' + e.i + '">消す</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }).join('');
    }

    document.getElementById('mat-output').disabled = !answeredEntries().length;

    listEl.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.idx = Number(btn.dataset.edit);
        save();
        renderQuest();
        show('quest');
      });
    });
    listEl.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('この材料を消します。よろしいですか。')) return;
        if (!setAnswer(btn.dataset.del, null)) toast('保存できていません。再読み込みすると元に戻ります');
        renderMaterials();
      });
    });
  }

  document.getElementById('mat-back-quest').addEventListener('click', () => {
    startQuest();
  });
  document.getElementById('mat-output').addEventListener('click', () => {
    renderOutput();
    show('output');
  });
  document.getElementById('mat-back-top').addEventListener('click', () => renderIntro());

  /* ---------- ⑤ 出力 ---------- */

  /* 文章の組み立ては format.js(テストは tests/) */
  const formatResume = () => TANAOROSHI_FORMAT.formatResume(state.answers, QUESTIONS, CATEGORIES);
  const formatInterview = () => TANAOROSHI_FORMAT.formatInterview(state.answers, QUESTIONS, CATEGORIES, INTERVIEW);

  function renderOutput() {
    document.getElementById('out-tab-resume').classList.toggle('on', outputTab === 'resume');
    document.getElementById('out-tab-interview').classList.toggle('on', outputTab === 'interview');
    document.getElementById('out-text').textContent =
      outputTab === 'resume' ? formatResume() : formatInterview();
    const head = document.getElementById('print-head'); // 古い index.html にはない
    if (head) head.textContent = '経験の棚卸し ' + (outputTab === 'resume' ? '職務経歴書のたね' : '面接の想定問答');
  }

  document.getElementById('out-tab-resume').addEventListener('click', () => { outputTab = 'resume'; renderOutput(); });
  document.getElementById('out-tab-interview').addEventListener('click', () => { outputTab = 'interview'; renderOutput(); });

  document.getElementById('out-copy').addEventListener('click', () => {
    const text = document.getElementById('out-text').textContent;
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
    try { if (!document.execCommand('copy')) throw new Error('copy'); done(); } catch (e) { toast('コピーできませんでした'); }
    document.body.removeChild(ta);
  }

  document.getElementById('out-print')?.addEventListener('click', () => window.print());

  const fullText = () => '経験の棚卸し\n\n◆ 職務経歴書のたね\n\n' + formatResume() +
    '\n\n\n◆ 面接の想定問答\n\n' + formatInterview() + '\n';

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  document.getElementById('out-save').addEventListener('click', () => {
    download('経験の棚卸し.txt', fullText());
    toast('テキストで保存しました');
  });

  document.getElementById('out-back').addEventListener('click', () => {
    renderMaterials();
    show('materials');
  });

  /* ---------- テーマ切替 ---------- */

  document.getElementById('themeBtn').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bridge-theme', next); } catch (e) {}
  });

  /* ---------- 起動 ---------- */

  function boot() {
    load();
    renderRoles();
    renderIntro();
  }
  // 古い index.html が残っていると format.js を読んでいないので、ここで読み込んでから始める
  if (window.TANAOROSHI_FORMAT) boot();
  else {
    const script = document.createElement('script');
    script.src = 'app/format.js';
    script.onload = boot;
    document.head.appendChild(script);
  }
})();
