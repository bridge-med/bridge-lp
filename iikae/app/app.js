/* 現場のことば 言いかえ帳 — 一覧・絞り込み・ブックマーク・出力
 * ブックマークは localStorage にのみ保存する。外部送信はしない。AIも使わない。
 */

'use strict';

(function () {
  const STORAGE_KEY = 'kotoba_v1';

  const views = {
    intro: document.getElementById('view-intro'),
    list: document.getElementById('view-list'),
    saved: document.getElementById('view-saved'),
  };
  const toastEl = document.getElementById('toast');

  // ブックマークは現場語(genba)をキーに持つ(全件で一意)
  let saved = [];
  let filterCat = 'all';
  let filterRole = 'all';
  let openKey = null;

  /* 別のタブの星を消さないように、書く前に保存済みを読み、ここで付け外しした分だけを重ねる。
     保存できなかった分は pending に残し、知らせて、次の操作でもう一度書く */
  const BROKEN_KEY = STORAGE_KEY + '_broken';
  const pending = new Map(); // genba → true(付けた) / false(外した)

  // 保存済みの一覧。なければ null。読めない中身は控えを取る(控えられなければ投げる)
  function readStored() {
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
    if (!raw) return null;
    let data = null;
    try { data = JSON.parse(raw); } catch (e) {}
    if (data && Array.isArray(data.saved)) return data.saved.filter((k) => typeof k === 'string');
    if (localStorage.getItem(BROKEN_KEY) !== raw) {
      localStorage.setItem(localStorage.getItem(BROKEN_KEY) === null ? BROKEN_KEY : BROKEN_KEY + '.2', raw);
    }
    return null;
  }
  // この版にない言葉の星は消さずに持ち、表示からだけ外す
  function merge(list) {
    const set = new Set(list);
    pending.forEach((on, k) => { if (on) set.add(k); else set.delete(k); });
    return Array.from(set);
  }

  function setStar(key, on) {
    pending.set(key, on);
    let ok = false;
    try {
      saved = merge(readStored() || saved);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ saved }));
      pending.clear();
      ok = true;
    } catch (e) { saved = merge(saved); }
    notice(!ok);
    return ok;
  }

  function load() {
    try { saved = readStored() || []; } catch (e) { saved = []; }
  }

  let noticeEl = null;
  function notice(failed) {
    if (!noticeEl) {
      if (!failed) return;
      noticeEl = document.createElement('p');
      noticeEl.className = 'save-note';
      noticeEl.setAttribute('role', 'alert');
      noticeEl.textContent = '星をこの端末に保存できていません。閉じると消えます。残すときは「あつめた言葉」からコピーかテキスト保存をしてください。';
      document.querySelector('main').prepend(noticeEl);
    }
    noticeEl.hidden = !failed;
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
  function show(name) {
    Object.keys(views).forEach((k) => views[k].classList.remove('on'));
    void views[name].offsetWidth;
    views[name].classList.add('on');
    window.scrollTo(0, 0);
  }

  /* ---------- ① 入口 ---------- */

  document.getElementById('intro-start').addEventListener('click', () => {
    renderList();
    show('list');
  });

  /* ---------- ② 一覧 ---------- */

  const catOf = (id) => CATEGORIES.find((c) => c.id === id);
  const roleOf = (id) => ROLES.find((r) => r.id === id);

  function matches(e) {
    if (filterCat !== 'all' && e.cat !== filterCat) return false;
    if (filterRole !== 'all' && e.roles && !e.roles.includes(filterRole)) return false;
    return true;
  }

  function renderChips() {
    const catEl = document.getElementById('chips-cat');
    catEl.innerHTML =
      '<button type="button" class="chip' + (filterCat === 'all' ? ' on' : '') + '" data-cat="all" aria-pressed="' + (filterCat === 'all') + '">すべての場面</button>' +
      CATEGORIES.map((c) =>
        '<button type="button" class="chip' + (filterCat === c.id ? ' on' : '') + '" data-cat="' + c.id + '" aria-pressed="' + (filterCat === c.id) + '">' + esc(c.name) + '</button>'
      ).join('');
    const roleEl = document.getElementById('chips-role');
    roleEl.innerHTML =
      '<button type="button" class="chip' + (filterRole === 'all' ? ' on' : '') + '" data-role="all" aria-pressed="' + (filterRole === 'all') + '">すべての職種</button>' +
      ROLES.map((r) =>
        '<button type="button" class="chip' + (filterRole === r.id ? ' on' : '') + '" data-role="' + r.id + '" aria-pressed="' + (filterRole === r.id) + '">' + esc(r.name) + '</button>'
      ).join('');
    catEl.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      filterCat = b.dataset.cat; openKey = null; renderList();
      const nb = document.querySelector('#chips-cat .chip[data-cat="' + b.dataset.cat + '"]');
      if (nb) nb.focus();
    }));
    roleEl.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      filterRole = b.dataset.role; openKey = null; renderList();
      const nb = document.querySelector('#chips-role .chip[data-role="' + b.dataset.role + '"]');
      if (nb) nb.focus();
    }));
  }

  // innerHTML再生成でフォーカスが<body>に落ちるのを防ぐ(キーボード・SR操作)
  function focusRowEl(key, cls) {
    const row = Array.from(document.querySelectorAll('.word-row')).find((r) => r.dataset.key === key);
    const el = row && row.querySelector(cls);
    if (el) el.focus();
  }

  function starSvg(onFlag) {
    return '<svg viewBox="0 0 24 24" fill="' + (onFlag ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
  }

  function renderList() {
    renderChips();
    const listEl = document.getElementById('word-list');
    const items = ENTRIES.filter(matches);
    document.getElementById('list-count').textContent = items.length + '件';

    listEl.innerHTML = items.map((e) => {
      const isSaved = saved.includes(e.genba);
      const isOpen = openKey === e.genba;
      const cat = catOf(e.cat);
      return (
        '<div class="word-row' + (isOpen ? ' open' : '') + '" data-key="' + esc(e.genba) + '">' +
          '<div class="word-main">' +
            '<button type="button" class="word-toggle" aria-expanded="' + isOpen + '">' +
              '<span class="genba">' + esc(e.genba) + '</span>' +
              '<span class="arrow" aria-hidden="true">→</span>' +
              '<span class="kotoba">' + esc(e.kotoba) + '</span>' +
            '</button>' +
            '<button type="button" class="word-star' + (isSaved ? ' on' : '') + '" aria-pressed="' + isSaved + '" aria-label="' + (isSaved ? '星を外す' : 'この言葉に星をつけてあつめる') + '">' + starSvg(isSaved) + '</button>' +
          '</div>' +
          (isOpen
            ? '<div class="word-detail">' +
                '<div class="d"><span class="k">文例</span>' + esc(e.rei) + '</div>' +
                '<div class="d"><span class="k">成り立つ条件</span>' + esc(e.joken) + '</div>' +
                '<div class="d meta"><span class="k">場面</span>' + esc(cat.name) +
                  (e.roles ? '<span class="k k2">職種</span>' + e.roles.map((r) => esc(roleOf(r).name)).join('・') : '') +
                '</div>' +
                '<button type="button" class="btn ghost word-copy">文例をコピー</button>' +
              '</div>'
            : '') +
        '</div>'
      );
    }).join('') || '<div class="word-empty">この絞り込みでは、まだ言葉がありません。</div>';

    listEl.querySelectorAll('.word-toggle').forEach((b) => b.addEventListener('click', () => {
      const key = b.closest('.word-row').dataset.key;
      openKey = openKey === key ? null : key;
      renderList();
      focusRowEl(key, '.word-toggle');
    }));
    listEl.querySelectorAll('.word-star').forEach((b) => b.addEventListener('click', () => {
      const key = b.closest('.word-row').dataset.key;
      const on = !saved.includes(key);
      if (!setStar(key, on)) toast('保存できませんでした');
      else if (on) toast('あつめた言葉に入れました');
      renderList();
      focusRowEl(key, '.word-star');
    }));

    listEl.querySelectorAll('.word-copy').forEach((b) => b.addEventListener('click', () => {
      const e = ENTRIES.find((x) => x.genba === b.closest('.word-row').dataset.key);
      copyText(e.rei + '。');
    }));

    const n = savedEntries().length;
    const savedBtn = document.getElementById('to-saved');
    savedBtn.textContent = n ? 'あつめた言葉を見る(' + n + ') →' : 'あつめた言葉を見る →';
    savedBtn.hidden = false; // 古い index.html は hidden のまま
  }

  document.getElementById('to-saved').addEventListener('click', () => { renderSaved(); show('saved'); });
  document.getElementById('list-back').addEventListener('click', () => show('intro'));

  /* ---------- ③ あつめた言葉 ---------- */

  function savedEntries() {
    return ENTRIES.filter((e) => saved.includes(e.genba));
  }

  function renderSaved() {
    const listEl = document.getElementById('saved-list');
    const items = savedEntries();
    if (!items.length) {
      listEl.innerHTML = '<div class="word-empty">まだ、あつめた言葉はありません。<br>一覧で気になる言いかえを見つけたら、星をつけてください。ここにまとまっていきます。</div>';
    } else {
      listEl.innerHTML = CATEGORIES.map((c) => {
        const group = items.filter((e) => e.cat === c.id);
        if (!group.length) return '';
        return group.map((e, i) => (
          '<div class="mat-row">' +
            (i === 0 ? '<div class="cat">' + esc(c.name) + '</div>' : '') +
            '<div class="pair"><span class="genba">' + esc(e.genba) + '</span><span class="arrow" aria-hidden="true">→</span><span class="kotoba">' + esc(e.kotoba) + '</span></div>' +
            '<div class="a"><span class="k">文例</span>' + esc(e.rei) + '</div>' +
            '<div class="ops"><button type="button" data-del="' + esc(e.genba) + '">外す</button></div>' +
          '</div>'
        )).join('');
      }).join('');
    }
    document.getElementById('saved-copy').disabled = !items.length;
    document.getElementById('saved-save').disabled = !items.length;
    const printBtn = document.getElementById('saved-print'); // 古い index.html にはない
    if (printBtn) printBtn.disabled = !items.length;

    listEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (!setStar(b.dataset.del, false)) toast('保存できませんでした');
      renderSaved();
      const next = document.querySelector('#saved-list [data-del]') || document.getElementById('saved-back');
      if (next) next.focus();
    }));
  }

  function formatSaved() {
    const items = savedEntries();
    const parts = [
      DOC_TITLE + ' — あつめた言葉',
      '（そのまま貼らず、自分がやった場面をひとつ添えてから使ってください）',
      '',
    ];
    items.forEach((e, i) => {
      parts.push((i + 1) + '. ' + e.kotoba);
      parts.push('   文例: ' + e.rei + '。');
      parts.push('   （もとの現場のことば: ' + e.genba + '）');
      parts.push('   ※成り立つ条件: ' + e.joken);
      parts.push('');
    });
    return parts.join('\n').trim();
  }

  function copyText(text) {
    const done = () => toast('コピーしました');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  document.getElementById('saved-copy').addEventListener('click', () => copyText(formatSaved()));
  document.getElementById('saved-print')?.addEventListener('click', () => window.print());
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

  document.getElementById('saved-save').addEventListener('click', () => {
    const blob = new Blob([formatSaved() + '\n'], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = DOC_TITLE + '.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('テキストで保存しました');
  });

  document.getElementById('saved-back').addEventListener('click', () => { renderList(); show('list'); });

  /* ---------- テーマ切替 ---------- */

  document.getElementById('themeBtn').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bridge-theme', next); } catch (e) {}
  });

  /* ---------- 起動 ---------- */

  // 別のタブで付けた星を取り込む
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    try { saved = merge(readStored() || []); } catch (err) { return; }
    if (views.list.classList.contains('on')) renderList();
    else if (views.saved.classList.contains('on')) renderSaved();
  });

  load();
  show('intro');
})();
