/* 職場モヤモヤ診断 — 画面遷移・状態管理・診断ロジック */

'use strict';

(function () {
  const STORAGE_KEY = 'moyamoyaShindan_v1';
  const RESULT_KEY = 'moyamoyaShindan_result';
  const TOTAL = MOYA_QUESTIONS.length;

  const appEl = document.getElementById('app');
  const trackEl = document.getElementById('progressTrack');
  const fillEl = document.getElementById('progressFill');
  const toastEl = document.getElementById('toast');

  // state.screen: 'top' | 'story' | 'quiz' | 'result'
  // state.answers: 回答済み設問のタイプID配列(answers.length が現在の設問index)
  let state = { screen: 'top', answers: [] };

  /* ---------- 途中保存 ---------- */

  function saveState() {
    try {
      if (state.screen === 'quiz' && state.answers.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ answers: state.answers }));
      } else if (state.screen === 'result' || state.screen === 'quiz') {
        // 診断完了時と設問リセット時のみクリア(トップ表示では保存データを残す)
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) { /* プライベートモード等では保存しない */ }
  }

  function loadSaved() {
    try {
      return MOYA_ENGINE.parseAnswers(localStorage.getItem(STORAGE_KEY), MOYA_TYPES, 1, TOTAL - 1);
    } catch (e) {
      return null;
    }
  }

  // 結果は同じタブの再読み込みで消えないように置く(タブを閉じると消える)
  function saveResult() {
    try {
      if (state.screen === 'result') sessionStorage.setItem(RESULT_KEY, JSON.stringify({ answers: state.answers }));
      else sessionStorage.removeItem(RESULT_KEY);
    } catch (e) {}
  }
  function loadResult() {
    try {
      return MOYA_ENGINE.parseAnswers(sessionStorage.getItem(RESULT_KEY), MOYA_TYPES, TOTAL, TOTAL);
    } catch (e) {
      return null;
    }
  }

  /* ---------- 診断ロジック(engine.js。テストは tests/) ---------- */

  const OFFERS = MOYA_ENGINE.countOffers(MOYA_QUESTIONS, MOYA_TYPE_ORDER);
  const computeResult = (answers) => MOYA_ENGINE.computeResult(answers, MOYA_TYPE_ORDER, OFFERS);

  /* ---------- ユーティリティ ---------- */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function nl2br(s) {
    return esc(s).replace(/\n/g, '<br>');
  }

  function list(items) {
    return items.map((i) => `<li>${esc(i)}</li>`).join('');
  }

  // 「、」ごとにまとめて、語の途中で折れないようにする
  const phrases = (s) => String(s).match(/[^、]+、?/g).map((x) => `<span class="ph">${esc(x)}</span>`).join('');
  const keep = (s) => esc(s).replace(/モヤモヤ|タイプです。/g, (x) => `<span class="nb">${x}</span>`);
  const typeTitle = (s) => esc(s).replace(/「.+」/, (x) => `<span class="ph">${x}</span>`);

  function shareText(result) {
    const type = MOYA_TYPES[result.primaryId];
    const name = result.isComposite
      ? `${MOYA_COMPOSITE.typeName}(${type.name} × ${MOYA_TYPES[result.secondaryId].name})`
      : type.shareName;
    return `職場モヤモヤ診断をやってみたら、私は『${name}』でした。\n\n職場で感じる“なんとなくしんどい”の正体が少し見えた気がします。\n\n${MOYA_APP.url}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  /* ---------- 画面描画 ---------- */

  function setProgress() {
    if (state.screen === 'quiz') {
      trackEl.hidden = false;
      fillEl.style.width = `${(state.answers.length / TOTAL) * 100}%`;
    } else {
      trackEl.hidden = true;
    }
  }

  function render() {
    setProgress();
    saveState();
    saveResult();
    const screens = { top: renderTop, story: renderStory, quiz: renderQuiz, result: renderResult };
    appEl.innerHTML = screens[state.screen]();
    appEl.classList.remove('enter');
    void appEl.offsetWidth; // アニメーション再生のためのreflow
    appEl.classList.add('enter');
    window.scrollTo(0, 0);
    bind();
  }

  // 画面が替わったら見出しへ(押したボタンは消えるので、読み上げとキーボードの位置を移す)
  function focusHeading() {
    const h = appEl.querySelector('.scene-title, .story-title, .result-type, .top-title');
    if (!h) return;
    h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  }

  function supportHtml() {
    if (typeof MOYA_SUPPORT === 'undefined') return ''; // 古い data.js が残っている場合
    return `
    <div class="support">
      <p>${esc(MOYA_SUPPORT.lead)}</p>
      <ul>${MOYA_SUPPORT.links.map((l) =>
        `<li><a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a><span>${esc(l.note)}</span></li>`).join('')}</ul>
      <p class="support-date">リンク先の確認日 ${esc(MOYA_SUPPORT.checked)}</p>
    </div>`;
  }

  function renderTop() {
    const saved = loadSaved();
    return `
    <section class="screen screen-top">
      <div class="crest" aria-hidden="true">
        <svg viewBox="0 0 64 64" fill="none" stroke-width="2.5" stroke-linecap="round">
          <path class="cn" d="M14 47 L45 16"/>
          <path class="cs" d="M20 16 L51 47"/>
        </svg>
      </div>
      <p class="quest-eyebrow">WORKPLACE MOYAMOYA CHECK</p>
      <h1 class="top-title">${esc(MOYA_APP.title)}</h1>
      <p class="top-sub">${esc(MOYA_APP.subcopy)}</p>
      <div class="card top-lead"><p>${esc(MOYA_APP.lead)}</p></div>
      <div class="top-meta">
        <span>所要時間 約${MOYA_APP.minutes}分</span>
        <span>全${TOTAL}問</span>
        <span>登録不要</span>
      </div>
      <button class="btn btn-primary" data-action="start">診断スタート</button>
      ${saved ? `<button class="btn btn-ghost" data-action="resume">続きから再開する(${saved.length}問回答済み)</button>` : ''}
      <p class="top-note">${esc(MOYA_APP.disclaimer)}</p>
      ${supportHtml()}
      <p class="top-bridge"><a href="../products/index.html">BRIDGE のほかの道具を見る →</a><br><a href="../legal/site-privacy.html">プライバシーポリシー</a></p>
    </section>`;
  }

  function renderStory() {
    return `
    <section class="screen screen-story">
      <p class="quest-eyebrow">BEFORE YOU START</p>
      <h2 class="story-title">そのモヤモヤ、正体を見てみませんか</h2>
      <div class="card story-card">
        ${MOYA_APP.story.map((p) => `<p>${nl2br(p)}</p>`).join('')}
      </div>
      <button class="btn btn-primary" data-action="begin">診断を始める</button>
      <button class="btn btn-ghost" data-action="home">トップに戻る</button>
    </section>`;
  }

  function renderQuiz() {
    const index = state.answers.length;
    const q = MOYA_QUESTIONS[index];
    const letters = ['A', 'B', 'C', 'D'];
    return `
    <section class="screen screen-quiz">
      <div class="quiz-head">
        <span class="scene-chip">SCENE ${index + 1}</span>
        <span class="quiz-count">Q${index + 1} <small>/ ${TOTAL}</small></span>
      </div>
      <h2 class="scene-title">${esc(q.scene)}</h2>
      <div class="card situation-card"><p>${esc(q.situation)}</p></div>
      <p class="question-text">${esc(q.question)}</p>
      <div class="choices">
        ${q.choices.map((c, i) => `
          <button class="choice" data-action="choose" data-type="${c.type}">
            <span class="choice-letter">${letters[i]}</span>
            <span class="choice-label">${esc(c.label)}</span>
          </button>`).join('')}
      </div>
      <button class="btn btn-ghost btn-back" data-action="back">← ${index === 0 ? '説明に戻る' : '前の問題に戻る'}</button>
    </section>`;
  }

  function resultHero(result) {
    const type = MOYA_TYPES[result.primaryId];
    if (!result.isComposite) {
      return `
      <div class="card result-hero">
        <div class="result-emblem" aria-hidden="true">${type.emblem}</div>
        <h2 class="result-type">${typeTitle(type.typeName)}</h2>
        <p class="result-catch">${phrases(type.catch)}</p>
        <p class="result-desc">${keep(type.description)}</p>
      </div>`;
    }
    const second = MOYA_TYPES[result.secondaryId];
    return `
    <div class="card result-hero">
      <div class="result-emblem" aria-hidden="true">${MOYA_COMPOSITE.emblem}</div>
      <h2 class="result-type">${esc(MOYA_COMPOSITE.typeName)}</h2>
      <p class="result-combo">${esc(type.name)} × ${esc(second.name)}</p>
      <p class="result-catch">${phrases(MOYA_COMPOSITE.catch)}</p>
      <p class="result-desc">${keep(MOYA_COMPOSITE.description)}</p>
    </div>`;
  }

  function renderResult() {
    const result = computeResult(state.answers);
    const type = MOYA_TYPES[result.primaryId];

    const bars = MOYA_TYPE_ORDER.map((id) => {
      const t = MOYA_TYPES[id];
      const isTop = id === result.primaryId || id === result.secondaryId;
      return `
      <div class="score-row${isTop ? ' is-top' : ''}">
        <span class="score-name">${esc(t.name)}</span>
        <span class="score-bar"><i style="width:${(result.scores[id] / OFFERS[id]) * 100}%"></i></span>
        <span class="score-num">${result.scores[id]}<small>/${OFFERS[id]}</small></span>
      </div>`;
    }).join('');

    const second = result.isComposite ? MOYA_TYPES[result.secondaryId] : null;
    const also = result.alsoId ? MOYA_TYPES[result.alsoId] : null;
    // 読む所は1枚にまとめて畳む。見出しだけで、何が入っているかが分かるようにする
    const fold = (title, body, open) => `
        <details${open ? ' open' : ''}>
          <summary><h3>${title}</h3></summary>
          <div class="fold-body">${body}</div>
        </details>`;
    const text = (t) => `<p class="sec-text">${keep(t)}</p>`;

    return `
    <section class="screen screen-result">
      <p class="quest-eyebrow">YOUR RESULT — あなたのモヤモヤタイプ</p>
      ${resultHero(result)}
      ${also ? `<p class="result-primary-label">「${esc(also.name)}」も、ほぼ同じ強さで出ています。</p>` : ''}

      <div class="card result-sec">
        <h3>明日からできる小さな行動</h3>
        ${second ? `<p class="sec-from">特に強く出ている「${esc(type.name)}」から</p>` : ''}
        <ol class="action-list">${list(type.actions)}</ol>
      </div>

      ${supportHtml()}

      <div class="card result-more">
        ${second ? fold(`もうひとつの傾向:${esc(second.name)}`, text(second.catch) + text(second.description), true) + `
        <p class="fold-from">ここからは、特に強く出ている「${esc(type.name)}」の内容です。</p>` : ''}
        ${fold('あなたが大事にしていること', `<ul>${list(type.values)}</ul>`)}
        ${fold('モヤモヤしやすい場面', `<ul>${list(type.scenes)}</ul>`)}
        ${fold('本当は求めている環境', text(type.environment))}
        ${fold('転職・異動を考える前に整理したいこと', text(type.beforeMove))}
        ${fold('相性の良い働き方', text(type.workstyle))}
        ${fold('伸ばすと楽になるスキル', text(type.skills))}
        ${fold('回答の傾向', `<p class="sec-text">選んだ回数/選べた回数です。答えの選択肢に出てくる回数が型によって違うため、割合で比べています。</p>
          <div class="score-chart">${bars}</div>`)}
      </div>

      <div class="print-row">
        <button class="btn btn-secondary" data-action="print">結果を印刷・PDFで保存</button>
        <p>結果は、このタブを閉じると消えます。</p>
      </div>

      <div class="card result-sec share-sec">
        <h3>結果をシェアする</h3>
        <pre class="share-text" id="shareText">${esc(shareText(result))}</pre>
        <div class="share-btns">
          <button class="btn btn-primary btn-sm" data-action="copy">シェア文をコピー</button>
          ${navigator.share ? '<button class="btn btn-secondary btn-sm" data-action="webshare">シェアする</button>' : ''}
          <a class="btn btn-secondary btn-sm" data-action="tweet" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(result))}" target="_blank" rel="noopener">Xでポスト</a>
        </div>
      </div>

      <button class="btn btn-primary" data-action="retry">もう一度診断する</button>
      <p class="result-note">※ ${esc(MOYA_APP.disclaimer)}</p>
    </section>`;
  }

  /* ---------- イベント ---------- */

  function bind() {
    appEl.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.dataset.action;
        if (action === 'tweet') return; // aタグはそのまま遷移
        e.preventDefault();
        if (action === 'choose' && e.detail > 1) return; // 二度押しで次の問いまで答えてしまわない
        handle(action, el);
        if (['start', 'begin', 'home', 'choose', 'back', 'retry', 'resume'].includes(action)) focusHeading();
      });
    });
  }

  function handle(action, el) {
    switch (action) {
      case 'start':
        state = { screen: 'story', answers: [] };
        render();
        break;
      case 'resume': {
        const saved = loadSaved();
        state = saved ? { screen: 'quiz', answers: saved } : { screen: 'story', answers: [] };
        render();
        break;
      }
      case 'begin':
        if (loadSaved() && !window.confirm('途中まで答えた内容を消して、最初から始めます。よろしいですか。')) break;
        state = { screen: 'quiz', answers: [] };
        render();
        break;
      case 'home':
        state = { screen: 'top', answers: [] };
        render();
        break;
      case 'choose':
        state.answers.push(el.dataset.type);
        state.screen = state.answers.length >= TOTAL ? 'result' : 'quiz';
        render();
        break;
      case 'back':
        if (state.answers.length === 0) {
          state.screen = 'story';
        } else {
          state.answers.pop();
        }
        render();
        break;
      case 'print':
        window.print();
        break;
      case 'copy': {
        const text = document.getElementById('shareText').textContent;
        copyText(text)
          .then(() => showToast('シェア文をコピーしました'))
          .catch(() => showToast('コピーできませんでした'));
        break;
      }
      case 'webshare': {
        const text = document.getElementById('shareText').textContent;
        navigator.share({ text }).catch(() => { /* ユーザーキャンセルは無視 */ });
        break;
      }
      case 'retry':
        if (!window.confirm('この結果を消して、もう一度答えます。よろしいですか。')) break;
        state = { screen: 'quiz', answers: [] };
        render();
        break;
    }
  }

  // 印刷のときは、畳んだ所も開いて紙に出す(終わったら元に戻す)
  window.addEventListener('beforeprint', () => appEl.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; d.dataset.closed = ''; }));
  window.addEventListener('afterprint', () => appEl.querySelectorAll('details[data-closed]').forEach((d) => { d.open = false; delete d.dataset.closed; }));

  function boot() {
    const done = loadResult();
    if (done) state = { screen: 'result', answers: done };
    render();
  }
  // 古い index.html が残っていると engine.js を読んでいないので、ここで読み込んでから始める
  if (window.MOYA_ENGINE) boot();
  else {
    const script = document.createElement('script');
    script.src = 'app/engine.js';
    script.onload = boot;
    document.head.appendChild(script);
  }
})();
