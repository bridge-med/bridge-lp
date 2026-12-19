/* ================================================================
   「ひらく町」v3 — ページの動き(three.js は読まない)
   最初の訪問だけ、病院の足もとに柔らかい輪と「ふれてみる」の札(最初にふれたら消え、次の訪問では出さない)
   押した瞬間、その建物の足もとに輪が広がる。指が外れても、近い建物を選ぶ
   最初は止めた画像(見る人の時刻の昼・夕・夜。その端末が描く品質の段で撮ったもの)。読み込みが終わって手が空いたら、live.js を読んで立体と入れ替える
   ふれる → 建物がわずかに沈む → 島が回ってその建物が正面を向き、カメラが寄る → 前の壁が倒れ、屋根が抜け、中が見える
   道具の行(または中の物)にふれる → その物に寄り(見つける)、行が「道具の入口」にひらく(写し・誰向け・利用条件・行き先の種類・ボタン)
   入口のボタン → すぐに移り始め、その間に写しが画面いっぱいへ広がる。戻ると、その建物・その道具の状態から(URL のハッシュ #town/建物/道具)
   パネルの上の「‹ 前 | 建物の名前 | 次 ›」で、町ぜんたいに戻らずに隣の建物へ(名前にふれると一覧。スマホは上の帯と町の横のはじき、PC は ←/→ も)
   広場をひらくと、町を見渡す高さへ上がり、建物の上に小さな名前の札が並ぶ(ふれると、その建物へ渡る)
   動きを減らす設定・WebGL なし: 止めた画像のまま。ひらくのは瞬時で、パネルにその建物の断面の止めた画像を出す
   ?perf=1: 開閉のフレーム時間・入力から最初の描画までの時間・開閉を繰り返したときの記憶域を測る道具(window.__perf)
   v5 案A: 最初の画面を止めたまま(sticky)、スクロールで町の病院に寄る。屋根が抜け、前の壁が倒れ、中の人と道具が見え、3階 → 2階 → 1階へ降りる
   (進みは live.js の scrubTo。動かないときは、ひらいた病院の止めた画像へ重ねて替える)
   v7: 1F のあと、同じカメラのまま病院を出て、交差の広場の見晴らしで止まる(閉じ)。上に小見出しと本人の言葉、真ん中に島、下に明朝の一文・道の先3つ・文字リンク・第29条の一文。そのあとフッター
   本番(2026-10-28〜): ルートの index.html から読む。画像の行き先は「ページからの相対」(town/img/…・images/…)、import と new URL(…, import.meta.url) は「このファイルからの相対」
   ヘッダー・メニュー・フッターは drawChrome が shared/bridge.js のデータから描く。検査用の引数(?perf ?slow ?q ?capture ?clock など)は tools/README.md
   ================================================================ */
import { BY_ID, TOOLS, RING } from './data.js';
import { Spring, capStep } from './pace.js';   // 舞台の表示の進み(上限の速さで、スクロールの進みを追う。live.js と同じ)

const Q = new URLSearchParams(location.search);
{ const h = location.hash.slice(1); if (h === 'perf' || h === 'slow') Q.set(h, '1'); }   // 実機で確かめるため: #perf(重さの表示)・#slow(舞台を止めた画像で)。共有のページの中では ?… がページに届かないので、#… でも受ける
const R = document.documentElement;
if (Q.get('capture')) import('./live.js').then(m => m.capture(Q));
else boot();

function boot() {
  R.classList.add('js');
  const refined = R.classList.contains('refined'), direct = R.classList.contains('town-direct');
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const hero = $('#top'), canvas = $('#world'), still = $('#still'), poster = $('#poster');
  const tagB = $('#tagB'), tagS = $('#tagS'), hint = $('#hint'), say = $('#say'), nudge = $('#nudge'), rings = $('#rings'), oTags = $('#oTags');
  const panel = $('#panel'), pTitle = $('#pTitle'), pName = $('#pName'), pNameT = $('#pNameT'), pRole = $('#pRole'), pLine = $('#pLine'), pTools = $('#pTools'), pStill = $('#pStill');
  const pBody = $('.p-body', panel), pList = $('#pList'), pMain = $('#pMain'), pPlaza = $('#pPlaza'), pzList = $('#pzList'), pPrev = $('#pPrev'), pNext = $('#pNext'), pMore = $('#pMore');
  const hits = new Map($$('.hit').map(a => [a.dataset.id, a]));
  const reduceQ = matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = () => reduceQ.matches || Q.get('still') === '1';
  let vwN = 0; addEventListener('resize', () => { vwN = 0; });   // 画面の幅は、大きさが変わったときだけ読み直す(innerWidth は読むたびに組み直しを走らせるので、毎こまは読まない)
  const phone = () => (vwN || (vwN = innerWidth)) < 921;   // 本番の bridge.css と同じく、920px まではドロワー(スマホの形)
  const save = !!(navigator.connection && navigator.connection.saveData);
  const TODS = ['day', 'dusk', 'night'];
  const ICO = {
    arrow: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    ext: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    chev: '<svg class="ico chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 9.5l5.5 5.5 5.5-5.5"/></svg>'
  };
  let ctl = null, openId = null, opener = null, touched = false, paused = false;
  let returnY = null, directoryVisit = false;
  let clOpen = false, clOn = false, clSheetH = '';   // 閉じ(広場の見晴らし)で建物をひらいたとき: カメラは見晴らしのまま、パネルは止めた画像のときと同じ中身(写しと建物の中の絵)。clOn は閉じの島の札が出ている間
  const live3d = () => !!ctl && !clOpen && !directoryVisit;   // 立体がその建物をひらいて見せているか(閉じでひらいたときは、立体は見晴らしのまま)
  let tagFor = null, tagTimer = 0, hoverId = null;
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 使えなくても壊れない */ } } };
  let nudgeOn = !store.get('bridge-hiraku-touched') && Q.get('nudge') !== '0';   // 最初の訪問だけ
  const PERF = Q.get('perf') === '1' ? perfTools() : null;

  /* ---------- 昼・夕・夜(ボタンで 昼 → 夕 → 夜 → 昼) ----------
     立体が動いているときは、ページの空(3枚の層)の濃さを立体の時刻(0 昼・1 夕・2 夜)から決める。夜 → 昼も夕方を通り、立体と同じ速さで移る */
  const skyL = [$('.sky .s-day'), $('.sky .s-dusk'), $('.sky .s-night')], mist = $('.mist');
  const MIST = [[242, 238, 230], [246, 220, 192], [46, 44, 88]];   // 空の下の色(--sky-d3・--sky-e3・--sky-n3)
  function skyMix(x) {
    x = Math.max(0, Math.min(2, x));
    // 下の層は不透明のまま、上の層を重ねて移る(半透明どうしを重ねると、紙の色が透けて白っぽくなるため)
    const op = [1, Math.min(1, x), Math.max(0, x - 1)];
    skyL.forEach((el, i) => { if (el) el.style.opacity = op[i].toFixed(3); });
    if (mist) { const i = x < 1 ? 0 : 1, k = x - i, c = MIST[i].map((v, j) => Math.round(v + (MIST[i + 1][j] - v) * k)); mist.style.setProperty('--mist', c.join(' ')); }
  }
  const btnTod = $('#btnTod'), btnPause = $('#btnPause');
  const posterSrc = t => poster.dataset[t].replace('.webp', (poster.dataset.tier || '') + '.webp');   // 品質の段(-mid か、なし)は、読み込みの前に小さなスクリプトが決めた
  const posterSet = t => posterSrc(t).replace('.webp', '-1000.webp') + ' 1000w, ' + posterSrc(t) + ' 1600w';   // 幅の違う2枚(スマホは 1000)
  const todLabel = () => ({ day: '夕方にする', dusk: '夜にする', night: '昼にする' })[R.dataset.tod];
  btnTod.setAttribute('aria-label', todLabel());
  btnTod.addEventListener('click', () => {
    const next = TODS[(TODS.indexOf(R.dataset.tod) + 1) % 3];
    if (!ctl) { const im = new Image(); im.sizes = poster.sizes; im.srcset = posterSet(next); im.src = posterSrc(next); (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { poster.srcset = im.srcset; poster.src = im.src; R.dataset.tod = next; }); }
    else { akPend = null; akCpK = 1; R.classList.remove('aktod'); R.dataset.tod = next; ctl.setTod(TODS.indexOf(next)); }
    btnTod.setAttribute('aria-label', todLabel());
    say.textContent = { day: '昼', dusk: '夕方', night: '夜' }[next] + 'になりました';
  });
  btnPause.addEventListener('click', () => {
    paused = btnPause.getAttribute('aria-pressed') !== 'true'; R.classList.toggle('paused', paused);   // 気づきの輪(CSS)も止める
    btnPause.setAttribute('aria-pressed', String(paused)); btnPause.setAttribute('aria-label', paused ? '町の動きを再生する' : '町の動きを止める');
    if (ctl) ctl.setPaused(paused);
    if (paused) stopInvite(); else if (!touched) startInvite();
  });

  /* ---------- 見えないボタンと名前の札の位置(止めた画像のときは、撮ったときの位置から) ---------- */
  const heroRect = () => hero.getBoundingClientRect();
  function placeHit(a, cx, cy, w, h) { w = Math.max(44, w); h = Math.max(44, h); a.style.transform = `translate(${(cx - w / 2).toFixed(1)}px,${(cy - h / 2).toFixed(1)}px)`; a.style.width = w.toFixed(0) + 'px'; a.style.height = h.toFixed(0) + 'px'; }
  let tagPos = {}, footPos = {}, hitPos = {}, nudgePos = null, ovPos = {};
  function stillLayout() {
    if (ctl) return;
    const hr = heroRect(), br = still.getBoundingClientRect(); if (!br.width) return;
    for (const [id, a] of hits) {
      const [x0, y0, x1, y1] = a.dataset.box.split(',').map(Number), [tx, ty] = a.dataset.tag.split(',').map(Number);
      const L = br.left - hr.left, T = br.top - hr.top, cx = L + (x0 + x1) / 200 * br.width, cy = T + (y0 + y1) / 200 * br.height;
      placeHit(a, cx, cy, (x1 - x0) / 100 * br.width, (y1 - y0) / 100 * br.height);
      tagPos[id] = [L + tx / 100 * br.width, T + ty / 100 * br.height];
      footPos[id] = [cx, T + (y1 - (y1 - y0) * .08) / 100 * br.height];
      if (a.dataset.nudge) { const [nx, ny] = a.dataset.nudge.split(',').map(Number); nudgePos = [L + nx / 100 * br.width, T + ny / 100 * br.height]; }
      hitPos[id] = [L + x0 / 100 * br.width, T + y0 / 100 * br.height, L + x1 / 100 * br.width, T + y1 / 100 * br.height];
    }
    if (tagFor) showTag(tagFor, true);
    placeNudge(); placeOv();
  }
  addEventListener('resize', () => { stillLayout(); if (ctl) ctl.resize(); });
  hero.addEventListener('click', e => {
    if (ctl || openId || busy() || e.target.closest('a,button,.panel')) return;
    const hr = heroRect(), x = e.clientX - hr.left, y = e.clientY - hr.top, tol = e.pointerType === 'mouse' ? 10 : 30;
    let best = null, bd = tol;
    for (const id in hitPos) { if (id === 'plaza' || id === 'park') continue; const [x0, y0, x1, y1] = hitPos[id], d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); if (d <= bd) { bd = d; best = id; } }
    if (best) hits.get(best).click();
  });
  stillLayout();
  poster.addEventListener('load', stillLayout);

  /* ---------- ふれられることの気づき(最初の訪問だけ)と、押したときの輪 ---------- */
  function placeNudge() {
    const p = nudgePos || footPos.hospital;
    if (!nudgeOn || !p) return;
    nudge.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
    nudge.hidden = false;
  }
  function endNudge() {
    if (!nudgeOn) return; nudgeOn = false; store.set('bridge-hiraku-touched', '1');
    nudge.classList.add('gone'); setTimeout(() => { nudge.hidden = true; }, 600);
  }
  function ringAt(id) {
    const p = footPos[id]; if (!p || reduce()) return;
    const r = document.createElement('i'); r.className = 'pring'; r.style.left = p[0].toFixed(1) + 'px'; r.style.top = p[1].toFixed(1) + 'px';
    r.addEventListener('animationend', () => r.remove()); rings.append(r);
    setTimeout(() => r.remove(), 650);   // 描画が重く、動きが進まない端末でも、ひらいたあとに残らないように
  }

  /* ---------- 名前の札(上の帯=ヘッダーに重ねない。左右も画面の中に) ---------- */
  const hd = $('.hd');
  function tagXY(p, half = 64) {
    const top = hd ? hd.getBoundingClientRect().bottom - heroRect().top : 56, w = hero.clientWidth;
    return [Math.min(Math.max(p[0], half + 8), w - half - 8), Math.max(p[1], top + 48)];
  }
  function showTag(id, on, sub) {
    clearTimeout(tagTimer);
    if (!on || !id) { tagB.classList.remove('on'); tagFor = null; return; }
    const b = BY_ID[id], p = tagPos[id]; if (!b || !p) return;
    tagFor = id;
    tagB.innerHTML = '';
    tagB.append(b.name); if (sub) { const s = document.createElement('small'); s.textContent = b.role; tagB.append(s); }
    const [x, y] = tagXY(p, sub ? 80 : 48);
    tagB.style.left = x.toFixed(1) + 'px'; tagB.style.top = y.toFixed(1) + 'px';
    tagB.classList.add('on');
  }
  let sTagFor = null, sPos = {};
  function showSTag(sid) {
    if (!sid || !sPos[sid]) { tagS.classList.remove('on'); sTagFor = null; return; }
    sTagFor = sid; tagS.textContent = sPos[sid].label;
    const [x, y] = tagXY([sPos[sid].x, sPos[sid].y - 8], 70);
    tagS.style.left = x.toFixed(1) + 'px'; tagS.style.top = y.toFixed(1) + 'px'; tagS.classList.add('on');
  }

  /* ---------- 誘い: 数秒おきに、建物のひとつがふっと明るくなり、短い名前の札が一瞬出て消える。最初にふれたら止める ---------- */
  const ORDER = ['observatory', 'clinic', 'library', 'office', 'atelier', 'park', 'hospital'];
  let invT = 0, invI = 0;
  function startInvite() {
    if (reduce() || touched || paused || nudgeOn || R.classList.contains('akon')) return;   // 最初の訪問で「ふれてみる」が出ている間は、名前の札を出さない
    stopInvite();
    const step = () => {
      if (touched || openId || paused || R.classList.contains('akon')) return;
      const id = ORDER[invI++ % ORDER.length];
      if (ctl) ctl.invite(id);
      showTag(id, true); tagTimer = setTimeout(() => { if (tagFor === id && !hoverId) showTag(null); }, 1500);
      invT = setTimeout(step, 4200);
    };
    invT = setTimeout(step, 2600);
  }
  function stopInvite() { clearTimeout(invT); }
  function firstTouch() {
    endNudge();
    if (touched) return; touched = true; stopInvite();
    hint.classList.add('gone'); setTimeout(() => { hint.hidden = true; }, 700);
  }
  startInvite();

  /* ---------- 建物にふれる → ひらく ---------- */
  for (const [id, a] of hits) {
    a.setAttribute('role', 'button'); a.setAttribute('aria-haspopup', 'dialog');
    a.addEventListener('click', e => { e.preventDefault(); if (busy()) return; firstTouch(); if (openId !== id) { ringAt(id); if (ctl) ctl.press(id); } openB(id, a); });
    a.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); a.click(); } });
    a.addEventListener('focus', () => { if (akOn) akSkip(); if (openId) return; hoverId = id; showTag(id, true, true); if (ctl) ctl.hover(id); });
    a.addEventListener('blur', () => { if (hoverId === id) { hoverId = null; if (!openId) showTag(null); if (ctl) ctl.hover(null); } });
    a.addEventListener('mouseenter', () => { if (ctl || openId) return; showTag(id, true, true); });
    a.addEventListener('mouseleave', () => { if (ctl || openId) return; showTag(null); });
  }

  /* ---------- パネルの中身 ----------
     道具の行: ふれると、その物に寄り、行が道具の入口にひらく(もう一度ふれると閉じて、建物ぜんたいに戻る)。
     入口の文言は data.js(products/index.html の PRODUCTS の写し)のまま。行き先の種類だけは kind と cta から決める */
  const mouseHover = matchMedia('(hover: hover) and (pointer: fine)');
  const THUMB = s => 'images/products/thumbs/' + s + '.webp';
  /* 行き先の種類の札は、ボタンの言葉(本体の動詞・「紹介とデモを見る」・「紹介を見る」)で分からない、別のサイトだけ(文字を減らす) */
  const kindOf = t => t.ext ? '別のサイト・新しいタブで開きます' : '';
  function toolRow(tid) {
    const t = TOOLS[tid], li = el('li', 'prow'); li.dataset.sid = tid;
    const head = el('button', 'pfind'), ent = el('div', 'pent');
    head.type = 'button'; ent.id = 'pe-' + tid; ent.hidden = true;
    const nb = el('b'); nb.textContent = t.name;
    if (t.status) { const c = el('span', 'pstat'); c.textContent = t.status; nb.append(c); }   // 例外の状態(更新休止)。町の札(.tchip)とは別の部品
    const tt = el('span', 't'); tt.textContent = t.t;
    head.append(nb, tt); head.insertAdjacentHTML('beforeend', ICO.chev);
    head.setAttribute('aria-expanded', 'false'); head.setAttribute('aria-controls', ent.id);
    head.addEventListener('click', () => rowPick(tid));
    li.addEventListener('mouseenter', () => rowEnter(tid));
    li.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { focSid = tid; applyFind(); } });
    li.append(head, ent);
    return li;
  }
  /* 道具の入口(初めてひらいたときに作る)。立体が見えているときは、写しは町の中の画面ひとつ(入口には出さず、軽く: 誰向け・利用条件・ボタン)。
     止めた画像のとき(WebGL なし・動きを減らす設定)は、入口に写しを出す(そのとき読む) */
  const landImg = {};   // 着く画面の写し(移る瞬間に広げる。入口をひらいたときに読む)
  function fillEntrance(ent, tid) {
    if (ent.childElementCount) return;
    const t = TOOLS[tid];
    if (t.land && !landImg[t.land]) { const im = new Image(); im.decoding = 'async'; im.src = t.land; landImg[t.land] = im; }
    if (t.thumb && !live3d()) { const f = el('figure', 'pshot'), im = new Image(); im.width = 880; im.height = 550; im.decoding = 'async'; im.alt = t.name + 'の実際の画面'; im.src = THUMB(t.thumb); f.append(im); ent.append(f); ent.classList.add('shot'); }
    if (t.for || t.facts) {
      const info = el('div', 'pinfo');
      if (t.for) { const p = el('p', 'pfor'); p.textContent = t.for; info.append(p); }
      if (t.facts) { const ul = el('ul', 'pfacts'); ul.setAttribute('aria-label', '利用の条件'); for (const f of t.facts) { const li = el('li'); li.textContent = f; ul.append(li); } info.append(ul); }
      ent.append(info);
    }
    const act = el('div', 'pact'), k = kindOf(t);
    if (k) { const s = el('span', 'pkind'); s.textContent = k; act.append(s); }
    const a = el('a', 'pcta'); a.href = t.href; a.textContent = t.cta || '開く';
    if (t.ext) { a.target = '_blank'; a.rel = 'noopener noreferrer'; const s = el('span', 'sr'); s.textContent = '(別のサイト・新しいタブで開きます)'; a.append(s); }
    a.insertAdjacentHTML('beforeend', t.ext ? ICO.ext : ICO.arrow);
    a.addEventListener('click', e => leap(e, ent.querySelector('.pshot img'), t, tid));
    act.append(a); ent.append(act);
  }
  /* 建物の一覧(名前にふれたとき・広場の「行き先を選ぶ」): 小さな肖像・名前・一行。選ぶと、町の上空を渡って移る */
  function listRows(ol, ids) {
    ol.innerHTML = '';
    for (const id of ids) {
      const b = BY_ID[id], li = el('li'), bt = el('button', 'lrow');
      bt.type = 'button';
      const im = new Image(); im.width = 480; im.height = 420; im.alt = ''; im.decoding = 'async'; im.src = 'town/img/b-' + id + '.webp';
      const tx = el('span'), nb = el('b'), sm = el('small'); nb.textContent = b.name; sm.textContent = b.line; tx.append(nb, sm);
      bt.append(im, tx);
      if (id === openId) bt.setAttribute('aria-current', 'true');
      bt.addEventListener('click', () => { if (id === openId) { listOpen(false); pName.focus(); return; } firstTouch(); openB(id, hits.get(id)); });
      li.append(bt); ol.append(li);
    }
  }
  function fillPanel(id) {
    const b = BY_ID[id], plaza = id === 'plaza', i = RING.indexOf(id);
    const pv = BY_ID[RING[(i + RING.length - 1) % RING.length]], nx = BY_ID[RING[(i + 1) % RING.length]];
    panel.classList.toggle('is-plaza', plaza);   // 広場の一文は明朝
    pRole.textContent = b.role; pNameT.textContent = b.name; pLine.textContent = b.line;
    pPrev.setAttribute('aria-label', '前の建物(' + pv.name + ')へ'); pPrev.title = pv.name;
    pNext.setAttribute('aria-label', '次の建物(' + nx.name + ')へ'); pNext.title = nx.name;
    pTools.innerHTML = ''; defSid = plaza ? null : b.tools[0]; pinSid = hovSid = focSid = null;
    pPlaza.hidden = !plaza; pTools.hidden = plaza;
    pMore.hidden = !b.use;   // 用途のある6棟: この用途を一覧で比べる(n点)→ products/index.html#用途
    if (b.use) { const a = $('a', pMore); a.href = 'products/index.html#' + b.use; a.firstChild.textContent = 'この用途を一覧で比べる(' + b.tools.length + '点)'; }
    if (plaza) listRows(pzList, RING.filter(x => x !== 'plaza'));
    else for (const tid of b.tools) pTools.append(toolRow(tid));
    // 動かないとき: その建物の断面の止めた画像
    pStill.hidden = live3d() || plaza;
    if (!pStill.hidden) stillShot();
    pBody.scrollTop = 0;
    markRow(defSid);
  }
  function markRow(sid) { for (const li of $$('.prow', pTools)) li.classList.toggle('on', li.dataset.sid === sid); }

  /* ---------- 道具を見つける: 行(PC は乗せる・Tab、スマホは行を押す)か中の物を押すと、その物に寄る。外すと建物ぜんたいに戻る ---------- */
  let defSid = null, pinSid = null, hovSid = null, focSid = null, hovT = 0;
  /* パネルが出た直後、止まっているマウスの下に来た行では寄らない(マウスを実際に動かしてから) */
  let mouseXY = [-1, -1], armXY = null;
  addEventListener('mousemove', e => { mouseXY = [e.clientX, e.clientY]; }, { passive: true });
  pTools.addEventListener('mousemove', e => { if (armXY && Math.hypot(e.clientX - armXY[0], e.clientY - armXY[1]) > 4) { armXY = null; const li = e.target.closest('.prow'); if (li) rowEnter(li.dataset.sid); } });
  const findNow = () => pinSid || hovSid || focSid;   // 入口をひらいている間は、乗せても・Tab で移っても、ひらいた道具のまま
  function applyFind() {
    const sid = findNow();
    markRow(sid || defSid);
    for (const li of $$('.prow', pTools)) {   // 選んだ(押した)行だけが入口にひらく。乗せただけでは、ひらかない(寄るだけ)
      const on = li.dataset.sid === pinSid, ent = li.querySelector('.pent');
      if (on) fillEntrance(ent, li.dataset.sid);
      ent.hidden = !on; li.classList.toggle('open', on); li.querySelector('.pfind').setAttribute('aria-expanded', String(on));
    }
    if (live3d()) { ctl.find(sid); ctl.stationHover(sid); showSTag(null); }   // 寄っているときは、画面そのものが答え(名前の札は出さない)
    writeHash();
  }
  function clearFind() { clearTimeout(hovT); pinSid = hovSid = focSid = null; }
  function rowEnter(sid) {
    if (!mouseHover.matches || armXY || pinSid) return;
    markRow(sid); if (live3d()) ctl.stationHover(sid);
    clearTimeout(hovT); hovT = setTimeout(() => { hovSid = sid; applyFind(); }, 110);   // 行の上を通り過ぎただけでは動かさない
  }
  pTools.addEventListener('mouseleave', () => { if (!mouseHover.matches) return; clearTimeout(hovT); hovT = setTimeout(() => { hovSid = null; applyFind(); }, 220); });
  pTools.addEventListener('focusout', e => { if (focSid && !pTools.contains(e.relatedTarget)) { focSid = null; applyFind(); } });
  function rowPick(sid) {
    const go = () => { pinSid = pinSid === sid ? null : sid; if (!pinSid && hovSid === sid) hovSid = null; applyFind(); if (pinSid) revealRow(sid); else panel.style.height = clSheetH; };   // 閉じたら、伸ばしたシートを戻す
    // スマホでシートを広げているときは、物が見える高さに戻してから寄る
    if (phone() && panel.classList.contains('full')) { panel.classList.remove('full'); setTimeout(go, 340); } else go();
  }
  /* ひらいた入口が、パネル(シート)の見える範囲に入るように */
  function revealRow(sid) {
    const li = sid && $(`.prow[data-sid="${CSS.escape(sid)}"]`, pTools); if (!li || panel.hidden) return;
    const need = () => {   // 動かす量: 行の名前(上)が隠れていれば上を、下が切れていれば下をそろえる。見える範囲より高い入口は上をそろえる
      const bb = pBody.getBoundingClientRect(), r = li.getBoundingClientRect(), pad = 6;
      if (r.top < bb.top + pad || r.height > bb.height - pad * 2) return r.top - bb.top - pad;
      return r.bottom > bb.bottom - pad ? r.bottom - bb.bottom + pad : 0;
    };
    const now = reduce() || Q.get('clock') === 'manual';   // 撮るとき(手動の時計)は、描かないとなめらかなスクロールが進まないので瞬時に
    if (phone()) {   // 入口(名前からボタンまで)がシートの見える範囲より高いときは、シートを要るだけ伸ばす(画面の 88% まで)
      const over = li.getBoundingClientRect().height - (pBody.getBoundingClientRect().height - 12);
      if (over > 0 && !panel.classList.contains('full')) {
        panel.style.height = Math.min(innerHeight * .88, panel.getBoundingClientRect().height + over) + 'px';
        setTimeout(() => { const d = need(); if (Math.abs(d) > 1) pBody.scrollBy({ top: d }); }, now ? 0 : 340);
        return;
      }
    }
    const dy = need();
    if (Math.abs(dy) < 1) return;
    pBody.scrollBy({ top: dy, behavior: now ? 'auto' : 'smooth' });
    if (!now) setTimeout(() => { const d2 = need(); if (Math.abs(d2) > 2) pBody.scrollBy({ top: d2 }); }, 500);   // なめらかに動かなかったときは、そのまま合わせる
  }
  /* 動かないとき(動きを減らす・WebGL なし): パネルの上に、その建物の断面の止めた画像 */
  function stillShot() {
    const im = pStill.querySelector('img'), b = BY_ID[openId];
    im.onerror = () => { im.onerror = null; im.src = 'town/img/b-' + openId + '.webp'; };
    im.src = 'town/img/cut-' + openId + (phone() ? '-800' : '') + '.webp'; im.alt = b.name + 'の中を描いた絵';   // 道具は、下の一覧が言う
  }

  /* ---------- 状態を URL のハッシュに残す(#town/建物/道具)。戻るボタンで町に戻ったとき、その状態から始める ---------- */
  function writeHash() {
    const h = openId ? '#town/' + openId + (pinSid ? '/' + pinSid : '') : '';
    if (h === location.hash || (!h && !location.hash.startsWith('#town/'))) return;   // ほかの印(#main など)は消さない
    try { history.replaceState(history.state, '', location.pathname + location.search + h); } catch (e) { /* 使えなくても壊れない */ }
  }

  /* ---------- ひらく・閉じる・隣へ ---------- */
  function openB(id, from, opt = {}) {
    if (openId === id) return;
    const wasOpen = !!openId;
    if (!wasOpen && refined) {
      returnY = window.scrollY;
      directoryVisit = !!opt.directory;
    }
    if (!wasOpen) clOpen = R.classList.contains('scrub') && !directoryVisit;   // 舞台の上(閉じ)でひらいた: 立体は見晴らしのまま(カメラを動かさない。閉じれば同じ見晴らしのまま)
    R.classList.toggle('clopen', clOpen);   // PC: パネルを左の言葉の列の上に(島の建物を隠さない)
    openId = id; if (!refined || !wasOpen) opener = from || (clOpen ? $('#clsH') : hits.get(id));
    showTag(null); hoverId = null; clearFind(); armXY = mouseXY.slice();
    listOpen(false, true); ovTags(false);
    fillPanel(id);
    R.classList.add('opened');
    if (live3d()) ctl.open(id);
    else if (clOpen && ctl && ctl.glow) ctl.glow(id);   // 閉じ: ひらいている建物を明るく(下の道の先に乗せたときと同じ光り方)
    if (id === 'plaza' && !clOpen && !directoryVisit && (!ctl || reduce())) ovTags(true);   // 動いているときは、見晴らしに着いてから(onOpened)
    // パネルは押したその場で出し、町に寄る動きの間に現れる(0.26 秒後。CSS の時計なので、描画が重い端末でも、こまの数によらない)
    const enter = !(wasOpen || !live3d() || reduce() || opt.now);
    clSheetH = '';
    if (clOpen && phone() && panel.hidden) {   // スマホの閉じ: シートは押した建物の足もとより下から(輪と光が見えるように)。下限は見出しと道具の1行が入る高さ。測るのはシートを出す前(出してから縮めると動いて見える)
      const fp = clFoot(id), vh = innerHeight, minH = Math.min(vh * .45, 196);
      if (fp) clSheetH = Math.round(Math.max(minH, Math.min(vh * .45, vh - (heroRect().top + fp[1]) - 14))) + 'px';
    } else if (clOpen && phone()) clSheetH = panel.style.height;   // ひらいたまま隣の建物へ: 高さはそのまま
    panel.classList.remove('enter', 'full'); panel.style.height = clSheetH; panel.hidden = false;
    if (enter) { void panel.offsetWidth; panel.classList.add('enter'); }
    if (opt.focus !== false) pTitle.focus({ preventScroll: true });
    if (!save) idle(() => { if (openId !== id) return; for (const tid of BY_ID[id].tools) { const t = TOOLS[tid]; if (t.thumb) { const im = new Image(); im.decoding = 'async'; im.fetchPriority = 'low'; im.src = THUMB(t.thumb); } } });   // 入口の写しを先に読んでおく(押したときに枠が空にならないように)
    writeHash();
    if (PERF) PERF.mark('open', id);
    say.textContent = BY_ID[id].name + 'がひらきました';
  }
  function closeB(back = true) {
    if (!openId) return;
    const id = openId; openId = null; clearFind(); listOpen(false, true); ovTags(false);
    panel.hidden = true; panel.classList.remove('enter'); panel.style.height = ''; R.classList.remove('opened'); showSTag(null);
    if (live3d()) ctl.close(); else if (clOpen && ctl && ctl.glow) ctl.glow(null);
    clOpen = false; R.classList.remove('clopen');
    writeHash();
    if (PERF) PERF.mark('close', id);
    const y = returnY;
    returnY = null;
    directoryVisit = false;
    if (back && refined && y !== null && Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
    if (back && opener) opener.focus({ preventScroll: true });
    say.textContent = BY_ID[id].name + 'を閉じました';
  }
  /* 前・次: 島を一周する順(病院 → 広場 → 展望台 → 事務所 → クリニック → 公園 → アトリエ → 図書館 → 病院)。ひらいたまま、町の上空を渡る */
  function step(d) {
    if (!openId) return;
    const i = RING.indexOf(openId), id = RING[(i + d + RING.length) % RING.length];
    const keep = document.activeElement === pPrev || document.activeElement === pNext;   // 続けて押せるように、押したボタンにフォーカスを残す
    firstTouch(); openB(id, hits.get(id), { focus: !keep });
  }
  pPrev.addEventListener('click', () => step(-1));
  pNext.addEventListener('click', () => step(1));
  let listFull = false;
  function listOpen(on, quiet) {
    if (on === !pList.hidden) return;
    pList.hidden = !on; pMain.hidden = on; pName.setAttribute('aria-expanded', String(on));
    if (on) {
      listRows($('ol', pList), RING);
      if (phone() && !panel.classList.contains('full')) { panel.classList.add('full'); listFull = true; }   // スマホは、8つが見える高さに広げる
      pBody.scrollTop = 0;
      const cur = $('[aria-current="true"]', pList); if (cur && !quiet) cur.focus({ preventScroll: true });
    } else if (listFull) { listFull = false; if (phone()) panel.classList.remove('full'); }
  }
  pName.addEventListener('click', () => listOpen(pList.hidden));
  $('#pClose').addEventListener('click', () => closeB());
  if (refined) for (const a of $$('.field-guide a[href^="#town/"],.town-quick a[href^="#town/"]')) {
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const id = a.hash.split('/')[1];
      if (!BY_ID[id]) return;
      const directory = !!a.closest('.field-guide');
      if (!directory && busy() && !direct) return;
      e.preventDefault();
      firstTouch();
      openB(id, a, { directory, now: directory });
    });
  }

  /* ---------- 広場の見晴らし: 建物の上の名前の札(ふれると、その建物へ渡る)。キーボードと読み上げは、パネルの「行き先を選ぶ」で ---------- */
  function ovTags(on) {
    oTags.classList.remove('on'); oTags.hidden = !on;
    if (!on) return;
    if (!oTags.childElementCount) for (const id of RING) {
      if (id === 'plaza') continue;
      const b = el('button', 'otag'); b.type = 'button'; b.tabIndex = -1; b.dataset.id = id; b.textContent = BY_ID[id].name;
      b.addEventListener('click', e => { e.stopPropagation(); if (openId === 'plaza') { ringAt(id); if (ctl) ctl.press(id); openB(id, hits.get(id)); } });
      oTags.append(b);
    }
    placeOv(); requestAnimationFrame(() => oTags.classList.add('on'));
  }
  function placeOv() {
    if (oTags.hidden) return;
    const hr = heroRect(), pr = panel.hidden ? null : panel.getBoundingClientRect();
    const yMax = pr && phone() ? pr.top - hr.top - 6 : hero.clientHeight - 8, xMax = pr && !phone() ? pr.left - hr.left - 8 : hero.clientWidth;   // シート・パネルの下に隠れる札は出さない
    const placed = [];
    for (const b of [...oTags.children].sort((a, c) => ((ovPos[c.dataset.id] || tagPos[c.dataset.id] || [0, 0])[1]) - ((ovPos[a.dataset.id] || tagPos[a.dataset.id] || [0, 0])[1]))) {   // 下(手前)の札から
      const p = ovPos[b.dataset.id] || tagPos[b.dataset.id]; if (!p) { b.classList.add('off'); continue; }
      let [x, y] = tagXY(p, 36);
      const w = b.offsetWidth || 64, h = b.offsetHeight || 28;
      for (let i = 0; i < 4; i++) {   // 近い札(押せる範囲が重なる)とは、上へずらして間を空ける
        const hit = placed.find(q => Math.abs(q.x - x) < (q.w + w) / 2 + 10 && Math.abs(q.y - y) < h + 20);
        if (!hit) break; y = hit.y - (h + 20);
      }
      placed.push({ x, y, w });
      b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,calc(-100% - 8px))`;
      b.classList.toggle('off', y > yMax || x > xMax);
    }
  }

  /* ---------- 移る瞬間: ボタンを押したら、すぐに移り始める(待たせない)。その間に、町の中のその画面が広がって道具になる(280ms) ----------
     元は、立体が見えているときは町の中の画面(同じ画像)、止めた画像のときは入口の写し。終わりは紙の地の真ん中に写し(PC は大きく、スマホは幅いっぱい)と、
     その下に道具の名前を小さく。移るのに 800ms 以上かかったら、名前の下に細い線が流れる。読み込みが速ければ途中で切れてよい。
     動きを減らす設定では動かさない。別のサイトは新しいタブで開くので、広げない。戻ったとき(bfcache): 写しが元の画面へ縮んで戻る */
  let leapEl = null, leapT = 0, waitT = 0;
  /* 着く先がダークで開くか(2026-11-01 実測。data.js の th): 'light' = ライトだけ、'os' = OS の設定だけ、ほか = 保存したテーマ(bridge-theme)→ OS(bridge.js と同じ決め方) */
  const leapDark = t => {
    const os = !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    if (t.th === 'light') return false;
    if (t.th === 'os') return os;
    const s = store.get('bridge-theme');
    return s === 'dark' || (s !== 'light' && os);
  };
  function leap(e, shotImg, t, sid, own) {
    if (t.ext || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (ctl) ctl.setPaused(true);   // 移る間は町を描かない(次のページの読み込みに手を譲る)
    if (reduce() || !document.body.animate) return;
    if (leapEl) unleap(false);
    // 広げるのは、着く画面と同じ写しだけ。紹介のページへ行く物(kind=intro)と、着く画面の写しがない物(land: false)は、紙の地に名前だけ
    let im = null, from = null;
    const bare = t.kind === 'intro' || t.land === false, land = t.land && landImg[t.land];
    if (own && own.naturalWidth) { const bx = own.getBoundingClientRect(); from = { x: bx.left, y: bx.top, w: bx.width, h: bx.height }; im = own; }   // 第3幕: 押した画面そのものから
    else if (!bare && live3d()) { im = land && land.naturalWidth ? land : ctl.imageOf(t.shot || (t.thumb && THUMB(t.thumb))); from = im && ctl.screenRect(sid); }
    else if (!bare && shotImg && shotImg.naturalWidth) {   // 止めた画像のとき: 入口の写しの枠から(object-fit: contain の中身)
      const bx = shotImg.getBoundingClientRect(), k0 = Math.min(bx.width / shotImg.naturalWidth, bx.height / shotImg.naturalHeight);
      from = { x: bx.left + (bx.width - shotImg.naturalWidth * k0) / 2, y: bx.top + (bx.height - shotImg.naturalHeight * k0) / 2, w: shotImg.naturalWidth * k0, h: shotImg.naturalHeight * k0 };
      im = land && land.naturalWidth ? land : shotImg;
    }
    if (phone() && im && !((im.naturalHeight || im.height) > (im.naturalWidth || im.width))) im = null;   // スマホで広げるのは縦の写しだけ(着くスマホの画面と同じ形)。横の写し(PC の画面)は広げず、名前だけ
    const lp = el('div', 'leap'), bg = el('i', 'lp-bg'), cap = el('p', 'lp-name'), vw = R.clientWidth, vh = innerHeight;
    lp.classList.toggle('dk', leapDark(t)); lp.classList.toggle('lp', t.kind === 'intro');   // 地は着く先のテーマ(ダークの人に白い一瞬を出さない)
    if (im && !(from && from.w > 2 && from.w < vw * 2 && from.x + from.w > 0 && from.y + from.h > 0 && from.x < vw && from.y < vh)) {   // 画面の外(カメラが動いている途中など): 入口の位置から
      const r = (e.currentTarget.closest('.prow') || e.currentTarget).getBoundingClientRect(); from = { x: r.left + 12, y: r.top + 8, w: Math.max(40, r.width - 24), h: Math.max(30, r.height - 16) };
    }
    lp.setAttribute('aria-hidden', 'true'); cap.textContent = t.name; cap.append(el('i', 'lp-line')); lp.append(bg);
    const nw = im && (im.naturalWidth || im.width), nh = im && (im.naturalHeight || im.height);
    if (nw && from && from.w > 2) {
      let s1 = Math.min((phone() ? vw : Math.min(vw * .7, 1120)) / nw, vh * (phone() ? .62 : .66) / nh);
      if (own) s1 = Math.min(Math.max(s1, from.w / nw), (vw - 20) / nw, (vh - 64) / nh);   // 第3幕: 押した画面より小さくしない(広がって道具になる)
      const w1 = nw * s1, h1 = nh * s1, x1 = (vw - w1) / 2, y1 = Math.max(10, (vh - h1 - 44) / 2);
      const cv = el('canvas', 'lp-im'), kd = own ? Math.min(2, devicePixelRatio || 1) : 1; cv.width = Math.round(nw * kd); cv.height = Math.round(nh * kd); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);   // 読み終えた画像を、そのまま写す(読み直さない・加工しない)
      Object.assign(cv.style, { left: x1.toFixed(1) + 'px', top: y1.toFixed(1) + 'px', width: w1.toFixed(1) + 'px', height: h1.toFixed(1) + 'px' });
      const k = Math.min(from.w / w1, from.h / h1), tf = `translate(${(from.x + (from.w - w1 * k) / 2 - x1).toFixed(1)}px,${(from.y + (from.h - h1 * k) / 2 - y1).toFixed(1)}px) scale(${k.toFixed(4)})`;   // 元の枠に収まる大きさから(着く画面の写しが縦長でも)
      lp.dataset.from = tf; lp.append(cv); cap.style.top = (y1 + h1 + 14).toFixed(1) + 'px';
      cv.animate([{ transform: tf }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    } else cap.style.top = (vh / 2 - 12).toFixed(1) + 'px';   // 写しのない行き先(アトリエ): 紙の地に名前だけ
    lp.append(cap); document.body.append(lp);
    bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'both' });
    cap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 200, fill: 'both' });
    leapEl = lp; clearTimeout(leapT); clearTimeout(waitT);
    waitT = setTimeout(() => lp.classList.add('wait'), 800);   // 待っていることが分かる細い線
    leapT = setTimeout(() => unleap(true), Q.get('clock') === 'manual' ? 60000 : 8000);   // 移れなかったとき(止めた・失敗した)は、元に戻す(撮るときは、こまを撮り終えるまで待つ)
  }
  function unleap(anim) {
    clearTimeout(leapT); clearTimeout(waitT);
    const lp = leapEl; leapEl = null;
    if (ctl) ctl.setPaused(paused);
    if (!lp) return;
    if (!anim || reduce()) { lp.remove(); return; }
    const D = 240, cv = $('.lp-im', lp);
    if (cv) cv.animate([{ transform: 'none' }, { transform: lp.dataset.from }], { duration: D, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    for (const x of [$('.lp-bg', lp), $('.lp-name', lp)]) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D, fill: 'both' });
    setTimeout(() => lp.remove(), D + 40);
  }
  addEventListener('pageshow', e => { if (e.persisted) unleap(true); });

  /* ---------- 町から来たこと(2026-11-01 社長 案 B「文脈を手渡す」): 町の中(#main)から、これを読むページ(下層・Compass・紹介 LP)へ移るときだけ、どの建物から来たかを、このタブの中だけ(sessionStorage)に書く。外へは送らない。
     着いた先(ブランドの面)の shared/bridge.js の townReturn が1回だけ読んで消し、「← 町の{建物}へ戻る」を出す。道具の画面は読まないので書かない(残さない)。ヘッダー・メニュー・フッターは書かない(サイトの道)。
     建物は、病院の中(#chips・#insGo・.rmin)なら病院、ほかはひらいている建物(なければ null =「← 町へ戻る」)。町を開き直したとき(読み込み・戻ったとき)は消す。
     k='panel': パネルの入口から Compass へ(条件を読んで「質問に答える」を選んだ人。Compass は導入を飛ばして職種の画面から) ---------- */
  const HAND = 'bridge-town-from';
  const handDrop = () => { try { sessionStorage.removeItem(HAND); } catch (e) { /* 使えなくても壊れない */ } };
  handDrop(); addEventListener('pageshow', handDrop);
  const HAND_READ = new Set(['products', 'about', 'community', 'journal', 'philosophy', 'compass']
    .concat(Object.values(TOOLS).filter(t => t.kind === 'intro').map(t => (t.href.match(/([^/]+)\/index\.html$/) || [])[1])));   // townReturn を読むページ(このディレクトリの名前)
  $('#main').addEventListener('click', e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // 新しいタブ・窓で開くときは書かない(このタブに残さない)
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || a.target) return;
    let u = null; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || u.pathname === location.pathname) return;   // ページの中の移動(#town/… など)は書かない
    const base = location.pathname.replace(/[^/]*$/, ''), seg = u.pathname.indexOf(base) === 0 ? u.pathname.slice(base.length).split('/')[0] : '';
    if (!HAND_READ.has(seg)) { handDrop(); return; }   // 道具の画面などは読まないので、書かない
    const b = a.closest('#chips,#insGo,.rmin') ? 'hospital' : openId, B = b && BY_ID[b];
    const row = a.classList.contains('pcta') && a.closest('.prow'), sid = (row ? row.dataset.sid : a.dataset.sid) || '';
    const h = { b: B ? b : null, n: B ? B.name : '', t: sid, d: u.pathname, from: location.pathname, at: Date.now(), k: row && sid === 'compass' ? 'panel' : '' };
    try { sessionStorage.setItem(HAND, JSON.stringify(h)); } catch (x) { /* 使えなくても壊れない(戻り道が出ないだけ) */ }
  });

  /* ---------- キーボード: Esc で閉じる(一覧がひらいていれば一覧を)、←/→ で隣の建物へ、Tab はパネルの中を回る ---------- */
  addEventListener('keydown', e => {
    if (menu.open) return;   // メニュー(モーダル)の中のキー操作は、メニューに任せる
    if (e.key === 'Escape' && openId) { e.preventDefault(); if (!pList.hidden) { listOpen(false); pName.focus(); } else closeB(); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && openId && !panel.hidden && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !menu.open) { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); return; }
    if (e.key === 'Tab' && openId && !panel.hidden) {           // パネルの中を Tab で回る
      const f = $$('a,button,[tabindex="0"]', panel).filter(el => !el.hidden && el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], lastEl = f[f.length - 1];
      if (!panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------- スマホのシート: 上の帯(つまみ・前後・名前)を縦に引くと広がる・下に払うと閉じる。横にはじくと前後の建物へ ----------
     ふれただけ(動かさない)なら、ボタンはそのまま押せる。動かし始めた向き(縦か横か)で決め、混ぜない */
  const grab = $('#pGrab'), head = $('.p-head', panel);
  let drag = null, swallow = 0;
  function bandDown(e) {
    if (!phone() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { x: e.clientX, y: e.clientY, h: panel.getBoundingClientRect().height, t: performance.now(), mode: null, id: e.pointerId, el: e.currentTarget };
  }
  function bandMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.mode) {
      if (Math.hypot(dx, dy) < 9) return;
      drag.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v';
      try { drag.el.setPointerCapture(e.pointerId); } catch (er) { /* 取れなくても動く */ }
      if (drag.mode === 'v') panel.style.transition = 'none'; else head.style.transition = 'none';
    }
    if (drag.mode === 'v') panel.style.height = Math.max(120, Math.min(innerHeight * .88, drag.h - dy)) + 'px';
    else head.style.transform = `translateX(${(Math.sign(dx) * Math.min(26, Math.abs(dx) * .22)).toFixed(1)}px)`;   // 少しだけ付いてくる(移る手応え)
  }
  function bandEnd(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    panel.style.transition = ''; panel.style.height = ''; head.style.transition = ''; head.style.transform = '';
    if (!d.mode || cancel) return;   // ふれただけ: ボタンは click で動く
    swallow = performance.now();
    const dx = e.clientX - d.x, dy = e.clientY - d.y, ms = Math.max(1, performance.now() - d.t);
    if (d.mode === 'v') { if (dy > 70 || dy / ms > .6) closeB(); else if (dy < -40) panel.classList.add('full'); else if (dy > 30) panel.classList.remove('full'); }
    else if (Math.abs(dx) > 48 || Math.abs(dx) / ms > .45) step(dx < 0 ? 1 : -1);
  }
  for (const x of [grab, head]) {
    x.addEventListener('pointerdown', bandDown); x.addEventListener('pointermove', bandMove);
    x.addEventListener('pointerup', e => bandEnd(e)); x.addEventListener('pointercancel', e => bandEnd(e, true));
  }
  panel.addEventListener('click', e => { if (performance.now() - swallow < 350 && head.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);   // 引いたあとの click は押したことにしない

  /* ---------- 見出しの帯: 最初の画面を過ぎたら、小さく上に固定(下の節からもヘッダーに届く)。ひらいている間は、いまのまま ---------- */
  if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => { if (!en.isIntersecting && openId && !directoryVisit) closeB(false); }, { rootMargin: '-72px 0px 0px 0px' }).observe(hero);   // ひらいたまま町が画面から出たら閉じる(ハッシュも消える)。帯の固定は、舞台の位置で決める(onStage)

  /* ---------- ヘッダー・メニュー・フッター: 語・行き先・列は shared/bridge.js の NAV・CTA・フッターの列から描く(唯一の情報源。ia 提案 c・f) ----------
     受け取り口は bridge.js の window.BRIDGE(NAV=CTA を除く7つ・primary はヘッダーに常に出すもの/CTA/FOOTER=4列/PRIVACY。項目は { id, en, label, d, href(ROOT 解決済み), ext, primary })。
     メニューは NAV.concat([CTA]) の順。index.html に書いた同じ中身は JS が動かないとき(と bridge.js を読めなかったとき)用で、ここで描き直す。見た目は町の CSS(.nav・.mdlg .mi・.f-col) */
  if (window.BRIDGE && window.BRIDGE.NAV && window.BRIDGE.CTA && window.BRIDGE.FOOTER) drawChrome(window.BRIDGE);
  function drawChrome(d) {
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const ext = l => l.ext ? ' target="_blank" rel="noopener noreferrer"' : '', extT = l => l.ext ? ' ↗<span class="sr">(別のサイト・新しいタブで開きます)</span>' : '';
    const hdNav = $('#hdNav'), menuNav = $('#menuNav'), footIn = $('#footIn'), footBase = $('#footBase');
    if (hdNav) hdNav.innerHTML = d.NAV.filter(n => n.primary).map(n => `<a href="${esc(n.href)}">${esc(n.en)}</a>`).join('') + `<a class="nav-cta" href="${esc(d.CTA.href)}">${esc(d.CTA.en)}</a>`;
    if (menuNav) menuNav.innerHTML = d.NAV.concat([d.CTA]).map(n => `<a class="mi" href="${esc(n.href)}"><span class="t"><span class="en">${esc(n.en)}</span>${esc(n.label)}</span><span class="d">${esc(n.d)}</span></a>`).join('');
    if (footIn) { $$('.f-col', footIn).forEach(c => c.remove()); footIn.insertAdjacentHTML('beforeend', d.FOOTER.map(c => `<div class="f-col"><div class="h">${esc(c.h)}</div>` + c.links.map(l => `<a href="${esc(l.href)}"${ext(l)}>${esc(l.en)}${extT(l)}</a>`).join('') + '</div>').join('')); }
    if (footBase && d.PRIVACY) { const a = $('a', footBase); if (a) { a.href = d.PRIVACY.href; a.textContent = d.PRIVACY.en; } }
  }

  /* ---------- メニュー(スマホ) ---------- */
  const menu = $('#menu'), menuBtn = $('#menuBtn');
  menuBtn.addEventListener('click', () => { if (menu.showModal) menu.showModal(); else menu.setAttribute('open', ''); });
  $$('[data-close]', menu).forEach(el => el.addEventListener('click', () => menu.close()));
  menu.addEventListener('click', e => { if (e.target === menu) menu.close(); });
  menu.addEventListener('close', () => menuBtn.focus());

  /* ---------- 案A: スクロールで、町の病院に寄り、中へ(最初の画面は止めたまま) ----------
     進み p = 舞台(最初の画面と、その下の寄る道のり 1.5 画面)をどれだけ下りたか(0..1)。立体があれば live.js の scrubTo(p) へ渡し、
     言葉と札は、カメラと同じ(ばねでなめらかにした)進みで出し入れする(onLayout から)。カメラはひらいた病院ぜんたいで止まり、
     そのあとは 3階 → 2階 → 1階 と、その階の道具の札と灯りだけが降りる(見出しの場所にその階の居場所、一文の場所にその道具の一行)。
     札は、着いたあとは出たまま(演出に中身の見え方を預けない)。物の真上の、その階の天井(上の階との間の藍の帯)に置く。
     立体がないとき(動きを減らす・WebGL なし・立体に替わる前): 町の止めた画像を病院へ寄せてから(動きを減らす設定では寄せない)、
     ひらいた病院の止めた画像へ 0.25 秒で替える(重ねたまま進めない。二重写しにしない) */
  const stage = $('#stage'), ins = $('#ins'), insGo = $('#insGo'), shut = $('#shut'), shutImg = $('#shutImg'), chips = $$('#chips .tchip'), insFl = $$('#ins .ins-fl, #ins .ins-where'), flms = $$('#flms .flm');
  const SM = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // ひらいた病院の止めた画像(img/open-<時刻>-<sp|pc>.webp)。w・h は画像の大きさ、band は札の置き場(その道具の階の天井の切り口。画像の %。capture=cutaway&open5=1 の出力)
  // ひらいた病院の止めた画像(img/open-<時刻>-<sp|pc>.webp。到着の画と同じ視点・同じ枠: capture=cutaway&id=hospital&arrive=1。撮り方は tools/README.md)。
  // band は道具の札の置き場(その道具の階の天井の前の切り口の上で、横は物が画面に映る位置。live.js の bandAt)、fl は階の印(3F・2F・1F)、gy は正面の地面の線。どれも画像の %(撮ったときの出力)
  const STILL_SP = { w: 786, h: 1448, band: { yawagaeshi: [37.98, 41.7], nidodema: [39.23, 53.34], keiji: [30.45, 64.68] }, fl: [[78.25, 44.32], [78.25, 55.92], [78.25, 67.52]], gy: 76.93 };
  const STILL_PC = { w: 1600, h: 1000, band: { yawagaeshi: [45.43, 43.39], nidodema: [45.9, 56.45], keiji: [42.56, 69.16] }, fl: [[60.75, 46.33], [60.75, 59.34], [60.75, 72.35]], gy: 82.9 };
  const OPEN_STILL = {};
  for (const t of TODS) { OPEN_STILL[t + '-sp'] = STILL_SP; OPEN_STILL[t + '-pc'] = STILL_PC; }
  // 階ごとに降りる区切り(live.js の SQ.floors と同じ)。止めた画像のときも、札と一行は同じ進みで降りる
  const FLOORS = [['yawagaeshi', .565, .7], ['nidodema', .7, .835], ['keiji', .835, 9]];
  /* v7 閉じ(designer の設計。1F に着いた .835 から s 画面。進みの単位は v6 のまま = 1 画面で 1/1.5。live.js の CQ・CL と同じ):
     病院の中の札と言葉が消える(+.15〜.20。溶かす式の戻しと一緒に)→(カメラが引いて上がる +.15〜.55。live.js)→ 島の下のもやと下の端の地(+.49〜.57)→ 上の言葉(+.57)→ 明朝の一文(+.68)→
     島の上の3つの札と現在地の点(+.83。道が灯るのと一緒)→ 下の出口(+.88)→ 舞台の終わり(+.97 = QMAX)。時刻・光・地の色・文字の組み方は、0.1画面の中で2つ重ねない */
  const CQ = s => .835 + s / 1.5, QMAX = CQ(.97);
  const CL = { out: [CQ(.15), CQ(.20)], ground: [CQ(.49), CQ(.57)], top: [CQ(.57), CQ(.61)], idea: [CQ(.68), CQ(.72)], tags: [CQ(.83), CQ(.86)], go: [CQ(.88), CQ(.92)], still: CQ(.35) };   // 3F 休憩室(やわ返)→ 2F ナースステーション(二度手間さがし)→ 1F 受付(掲示じたく)。BRIEF 14.2
  const floorAt = q => { for (const [sid, a, b] of FLOORS) if (q >= a && q < b) return sid; return null; };
  const HOSP_O = '52.19% 34.02%';   // 町の止めた画像の中の病院(押せる範囲の真ん中)。止めた画像を寄せるときの中心
  let rawP = 0, chipPos = {}, lastQ = -1, lastSid, sq = 0, clPos = null;   // rawP: 舞台の進み(v6 の単位。0..QMAX)。clPos: 閉じの3つの札と現在地の点(立体から)
  /* 表示の進み shownP(2026-10-30 社長 案A): 絵と、それに結びついた札・言葉・階の印・出口・閉じの押せる範囲は、これで出す。rawP(スクロールの進み)を上限の速さで追う(pace.js)。
     立体のときは live.js が追い(onLayout が書く)、止めた画像(#slow・低性能・WebGL なし・立体に替わる前)のときはここで追う(同じ式・同じばね)。
     舞台が画面の外・最初の画面へ一気に戻ったときは、すぐ合わせる。キーボードで来たときは上限を外す(freeTil まで)。動きを減らす設定は舞台を畳むので、追わない */
  let shownP = 0, freeTil = 0, freeQ = null, freeEnd = 0, stageFirst = true;
  const fs = new Spring(0, 8.5, 1), MANUAL = Q.get('clock') === 'manual';   // 止めた画像の表示の進み(ばね)。手で進める時計(撮るとき)では、__paceAdvance(ms) で進める
  let fc = 0, fRaf = 0, fLast = 0, fOn = false, fRun = false;   // fc: ばねの目標(上限の速さで rawP を追う)。fOn: 止めた画像の側が表示の進みを持っている
  // 低性能の端末(立体の低の段でも重い)は、舞台を止めた画像で見せる: 町の絵(立体を止めたもの)を病院へ寄せてから、ひらいた病院の止めた画像へ。?slow=1 で確かめられる
  let stageStill = Q.get('slow') === '1' ? 'pending' : false, stillO = null;
  function goStill() {
    if (stageStill === true || !ctl) return;
    akDrop(); stageStill = true; R.classList.add('stage-still');
    const c = ctl.screenOf('hospital', [0, 1.45, 0]), cr = canvas.getBoundingClientRect(); stillO = (c[0] - cr.left).toFixed(1) + 'px ' + (c[1] - cr.top).toFixed(1) + 'px';
    if (ctl.scrubbing) ctl.scrubTo(0, true);
    ctl.setPaused(true); onStage();
  }
  // 舞台の進み: 画面に留まる町(hero)の高さで割る。innerHeight(ブラウザの帯の開閉で変わる)を使わないので、帯が畳まれても進みが跳ばない
  const span = () => stage.offsetHeight - hero.offsetHeight;
  /* 灯りが渡る区間(舞台の手前。html.ak のときだけ。index.html の <head> が、立体を描ける端末にだけ付ける): 進みの単位で AKQ ぶん(= 1.9 画面)。
     rawA = その区間の進み(0 = 夜の病院の一室、AK_DONE から先 = いつもの歩ける町)。rawP(いまの舞台の進み)は、その区間を抜けてから 0 を離れる(いまの舞台の区切りは変えない) */
  const AKQ = 1.9 / 1.5,   /* 区間の長さ 190svh(index.html の --span ののび)を、進みの単位(1 = 150svh)で */
     AK_DONE = .87, akq = () => R.classList.contains('ak') ? AKQ : 0;
  let rawA = 1, shownA = 1, lastA = -1, akOn = null;
  const stageP = () => { const r = stage.getBoundingClientRect(), sp = span(), aq = akq(), tot = sp > 0 ? Math.max(0, Math.min(1, -r.top / sp)) * (QMAX + aq) : 0; rawA = aq ? Math.min(1, tot / aq) : 1; return Math.max(0, tot - aq); };   // v7: v6 の単位(1 = v6 の 1.5 画面)で返す
  const yOf = q => stage.getBoundingClientRect().top + scrollY + span() * (q + akq()) / (QMAX + akq());   // 進み q の所のページの位置
  // 帯が出ているときの画面の高さ(svh。言葉と入口を置く範囲)。測る印を1つ置いて、その高さを読む(帯の開閉では変わらない)
  const svhEl = document.createElement('div'); svhEl.setAttribute('aria-hidden', 'true'); svhEl.style.cssText = 'position:absolute;left:0;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none'; document.body.append(svhEl);
  let svhV = 0, chipWH = null;   // svh と札の大きさも、画面の大きさ・字が変わったときだけ測り直す(毎こま測ると、書いた後に読むたびに組み直しが走る)
  addEventListener('resize', () => { svhV = 0; chipWH = null; });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { chipWH = null; });
  const svhH = () => svhV || (svhV = svhEl.offsetHeight || innerHeight);
  const show = (e, k) => { e.style.opacity = k.toFixed(3); e.classList.toggle('off', k <= .01); };   // 透明で隠すだけ(読み上げの順には残す)。押せるのは見えている間だけ
  // v6(designer の順序。区切りは 1.5 画面の舞台の p): 寄る間は文字なし → 着いたら(.43)絵だけ → 上に「病院の中」と一文(.45–.49)→ 階ごとに居場所と道具の一行(.565・.7・.835)、
  // その階の札が物の上に出る(出た札は、目立たない見た目で残る)→ 下の入口(1F と一緒に .84–.88)。外枠と階の印は壁が沈むのに合わせて(mk.fk)。下の帯は着く前から
  function overlays(q, sid, mk, hr, cr) {
    if (q === lastQ && q === 0 && shownA === lastA) return;
    lastQ = q; lastA = shownA;
    // 読む物を先に、書くのは後に(書いた後に読むと、読むたびに組み直しが走る)。hr・cr は、呼ぶ側が書く前に読んだもの
    const ph = phone(), sv = svhH();
    if (!hr) hr = heroRect();
    if (!cr) cr = canvas.getBoundingClientRect();
    if (chips.length && (!chipWH || !chipWH[0][0])) chipWH = chips.map(c => [c.offsetWidth, c.offsetHeight]);
    const ox = cr.left - hr.left, oy = cr.top - hr.top;
    const lo = 1 - SM(CL.out[0], CL.out[1], q), gk = SM(CL.ground[0], CL.ground[1], q);   // v7 閉じ: 病院の中の札と言葉が消える / 島の下のもやと下の端の地
    const cp0 = 1 - SM(.024, .144, q), cp = akq() ? (shownA >= AK_DONE ? SM(AK_DONE, .95, shownA) * cp0 * akCpK : 1 - SM(.05, .12, shownA)) : cp0;   // 灯りが渡る区間があるとき: 最初の画面の言葉は、灯りが動き出す前に消え、町に着いたら戻る(いつもの最初の画面)
    if (akq()) R.style.setProperty('--hn', (akOn ? 0 : cp0).toFixed(3));   // 「建物にふれると…」は、町に着いてから
    R.style.setProperty('--cp', cp.toFixed(3));   // 最初の画面の言葉と入口
    R.classList.toggle('cp-off', cp < .02);       // 消えきったら Tab と読み上げからも外す
    R.style.setProperty('--mk', (1 - SM(.072, .41, q) + gk).toFixed(3));  // 島の下のもや(閉じで戻る)
    R.style.setProperty('--hz', Math.max(ph ? 0 : SM(.048, .192, q), SM(.288, .48, q)).toFixed(3));   // 見出しの帯の下の霞(中が上まで来たら。PC は寄り始めから)
    R.style.setProperty('--ek', (SM(.36, .48, q) * (1 - gk)).toFixed(3));   // 下の帯: 正面の地面の線の 40px 下から、下の入口の文字の高さまでで地の色へ(次の面の上の色と同じ)。閉じでは島の下のもやに替わる
    R.style.setProperty('--ck', gk.toFixed(3));   // v7: 下の端を、もやの色からフッターの地へ
    const gy = mk && mk.gy != null ? oy + mk.gy : stillMarks && stillMarks.gy;
    // 閉じでカメラが動く間は、下の帯の位置を止めておく(もやに替わるまで)
    if (gy != null && q < CL.out[1]) { R.style.setProperty('--gy', gy.toFixed(1) + 'px'); R.style.setProperty('--bf', Math.max(80, sv - 38 - (gy + 40)).toFixed(1) + 'px'); }
    show(ins, SM(.45, .49, q) * lo);
    show(insGo, SM(.84, .88, q) * lo);   // 下の入口は 1F と一緒に(見直し 第1回)
    closing(q, hr);
    // 階: その階の道具の一行を、上の一文の場所に(替わるときは .25 秒で)。ぜんたいに着いた直後は、いつもの一文
    if (sid === undefined) sid = floorAt(q);
    if (sid !== lastSid) {
      lastSid = sid;
      ins.classList.toggle('fl', !!sid);
      for (const e of insFl) e.classList.toggle('on', e.dataset.sid === sid);
      for (const c of chips) c.classList.toggle('on', c.dataset.sid === sid);
    }
    const hw = hr.width, bot = Math.min(hr.height, sv) - 76;
    for (let i = 0; i < chips.length; i++) {
      const c = chips[i], f = FLOORS.find(x => x[0] === c.dataset.sid), p = chipPos[c.dataset.sid], kk = p && f ? SM(f[1], f[1] + .03, q) * lo : 0;   // その階に来たら出て、そのあとは出たまま(病院を出るとき、病院の中の場面と一緒に消える)
      c.style.opacity = kk.toFixed(3); c.style.pointerEvents = kk > .5 ? 'auto' : 'none';   // 見えないときも Tab では届く(届いたら、札が見える所まで舞台を進める)
      if (!p) continue;   // 置き場は、まだ出ていない階の札にも入れる(Tab で来たとき、画面の外に残った札を見せようとしてページが巻き戻らないように)
      // 物の真上、その階の天井の切り口(藍の帯)のすぐ上に札、三角が帯を越えて物を指す。上は「病院の中」の見出しと一文、下は一覧への入口を避ける。左右は画面の中に
      const [w, h] = chipWH[i], x = Math.min(Math.max(p.x, 10 + w / 2), hw - 10 - w / 2), y = Math.min(Math.max(p.y, 112 + h + 6), bot);
      c.style.left = x.toFixed(1) + 'px'; c.style.top = y.toFixed(1) + 'px';
      c.style.setProperty('--ax', (p.x - x).toFixed(1) + 'px');   // 三角は、ずらしたぶん物の真上へ
    }
    // 階の印(右の外枠): 立体のときは外枠の濃さと位置を立体から、止めた画像のときは撮ったときの置き場から
    const fk = (mk ? mk.fk : SM(.38, .43, q)) * lo, fl = mk && mk.fl ? mk.fl.map(([x, y]) => [ox + x, oy + y]) : stillMarks && stillMarks.fl;
    for (let i = 0; i < flms.length; i++) {
      const e = flms[i], pt = fl && fl[i];
      e.style.opacity = pt ? fk.toFixed(3) : '0';
      if (pt) { e.style.left = pt[0].toFixed(1) + 'px'; e.style.top = pt[1].toFixed(1) + 'px'; }
    }
  }
  /* v7 閉じ: 上の言葉・明朝の一文・下の出口・島の上の3つの札と現在地の点を、進みで出す(透明で隠すだけ。押せるのは見えている間)。
     動きを減らす設定では、ふつうの区画に最初から出ている(ここでは触らない) */
  const clsTop = $('#clsTop'), clsIdea = $('#clsIdea'), clsGo = $('#clsGo'), clsBot = $('#clsBot'), clsCol = $('#clsCol'), cTags = $$('#cTags .ctag'), cDot = $('#cTags .cdot');
  const showC = (e, k) => { if (!e) return; e.style.opacity = k.toFixed(3); e.classList.toggle('on', k > .5); };
  let stillFit = null, tagWH = null;   // 止めた画像のときの閉じの寄せ方・札の大きさ(大きさ・字が変わったら測り直す)
  addEventListener('resize', () => { stillFit = null; tagWH = null; });
  function closing(q) {
    if (reduce()) return;
    showC(clsTop, SM(CL.top[0], CL.top[1], q)); showC(clsIdea, SM(CL.idea[0], CL.idea[1], q)); showC(clsGo, flow ? 1 : SM(CL.go[0], CL.go[1], q));   // 背の低い画面では、出口は舞台のあとのふつうの流れ(最初から出ている)
    const tk = SM(CL.tags[0], CL.tags[1], q);
    clOn = tk > .5;   // 閉じの島の建物を押せるのは、島の札が出ている間(札と同じ)
    const pos = clPos || (stillFit && q >= CL.still ? stillFit.marks : null);
    if (!tagWH) tagWH = cTags.map(t => [t.offsetWidth, t.offsetHeight]);
    const placed = [];
    for (const i of [2, 1, 0]) {   // 下(手前)の札から置き、近い札とは上へずらして重ねない(背の低い画面で島が小さいとき)
      const t = cTags[i], p = pos && pos[t.dataset.id]; t.style.opacity = p ? tk.toFixed(3) : '0'; t.classList.toggle('on', !!p && tk > .5); if (!p) continue;   // 押せるのは見えている間(押すと下の同じ列の行き先へ)
      const [w, h] = tagWH[i]; let y = p[1];
      for (let n = 0; n < 3; n++) { const hit = placed.find(q => Math.abs(q.x - p[0]) < (q.w + w) / 2 + 6 && Math.abs(q.y - y) < h + 4); if (!hit) break; y = hit.y - h - 4; }
      placed.push({ x: p[0], y, w });
      t.style.left = p[0].toFixed(1) + 'px'; t.style.top = y.toFixed(1) + 'px';
    }
    const h = pos && pos.here && pos.here[1] < svhH() * (phone() ? .7 : .8) - 6 ? pos.here : null; cDot.style.opacity = h ? tk.toFixed(3) : '0'; if (h) { cDot.style.left = h[0].toFixed(1) + 'px'; cDot.style.top = h[1].toFixed(1) + 'px'; }   // 現在地の点は、床が下の端のもや(.clfade)に沈まない所にあるときだけ。スマホは帯が出ているときの画面の 70% より上、PC は .clfade が地の色に達する所(画面の約 80%)より上
  }
  /* 閉じの島を置く範囲(上の言葉の下端から、下の出口の上端まで。PC は左の列の右)。言葉の大きさは、画面の大きさ・字が変わったときだけ測る */
  let clsM = null;
  addEventListener('resize', () => { clsM = null; });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { clsM = null; stillFit = null; tagWH = null; if (ctl && ctl.relayout) ctl.relayout(); });
  /* 背の低い画面(帯が出ているときの高さ 560px 以下): 道の先・文字リンク・第29条の一文を、舞台のあと(.cls の後ろ)のふつうの流れへ移す(読み上げと Tab の順は同じ)。高くなれば戻す */
  let flow = false;
  const clsSec = $('#cls');
  function flowSet() {
    const f = !reduce() && svhH() <= 560;
    if (f === flow) return;
    flow = f; clsGo.classList.toggle('flow', f);
    if (f) clsSec.after(clsGo); else clsBot.append(clsGo);
    clsGo.style.opacity = f ? '1' : ''; clsGo.classList.toggle('on', f);
    clsM = null; stillFit = null; if (ctl && ctl.relayout) ctl.relayout();
  }
  addEventListener('resize', () => requestAnimationFrame(flowSet));
  function closeSafe() {
    const w = hero.clientWidth, h = Math.min(hero.clientHeight, svhH());
    if (!clsM) clsM = { top: clsTop.offsetTop + clsTop.offsetHeight, bot: clsBot.offsetTop, colR: clsCol.offsetLeft + clsCol.offsetWidth };
    if (phone()) return { l: 8, t: clsM.top + 8, r: w - 8, b: Math.min(h, clsM.bot, h * .7) - 4 };   // 下は明朝の一文の上端か、.clfade の上端(帯が出ているときの画面の 70%)の高い方
    return { l: clsM.colR + 40, t: 92, r: w - 40, b: h - 40 };   // PC: 島の下側は最初の画面と同じく .clfade のもやへ溶ける(砂の点は床が画面の 70% より上のときだけ出す)
  }
  // 止めた画像のとき: 町の止めた画像(最初の画面と同じ)を、7つの建物の外形(--cl〜--cb。画像の %)が閉じの島の範囲に収まるように寄せる。札と点も同じ寄せ方で
  const BB = [11.9, 6.7, 82.2, 66.2], BB_PC = [2.2, 6.7, 97.5, 68];   // スマホは7つの建物の外形(立体の閉じと同じ)、PC は島の縁まで(立体の PC と同じ。画像の不透明な範囲から測った)
  function stillClose(el, own) {
    if (!stillFit) {
      const hr = heroRect(), br = still.getBoundingClientRect(); if (!br.width) return;
      const L = br.left - hr.left, T = br.top - hr.top, sf = closeSafe(), top = phone() ? 30 : 40;
      const bb = phone() ? BB : BB_PC, x0 = L + bb[0] / 100 * br.width, x1 = L + bb[2] / 100 * br.width, y0 = T + bb[1] / 100 * br.height, y1 = T + bb[3] / 100 * br.height;
      const k = Math.min((sf.r - sf.l) * .96 / (x1 - x0), (sf.b - sf.t - top) / (y1 - y0)), X = (sf.l + sf.r) / 2, Y = sf.t + top + (sf.b - sf.t - top) / 2;
      const f = ([x, y]) => [X + (x - (x0 + x1) / 2) * k, Y + (y - (y0 + y1) / 2) * k];   // 町の絵の上の点(ページの座標)を、寄せた所へ
      const marks = {}; for (const id of ['observatory', 'plaza', 'atelier']) if (tagPos[id]) marks[id] = f(tagPos[id]);
      const hp = hitPos.plaza; if (hp) marks.here = f([(hp[0] + hp[2]) / 2, hp[1] + (hp[3] - hp[1]) * .74]);   // 現在地: 広場の床の手前(弧の交わる所に重ねない)
      const rects = {}, foot = {}; for (const id in hitPos) { const a = f([hitPos[id][0], hitPos[id][1]]), b = f([hitPos[id][2], hitPos[id][3]]); rects[id] = [a[0], a[1], b[0], b[1]]; foot[id] = [(a[0] + b[0]) / 2, b[1] - (b[1] - a[1]) * .08]; }   // 建物の押せる範囲(最初の画面の .hit と同じ作りを、同じ寄せ方で)
      stillFit = { k, X, Y, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, L, T, marks, rects, foot };
    }
    const S = stillFit, O = own ? [0, 0] : [S.L, S.T];   // 寄せる物の左上(ページの座標): 町の止めた画像は .still の枠、立体を止めた絵は舞台いっぱい
    el.style.transformOrigin = '0 0';
    el.style.transform = `translate(${(S.X - O[0] - S.k * (S.cx - O[0])).toFixed(1)}px,${(S.Y - O[1] - S.k * (S.cy - O[1])).toFixed(1)}px) scale(${S.k.toFixed(4)})`;
  }
  // 動かないときの止めた画像(時刻 × スマホ・PC)。札の位置は、撮ったときの札の置き場(画像の %)
  let shutKey = null, shutBand = null, shutD = null, stillMarks = null;   // stillMarks: 止めた画像のときの階の印と、正面の地面の線(ページの座標)
  function stillScrub(q) {
    const on = q >= .36, key = R.dataset.tod + (phone() ? '-sp' : '-pc');
    const hr = heroRect(), cr = canvas.getBoundingClientRect(), sb = on && shutBand && shutImg.naturalWidth ? shut.getBoundingClientRect() : null;   // 読む物を先に(表示の進みを追う間は毎こま呼ぶので、書いた後に読まない)
    if (q > .12 && shutKey !== key) {   // 替わる少し前に読み始める
      shutKey = key; const D = OPEN_STILL[key];
      shutBand = D ? D.band : null; shutD = D || null; if (D) { shutImg.width = D.w; shutImg.height = D.h; shutImg.src = 'town/img/open-' + key + '.webp'; }
    }
    // 寄せる: 動きを減らす設定でなければ、町の止めた画像を病院へ(替わるまで)。立体を止めた舞台(低性能の端末)では、止めた立体の絵を寄せる
    const z = reduce() ? 1 : 1 + (stageStill === true ? .5 : .85) * SM(.036, .36, q), zEl = stageStill === true ? canvas : poster;   // 立体を止めた絵を寄せるのは 1.5 倍まで(画素比 1 でぼけないように)
    const clo = q >= CL.still && !reduce();   // v7 閉じ: ひらいた病院の止めた画像から、町の止めた画像(最初の画面と同じ)へ 0.25 秒で替え、島を閉じの範囲へ寄せる(新しい画像はない)
    if (clo) stillClose(zEl, stageStill === true);
    else { zEl.style.transformOrigin = stageStill === true ? stillO : HOSP_O; zEl.style.transform = z > 1.001 ? `scale(${z.toFixed(4)})` : ''; }
    R.classList.toggle('shut-on', on && !clo && !!shutImg.naturalWidth);
    chipPos = {}; stillMarks = null;
    if (sb) {   // object-fit: contain の中身の枠
      const b = sb, s0 = Math.min(b.width / shutImg.naturalWidth, b.height / shutImg.naturalHeight);
      const iw = shutImg.naturalWidth * s0, ih = shutImg.naturalHeight * s0, L = b.left - hr.left + (b.width - iw) / 2, T = b.top - hr.top + (b.height - ih) / 2;
      for (const sid in shutBand) { const [bx, by] = shutBand[sid]; chipPos[sid] = { x: L + bx / 100 * iw, y: T + by / 100 * ih }; }
      if (shutD && shutD.fl) stillMarks = { fl: shutD.fl.map(([fx, fy]) => [L + fx / 100 * iw, T + fy / 100 * ih]), gy: T + shutD.gy / 100 * ih };
    }
    overlays(q, undefined, null, hr, cr);
  }
  shutImg.addEventListener('load', () => { if (!ctl || stageStill === true) stillScrub(reduce() ? rawP : shownP); });
  /* 舞台の上にいるか(スクロールの進みか表示の進みのどちらかが舞台に入っている間)。最初の画面の建物は、表示の進みが最初の画面に戻りきってから押せる */
  /* 灯りが渡る区間にいる間(akon): 建物は押せない・誘いと札は出さない・夜に固定(時刻のボタンは着いてから) */
  const busy = () => R.classList.contains('scrub') || akOn === true;
  let akTod = R.dataset.tod0 || null;   // 区間を抜けたら戻す時刻。最初は見る人の時刻(index.html の head が覚えている)。夜のときは無い
  /* 区間の出入りで時刻を移すとき: 空(立体)を先に動かし、文字とヘッダーの色(html[data-tod]・hd-night)は、空がその色に合う所まで来てから替える。
     最初の画面の言葉と入口は、空が着く先に寄るまで出さない(akCpK)。夜へ戻る境には遊びを置く(AK_BACK。境の行き来で夜と昼がばたつかないように) */
  const AK_BACK = .82, AK_CUT = .2, AK_FLIP = 1.3;   // AK_CUT: 舞台の進みがここを越えていたら(病院へ寄り始めている)、区間の追いかけと明ける動きを描かず、着いた状態にする。手前で止まる速いスクロールでは、明ける動きを見せる
  // AK_FLIP: 文字の色を替える空の値(昼 0・夕 1・夜 2。生成りの文字と墨の文字のコントラストが並ぶ所。designer の実測)
  let akPend = null, akCpK = 1, skyX = TODS.indexOf(R.dataset.tod);
  const akTok = t => { if (R.dataset.tod === t) return; R.dataset.tod = t; btnTod.setAttribute('aria-label', todLabel()); R.classList.toggle('hd-night', t === 'night'); };
  const akSetTod = (t, jump) => { akPend = null; akCpK = 1; R.classList.remove('aktod'); akTok(t); if (ctl) ctl.setTod(TODS.indexOf(t), jump); };   // すぐに替える(立体がないとき・区間を畳むとき)
  function akSky(x) {
    skyX = x; if (!akPend) return;
    const thr = AK_FLIP, to = TODS.indexOf(akPend.to);
    akTok(x > thr ? 'night' : akPend.day);
    // 言葉と入口: 明けるときは、墨の文字が読める空(境の少し先)から出す。夜へ戻るときは、境までに消しきる
    const k = akPend.to === 'night' ? (akPend.x0 < thr - .1 ? Math.max(0, Math.min(1, (thr - .1 - x) / (thr - .1 - akPend.x0))) : 0) : Math.max(0, Math.min(1, (thr - .1 - x) / ((thr - .1 - to) * .75)));
    akCpK = k * k * (3 - 2 * k);
    if (Math.abs(x - to) < .04) { if (akPend.to !== 'night') akCpK = 1; akPend = null; setTimeout(() => { if (!akPend) R.classList.remove('aktod'); }, 80); }   // aktod は、色を替えたこまの後に外す(同じこまで外すと、色のゆっくりした移りが走る)
    lastA = -1;
  }
  function akGo(t, day, jump) { if (!ctl) { akSetTod(t); return; } akPend = { to: t, day, x0: skyX }; R.classList.add('aktod'); ctl.setTod(TODS.indexOf(t), jump); akSky(skyX); }   // jump: 空を動きなしで替える。文字の色は、空が替わったこま(onTod)で一緒に替わる
  function akSync() {
    const on = akq() > 0 && (akOn === false ? rawA < AK_BACK : (rawA < AK_DONE || shownA < AK_DONE));
    if (on === akOn) return;
    akOn = on; R.classList.toggle('akon', on);
    if (on) {
      if (openId) closeB(false); stopInvite(); showTag(null); hoverId = null; if (ctl) ctl.hover(null);
      const d = R.dataset.tod !== 'night' ? R.dataset.tod : akPend ? akPend.day : null;   // 選んだ時刻は覚えておき、区間を抜けたら戻す(明ける途中で戻ったときも)
      if (d) { akTod = d; akGo('night', d); }
    } else {
      if (akTod) { akGo(akTod, akTod, rawP > AK_CUT); akTod = null; }   // 舞台の中へ一気に飛んだときは、動きなしで替える(舞台の途中で時刻を移さない)
      if (!touched && !R.classList.contains('scrub')) startInvite();
    }
    lastA = -1;
  }
  /* 区間の途中で、キーボード・読み上げが建物に届いたら: 灯りが渡りきった町(いつもの最初の画面)へ、動きなしで送る */
  function akSkip() { scrollTo({ top: Math.ceil(yOf(0)), behavior: 'instant' }); rawA = 1; if (ctl && ctl.akariTo) ctl.akariTo(1, true); else shownA = 1; akSync(); }
  /* 立体が使えなくなったら(描く器を失った・低性能で止めた画像へ)、灯りが渡る区間を畳む: いつもの最初の画面(町の全景)から始まる形に戻す。読んでいる位置は動かさない */
  function akDrop() {
    if (!akq()) return;
    const st = stage.getBoundingClientRect().top + scrollY, px = span() * AKQ / (QMAX + AKQ), y = scrollY;
    R.classList.remove('ak', 'akon'); akOn = false; rawA = shownA = 1; lastA = -1;
    { const t = akTod || (akPend && akPend.to); if (t) akSetTod(t); akTod = null; }
    if (y > st) scrollTo({ top: Math.max(st, y - px), behavior: 'instant' });
    akPoster();
  }
  /* 立体に替わるまでの、灯りが渡る区間の絵: 病院の一室だけが灯る夜の町の止めた画像(town-night-ak)を、立体の寄りと同じ枠(live.js の akariKeys)へ寄せて置く。
     区間を抜けたら、いつもの夜の町の画像へ戻す */
  const AK_BOX = [41.48, 20.91, 58.39, 50.45];   // 病院の外形(止めた画像の枠に対する %)。立体と同じ大きさに寄せるため。測り直しは __ctl.akariBox()
  function akPoster(done) {
    if (ctl || !akOn || done) {
      if (R.classList.contains('akp')) { poster.style.transform = ''; poster.style.transformOrigin = ''; R.classList.remove('akp'); }
      // 画像を、いつもの町へ戻す。立体が区間を描いている間は替えない(見えていない画像を読み直して、最初の表示の計測を遅らせない)。区間を抜けたとき・畳んだときに替える
      if (!akOn && /-ak[-.]/.test(poster.getAttribute('src') || '')) { poster.srcset = posterSet(R.dataset.tod); poster.src = posterSrc(R.dataset.tod); }
      return;
    }
    const hr = heroRect(), br = still.getBoundingClientRect(); if (!br.width) return;
    const [x0, y0, x1, y1] = AK_BOX, W = hr.width, H = hr.height;
    const r = phone() ? { l: W * .14, t: H * .25, r: W * .86, b: H * .74 } : { l: W * .54, t: H * .30, r: W * .82, b: H * .84 };
    const bw = (x1 - x0) / 100 * br.width, bh = (y1 - y0) / 100 * br.height, cx = br.left - hr.left + (x0 + x1) / 200 * br.width, cy = br.top - hr.top + (y0 + y1) / 200 * br.height;
    const k = 1 - SM(.12, .70, rawA), sc = Math.exp(Math.log(Math.max(1, Math.min((r.r - r.l) / bw, (r.b - r.t) / bh))) * k);
    poster.style.transformOrigin = ((x0 + x1) / 2).toFixed(2) + '% ' + ((y0 + y1) / 2).toFixed(2) + '%';
    poster.style.transform = 'translate(' + (((r.l + r.r) / 2 - cx) * k).toFixed(1) + 'px,' + (((r.t + r.b) / 2 - cy) * k).toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
    R.classList.add('akp');
  }
  function syncOn() {
    const on = rawP > .02 || shownP > .02;
    if (on !== R.classList.contains('scrub')) {
      R.classList.toggle('scrub', on);
      if (on) { if (openId) closeB(false); stopInvite(); showTag(null); hoverId = null; if (ctl) ctl.hover(null); }
      else if (!touched) startInvite();
      if (ctl && stageStill === true) { if (on) ctl.setPaused(true); else { canvas.style.transform = ''; ctl.setPaused(paused); } }   // 立体を止めた舞台: 最初の画面に戻ったら、町はまた動く
    }
    return on;
  }
  /* 止めた画像の表示の進み: 1こまずつ、目標 fc を上限の速さで rawP へ、ばねで fc へ */
  function stillTick(now) {
    fRaf = 0;
    if (!fOn) { fRun = false; return; }   // 立体が表示の進みを持っている
    const gap = Math.max(0, now - fLast); fLast = now;
    if (fc !== rawP) fc = capStep(fc, rawP, Math.min(.25, gap / 1000));
    fs.t = fc; fs.step(Math.min(.05, gap / 1000));
    if (!fs.moving && fc === rawP) fs.set(rawP);
    shownP = fs.x; stillScrub(shownP); syncOn();
    if (fs.moving || fc !== rawP) stillKick(); else fRun = false;
  }
  function stillKick() { if (fRaf || MANUAL) return; if (!fRun) { fRun = true; fLast = performance.now(); } fRaf = requestAnimationFrame(stillTick); }   // 止まっていたあとの最初のこまは、止まっていた間を数えない
  window.__stage = () => ({ raw: rawP, shown: shownP });   // 確かめるため: スクロールの進みと表示の進み
  if (MANUAL) window.__paceAdvance = ms => { const n = Math.max(1, Math.round(ms / (1000 / 60))); for (let i = 0; i < n; i++) stillTick(fLast + ms / n); return shownP; };
  function stillGo(jump, free) {
    if (!fOn) { fOn = true; fs.set(shownP); fc = shownP; }   // 止めた画像に替わった所(立体のいまの表示の進み)から
    if (jump || free) fc = rawP;
    if (jump) { fs.set(rawP); shownP = rawP; stillScrub(shownP); return; }
    stillKick();
  }
  function onStage() {
    sq = 0; rawP = direct ? 0 : stageP();
    if (direct) rawA = 1;
    if (clOpen && openId && rawP < CL.tags[0]) closeB(false);   // 閉じでひらいたまま、閉じの前(病院の中)へ戻ったら閉じる
    const hb = hero.getBoundingClientRect(); R.classList.toggle('past', hb.top < -2); R.classList.toggle('gone', hb.bottom < 0);
    R.classList.toggle('hdband', hb.top < -2);   // v7: 舞台が外れたら(閉じの言葉が見出しの下へ入り始めたら)、見出しの帯を小さく固定。地はフッターと同じ。舞台の間は帯を出さない
    // 表示の進みをすぐ合わせる: 読み込んだ時点・舞台が画面の外(フッターまで一気に。舞台を抜けて、町が半分より多く上へ出たら)・最初の画面へ一気に戻った(画面の外や、着いた所で追いかけを描かない)
    if (direct) return;  // Regular document scroll, no scene progress linked to it.
    const jump = stageFirst || hb.bottom < hb.height * .5 || (rawP <= .02 && Math.abs(shownP - rawP) > .1), now = performance.now(), free = now < freeTil || (freeQ != null && now < freeEnd);   // キーボードで進めた滑らかなスクロールが着くまでは、外したまま(4 秒まで)
    if (freeQ != null && Math.abs(rawP - freeQ) < .005) freeQ = null;
    if (ctl && ctl.akariTo && akq()) ctl.akariTo(rawA, stageFirst || hb.bottom < hb.height * .5 || rawP > AK_CUT)   /* 舞台の中へ一気に飛んだら、区間の追いかけを描かない(舞台の途中で時刻が替わらないように) */; else shownA = rawA;
    stageFirst = false;
    akSync();
    syncOn();
    if (ctl && stageStill === 'pending' && rawP > .02) { goStill(); return; }
    if (ctl && stageStill !== true) {
      fOn = false; if (fRaf) { cancelAnimationFrame(fRaf); fRaf = 0; }   // 立体が表示の進みを持つ
      if (jump) shownP = rawP;
      ctl.scrubTo(rawP, jump, free);
      // v7(QA C): 低の段の端末は途中で止めた画像に替わることがある。替わった瞬間にひらいた病院の画像が届いていないと、寄せた町の絵が出たままになるので、低の段のときだけ先に読む
      if (ctl.tier === 'low' && rawP > .12 && !shutKey) { const key = R.dataset.tod + (phone() ? '-sp' : '-pc'), D = OPEN_STILL[key]; if (D) { shutKey = key; shutBand = D.band; shutD = D; shutImg.width = D.w; shutImg.height = D.h; shutImg.src = 'town/img/open-' + key + '.webp'; } }
    }
    else if (reduce()) { shownP = rawP; stillScrub(rawP); syncOn(); }   // 動きを減らす設定: 舞台を畳む(追わない)
    else stillGo(jump, free);
    akPoster();   // 止めた画像の寄せ(stillScrub)の後に
  }
  /* キーボードで舞台の中の物に来たとき: 上限の速さを外して、ばねだけで追う(フォーカスした物が見えないまま待たせない) */
  function rush(to) { const t = performance.now(); freeTil = t + 1500; freeQ = to == null ? null : to; freeEnd = t + 4000; onStage(); }   // to: 進める先の進み(滑らかなスクロールがそこへ着くまで外す)
  addEventListener('scroll', () => { if (!sq) sq = requestAnimationFrame(onStage); }, { passive: true });
  addEventListener('resize', () => { if (!sq) sq = requestAnimationFrame(onStage); });
  onStage();   // 読み込んだ時点の位置から(戻るボタンなどで、途中から始まるとき)
  // 札を押すと、町の中のその画面が広がって道具になる(町の入口と同じ)
  for (const c of chips) c.addEventListener('click', e => { const t = TOOLS[c.dataset.sid]; if (t) leap(e, null, t, c.dataset.sid); });
  // キーボードで札に来たら、札が見える所(ひらいた病院ぜんたいの、その道具の階)まで舞台を進める
  for (const c of chips) c.addEventListener('focus', () => {
    const f = FLOORS.find(x => x[0] === c.dataset.sid), to = f ? Math.min(CQ(.06), (f[1] + Math.min(f[2], 1)) / 2) : .5;   // 1F は、病院を出る前(札が消え始める +.15 より前)
    const go = Math.abs(rawP - to) > .08; rush(go ? to : null); if (go) scrollTo({ top: yOf(to), behavior: reduce() ? 'auto' : 'smooth' });
  });
  // キーボードで一覧への入口に来たら、それが見える所(ひらいた病院ぜんたい)まで舞台を進める
  const goA = $('a', insGo);
  if (goA) goA.addEventListener('focus', () => { const go = rawP < .86 || rawP > CQ(.14); rush(go ? CQ(.05) : null); if (go) scrollTo({ top: yOf(CQ(.05)), behavior: reduce() ? 'auto' : 'smooth' }); });   // 下の入口が出る所(1F。.84–.88。病院を出る +.15 より前)まで
  // v7 閉じ: キーボードで道の先・文字リンクに来たら、それが出ている所(+.94)まで舞台を進める。乗せる・Tab で来ると、島の上のその札と建物が明るく
  for (const a of $$('#cls a')) {
    a.addEventListener('focus', () => { if (!direct && !reduce() && !flow && rawP < CL.go[1]) { rush(CQ(.94)); scrollTo({ top: yOf(CQ(.94)), behavior: 'smooth' }); } });
    const id = a.dataset.id; if (!id) continue;
    const on = v => { for (const t of $$('.ctag[data-id="' + id + '"]')) t.classList.toggle('hi', v); if (ctl && ctl.glow) ctl.glow(v ? id : null); };
    a.addEventListener('mouseenter', () => on(true)); a.addEventListener('mouseleave', () => on(false));
    a.addEventListener('focus', () => on(true)); a.addEventListener('blur', () => on(false));
  }
  /* v7 閉じ: 島の建物はどれも押せる(最初の画面と同じく、その建物をひらく。札の付いた3棟も同じ)。島の上の3つの札も、押すとその建物をひらく(最初の画面の見晴らしの札と同じ。外へ行く道は下の3列)。
     押せる範囲は建物の外形(立体なら見晴らしのカメラから、止めた画像なら最初の画面の .hit を閉じの寄せ方で)。44px より小さければ広げる。重なれば、押した所が外形の真ん中に近い方(pickIn。広場・公園の広い面は重み2で後に)。
     言葉・道の先・文字リンク・見出しの帯の上は押せない(文字が先)。Tab には入れない(建物へはパネルの一覧・最初の画面の建物・すべての道具を見る から届く) */
  function clRects() {
    if (reduce()) return null;
    if (ctl && stageStill !== true && clPos) return hitPos;   // 立体: 見晴らしのカメラの外形(onLayout が毎回書く)
    if (!stillFit && shownP >= CL.still && (!ctl || stageStill === true)) stillScrub(shownP);   // 字が届いて寄せ方を測り直すことになったら(パネルをひらくと字が増える)、いまの表示の進みで作り直す
    if (stillFit && shownP >= CL.still) return stillFit.rects;  // 止めた画像・#slow・WebGL なし(表示の進みが閉じに着いてから)
    return null;
  }
  function overText(cx, cy) {
    const inR = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; };
    return inR(hd) || inR(clsTop) || (!flow && inR(clsBot)) || (!phone() && inR(clsCol)) || inR(panel.hidden ? null : panel);
  }
  function clPick(cx, cy, touch) {
    const rs = clRects(); if (!rs || overText(cx, cy)) return null;
    const hr = heroRect(), x = cx - hr.left, y = cy - hr.top;
    return pickIn(rs, x, y, touch ? 18 : 6);
  }
  /* 重なった外形からは、押した所がその外形の真ん中に近いもの(真ん中からの縦横の距離を外形の幅・高さで割った和。小さい方)。広場・公園は広い面なので、その値を2倍にして、ほかと重なれば後に。
     どの外形にも入らなければ、tol 以内の近い建物(広い面は除く)。外形の大きさで比べないのは、小さい建物の外形が隣の建物の真ん中にかかるとき、押した建物と違う建物がひらくため */
  function pickIn(rs, x, y, tol, minW = 44, minH = 44) {
    let best = null, bs = Infinity, near = null, nd = tol;
    for (const id in rs) {
      let [x0, y0, x1, y1] = rs[id];
      if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
      if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { const sc = (Math.abs(x - (x0 + x1) / 2) / (x1 - x0) + Math.abs(y - (y0 + y1) / 2) / (y1 - y0)) * (id === 'plaza' || id === 'park' ? 2 : 1); if (sc < bs) { bs = sc; best = id; } }
      else if (id !== 'plaza' && id !== 'park') { const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); if (d < nd) { nd = d; near = id; } }
    }
    return best || near;
  }
  window.__clRects = () => { const r = clRects(); return r && { on: clOn, rects: r, hero: heroRect().top }; };   // 確かめるため: 閉じの島の建物の押せる範囲(舞台の座標)
  const clFoot = id => ctl && stageStill !== true && clPos ? footPos[id] : stillFit && stillFit.foot[id];
  hero.addEventListener('click', e => {
    if (!clOn || reduce() || e.target.closest('a,button,.panel')) return;
    const id = clPick(e.clientX, e.clientY, e.pointerType !== 'mouse');
    if (!id) { if (clOpen && openId && !overText(e.clientX, e.clientY)) closeB(false); return; }   // 島の外を押したら閉じる(最初の画面と同じ)
    clOpenB(id);
  });
  function clOpenB(id) {   // 閉じで建物をひらく(島の建物を押した・島の上の札を押した)
    if (id === openId) return;
    const fp = clFoot(id); if (fp && !reduce()) { const r = document.createElement('i'); r.className = 'pring'; r.style.left = fp[0].toFixed(1) + 'px'; r.style.top = fp[1].toFixed(1) + 'px'; r.addEventListener('animationend', () => r.remove()); rings.append(r); setTimeout(() => r.remove(), 650); }   // 押した輪(最初の画面と同じ)
    firstTouch(); openB(id, $('#clsH'));
  }
  for (const t of $$('.ctag')) t.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); clOpenB(t.dataset.id); });   // 島の上の札: その建物をひらく
  let clHover = null;
  hero.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !clOn || openId) { if (clHover) { clHover = null; canvas.style.cursor = ''; if (ctl && ctl.glow) ctl.glow(null); } return; }
    const id = clPick(e.clientX, e.clientY, false);
    if (id === clHover) return; clHover = id;
    canvas.style.cursor = id ? 'pointer' : ''; hero.style.cursor = id ? 'pointer' : '';
    if (ctl && ctl.glow) ctl.glow(id);   // 乗せた建物が明るく(道の先に乗せたときと同じ)
  });
  /* 動きを減らす設定: 閉じはふつうの区画(町の止めた画像)。建物の位置は最初の画面の .hit の data-box(画像の %)から */
  $('#clsFig').addEventListener('click', e => {
    if (!reduce() || e.target.closest('a,button')) return;
    const r = $('#clsImg').getBoundingClientRect(); if (!r.width) return;
    const x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100, rs = {};
    for (const [id, a] of hits) rs[id] = a.dataset.box.split(',').map(Number);
    const best = pickIn(rs, x, y, 0, 4400 / r.width, 4400 / r.height);   // 44px より小さければ広げる(画像の %)
    if (best) clOpenB(best);
  });
  // 舞台を過ぎたら、見出しの帯を小さく上に固定。夜は夜の色の帯
  const hdNight = () => R.classList.toggle('hd-night', R.dataset.tod === 'night');
  hdNight(); btnTod.addEventListener('click', hdNight);

  /* 動きを減らす設定(と ?still=1): 舞台を畳み、止めた断面画像を普通の区画に(html.rm)。札3つと階の印は、撮ったときの置き場(画像の %)に最初から */
  const rmin = $('#rminFig'), rminImg = $('#rminImg');
  function rminSet() {
    R.classList.toggle('rm', reduce());
    flowSet();
    if (reduce()) for (const e of [clsTop, clsIdea, clsGo]) { e.style.opacity = ''; e.classList.add('on'); }   // v7: 途中で動きを減らす設定にしたとき、閉じの言葉と出口を透明のまま残さない
    if (!reduce() || !rmin) return;
    const key = R.dataset.tod + (phone() ? '-sp' : '-pc'), D = OPEN_STILL[key];
    rminImg.width = D.w; rminImg.height = D.h; rminImg.src = 'town/img/open-' + key + '.webp';
    rmin.style.setProperty('--gy', D.gy + '%'); rmin.style.setProperty('--rk', (rmin.clientWidth / (phone() ? 393 : 1440)).toFixed(3));
    for (const c of $$('.rmin-chips .tchip', rmin)) { const b = D.band[c.dataset.sid]; if (b) { c.style.left = b[0] + '%'; c.style.top = b[1] + '%'; } }
    $$('.rmin-fl .flm', rmin).forEach((e, i) => { const f = D.fl[i]; if (f) { e.style.left = f[0] + '%'; e.style.top = f[1] + '%'; } });
    // v7 閉じ: 町の止めた画像(最初の画面と同じ。新しい画像はない)と、3つの札(撮ったときの名前の札の置き場)・現在地の点(広場の真ん中)
    const ci = $('#clsImg'); if (ci) { ci.sizes = '(max-width: 920px) calc(100vw - 32px), 560px'; ci.srcset = posterSet(R.dataset.tod); ci.src = posterSrc(R.dataset.tod); }
    for (const t of $$('#clsFig .ctag')) { const a = hits.get(t.dataset.id); if (a) { const [x, y] = a.dataset.tag.split(',').map(Number); t.style.left = x + '%'; t.style.top = y + '%'; } }
    { const a = hits.get('plaza'), d = $('#clsFig .cdot'); if (a && d) { const [x0, y0, x1, y1] = a.dataset.box.split(',').map(Number); d.style.left = (x0 + x1) / 2 + '%'; d.style.top = (y0 + (y1 - y0) * .74) + '%'; } }
    onStage();   // 畳んだ舞台の進みで、言葉と札の状態を合わせ直す(途中の位置から読み込んだとき、前の進みの状態を残さない)
  }
  rminSet();
  if (reduceQ.addEventListener) reduceQ.addEventListener('change', rminSet);
  btnTod.addEventListener('click', () => requestAnimationFrame(rminSet));
  addEventListener('resize', () => { if (reduce()) rminSet(); });

  /* ---------- 立体と入れ替える(読み込みのあと、手が空いたときに) ---------- */
  /* 計測: 長いタスク(50ms 超)。止めた画像から立体へ替わる前後(読み込み開始から、替わって 2 秒後まで)で、スクロールやタップが止まる長さ */
  const swap = { start: 0, live: 0 }, lts = [];
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) lts.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* 使えない環境では測らない */ }
  window.__lt = () => {
    const end = swap.live ? swap.live + 2000 : performance.now(), inSwap = lts.filter(([s0, d]) => s0 + d > swap.start && s0 < end);
    const sum = a => a.reduce((t, [, d]) => t + d, 0);
    return { count: lts.length, total: sum(lts), max: Math.max(0, ...lts.map(([, d]) => d)), swapStart: Math.round(swap.start), swapLive: Math.round(swap.live), swapCount: inSwap.length, swapTotal: sum(inSwap), swapMax: Math.max(0, ...inSwap.map(([, d]) => d)) };
  };
  /* 止めた画像がそのまま残るとき: sizes を実際の幅にして、画素の細かい端末では大きい方(1600w)を選ばせる。立体に替わる人は小さい画像のまま */
  function stillSharp() { if (save) return; const w = Math.round(still.getBoundingClientRect().width); if (w > 0) poster.sizes = w + 'px'; }
  function hasWebGL() { try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch (e) { return false; } }
  function upgrade() {
    if (reduce() || save || !hasWebGL() || Q.get('static') === '1') { akDrop(); stillSharp(); return; }
    const t0 = performance.now(); swap.start = t0;
    const mod = () => Q.get('stub') === '1' ? import('./interiors-stub.js') : import('./interiors.js').then(m => { if (typeof m.buildInterior !== 'function') throw new Error('no buildInterior'); return m; }).catch(() => import('./interiors-stub.js'));   // 立体の側が、手が空いたとき(か、最初に押されたとき)に読む
    import('./live.js').then(async L => {
      const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8, saved = store.get('bridge-hiraku-q');
      let quality = Q.get('q') || saved || (phone() ? 'mid' : 'high');
      if (!Q.get('q') && quality === 'high' && (mem <= 4 || cores <= 4)) quality = 'mid';
      if (!Q.get('q') && (mem <= 2 || cores <= 2)) quality = 'low';
      ctl = await L.live({
        canvas, box: still, tod: TODS.indexOf(R.dataset.tod), mod, reduce, quality, svh: svhH,
        akari: akq() ? () => rawA : null,   // 灯りが渡る区間(舞台の手前)。いまの進みを返す
        safe() {
          const w = canvas.clientWidth, h = Math.min(canvas.clientHeight, innerHeight);   // 絵は帯が畳まれたときの高さで描くので、いま見えている高さまでを使う(下のシートの上に建物を)
          if (phone()) return { l: 10, t: Math.round(hd.getBoundingClientRect().bottom) + 10, r: w - 10, b: h - Math.round(innerHeight * .45) - 6 };   // 上はヘッダー(帯)の下端から 10px
          const pw = Math.min(400, Math.max(340, innerWidth * .34)) + 48;
          return { l: 40, t: 90, r: w - pw - 16, b: h - 36 };
        },
        onHover(id) { if (busy()) return; hoverId = id; if (openId) return; if (id) showTag(id, true, true); else showTag(null); },   // 乗せただけでは誘いを止めない
        onPress(id) { if (busy()) return; firstTouch(); ringAt(id); },   // 舞台の上(低性能の端末で止めた絵を寄せているときも)では、立体は押さない(閉じの建物はページの側で受ける)
        onQuality(q) { store.set('bridge-hiraku-q', q); },
        onTod(x) { R.classList.add('skylive'); skyMix(x); akSky(x); },
        onPick(id) { if (busy()) return; firstTouch(); if (id === openId) { if (findNow()) { clearFind(); applyFind(); } return; } openB(id, hits.get(id)); },
        onEmpty() { if (!openId || busy()) return; if (findNow()) { clearFind(); applyFind(); } else closeB(false); },   // 寄っているときは、まず建物ぜんたいに戻る
        onStation(sid, how) {
          if (!openId) return;
          if (how === 'tap' && sid) { pinSid = sid; applyFind(); revealRow(sid); return; }
          if (pinSid) return;   // 入口をひらいている間は、中の物に乗せても印を動かさない
          if (sid) { markRow(sid); if (!findNow()) showSTag(sid); } else { markRow(findNow() || defSid); showSTag(null); }
        },
        onFlick(d) { if (openId) step(d); },   // 町の上の横のはじき(指)
        onLayout(L2) {
          if (akq() && L2.ak != null) { shownA = L2.ak; akSync(); }
          if (ctl && !fOn && stageStill !== true) { shownP = L2.scrub ? L2.scrub.p : 0; syncOn(); }   // 立体の表示の進み(ばねと上限の速さを通したもの)。止めた画像の側が持っている間は、そちらの値
          const hr = heroRect(), cr = canvas.getBoundingClientRect(), still3 = stageStill === true, ox = still3 ? 0 : cr.left - hr.left, oy = still3 ? 0 : cr.top - hr.top;   // 立体を止めた舞台では、絵(canvas)を CSS で寄せているので、寄せる前の位置(舞台いっぱい)から
          for (const [id, a] of hits) { const p = L2.b[id]; if (!p) continue; tagPos[id] = [ox + p.tag[0], oy + p.tag[1]]; footPos[id] = [ox + p.foot[0], oy + p.foot[1]]; if (p.r) hitPos[id] = [ox + p.r[0], oy + p.r[1], ox + p.r[2], oy + p.r[3]]; if (p.nudge) nudgePos = [ox + p.nudge[0], oy + p.nudge[1]]; placeHit(a, ox + p.c[0], oy + p.c[1], 64, 64); }
          clPos = null; if (L2.cl) { clPos = {}; for (const k in L2.cl) clPos[k] = [ox + L2.cl[k][0], oy + L2.cl[k][1]]; }   // v7 閉じ: 3つの札と現在地の点(立体から)
          placeNudge(); placeOv();
          if (tagFor) { const [x, y] = tagXY(tagPos[tagFor], 64); tagB.style.left = x.toFixed(1) + 'px'; tagB.style.top = y.toFixed(1) + 'px'; }
          ovPos = {}; if (L2.ov) for (const id in L2.ov) ovPos[id] = [ox + L2.ov[id][0], oy + L2.ov[id][1]];   // 見晴らしの札の位置(町の側から)
          sPos = {}; for (const s of L2.st) sPos[s.id] = { x: ox + s.x, y: oy + s.y - 14, label: s.label };
          if (sTagFor) showSTag(sTagFor);
          if (L2.scrub) { chipPos = {}; for (const s of L2.st) if (s.band) chipPos[s.id] = { x: ox + s.band[0], y: oy + s.band[1] }; }   // 案A: 道具の札は、物の真上の、その階の天井の切り口
          overlays(L2.scrub ? L2.scrub.p : shownP, L2.scrub ? L2.scrub.sid : undefined, L2.scrub || null, hr, cr);   // 立体に替わった直後(まだ寄っていないこま)・立体を止めた舞台では、いまの表示の進みの言葉のまま
        },
        scrubSafe() {   // 案A: 寄った病院を置く範囲(上は「病院の中」の見出しと一文、下は一覧への入口を避ける)。下は帯が出ているときの画面(svh)の中に(帯が畳まれると、広場が下に少し多く見えるだけで、病院は動かない)
          const w = canvas.clientWidth, h = Math.min(canvas.clientHeight, svhH());
          if (phone()) return { l: 16, t: Math.max(110, Math.ceil(ins.getBoundingClientRect().bottom - heroRect().top)), r: w - 16, b: h - 86 };   // 上は「病院の中」と一文の下端(いちばん長い一行が折り返した高さ。言葉の格子の高さ)、左右は 16px
          return { l: 40, t: 150, r: w - 40, b: h - 92 };
        },
        closeSafe,   // v7 閉じ: 見晴らしの島を置く範囲
        onScrubEnd() { chipPos = {}; clPos = null; if (fOn) stillScrub(shownP); else overlays(0); },   // 止めた画像に替わって立体の舞台を降りたときは、止めた画像の表示の進みのまま
        onOpened() {},
        onArrive(id) { if (id === 'plaza' && openId === 'plaza') ovTags(true); },   // カメラが見晴らしに着いてから、名前の札(遅い端末でも、カメラより先に出さない)
        onClosed() {},
        onFrame() { if (PERF) PERF.frame(); },
        onSlow() { goStill(); }
      });
      window.__ctl = ctl; window.__t3 = Math.round(performance.now() - t0); swap.live = performance.now();
      // 描く器(WebGL)を失ったら(iOS の記憶域の不足など)、止めた画像に戻る(町は止めた絵、舞台は寄せてから、ひらいた病院の止めた画像へ)
      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        const c = ctl; ctl = null; window.__ctl = null; stageStill = false; akDrop();
        try { c.setPaused(true); } catch (err) { /* そのまま */ }
        canvas.style.transform = ''; R.classList.remove('live', 'stage-still'); stillSharp(); onStage();
      }, { once: true });
      if (paused) ctl.setPaused(true);
      // 止めた画像のうちにひらいていた建物(戻ってきたときのハッシュも)は、飛ばずに、その姿から立体にする
      if (!clOpen && !directoryVisit) for (const f of $$('.pent .pshot', pTools)) { f.parentNode.classList.remove('shot'); f.remove(); }   // 写しの元は、町の中の画面ひとつに
      if (openId && !clOpen && !directoryVisit) { pStill.hidden = true; await ctl.restore(openId, openId === 'plaza' ? null : pinSid); if (openId) { applyFind(); if (openId === 'plaza') ovTags(true); revealRow(pinSid); } }
      // 寄っている途中で立体に替わったら、いまの進みの姿から。止めた画像は、立体がその姿を描いてから外す(最初の画面の言葉や閉じた病院が、1こま出ないように)
      const unshut = () => { poster.style.opacity = ''; if (!R.classList.contains('akp')) poster.style.transform = ''; R.classList.remove('shut-on'); };
      fOn = false; if (fRaf) { cancelAnimationFrame(fRaf); fRaf = 0; }   // ここからは立体が表示の進みを持つ(#slow なら goStill で止めた画像の側へ戻す)
      if (rawP > .02 && stageStill === 'pending') { poster.style.opacity = ''; poster.style.transform = ''; goStill(); }   // 舞台を止めた画像で見せる指定(#slow)なら、立体の舞台には入らない
      else if (rawP > .02 || shownP > .02) { ctl.scrubTo(shownP, true); ctl.scrubTo(rawP); requestAnimationFrame(() => requestAnimationFrame(unshut)); } else unshut();   // 止めた画像の表示の進みの所から(追いかけの途中なら、そのまま続ける)
      requestAnimationFrame(() => { R.classList.add('live'); akPoster(true); dispatchEvent(new Event('hiraku:live')); });
    }).catch(err => { console.warn(err); akDrop(); stillSharp(); onStage(); });
  }
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 300));
  if (document.readyState === 'complete') idle(upgrade); else addEventListener('load', () => idle(upgrade));

  /* 戻ってきたとき(#town/建物/道具): その建物をひらき、その道具の入口をひらいた状態から(止めた画像のうちは瞬時に。立体は替わるときに飛ばずに合わせる)。
     同じページの中の #town/… のリンクと、アドレスの書き換え(hashchange)にも応える */
  function hashState() {
    const m = /^#town\/([a-z]+)(?:\/([a-z0-9-]+))?$/.exec(location.hash); if (!m || !BY_ID[m[1]]) return null;
    return { id: m[1], sid: m[1] !== 'plaza' && m[2] && BY_ID[m[1]].tools.includes(m[2]) ? m[2] : null };
  }
  function fromHash(boot) {
    const st = hashState();
    if (!st) { if (!boot && !location.hash && openId) closeB(false); return; }   // #main などは、そのまま(ページの中を移るだけ)
    firstTouch();
    if (busy() && !clOn && !openId) return;   // 病院の中を進んでいる途中(閉じの前)では、ひらかない
    if (st.id !== openId) openB(st.id, null, boot ? { now: true } : {});
    if (st.sid !== pinSid) { clearFind(); pinSid = st.sid; applyFind(); if (st.sid) revealRow(st.sid); }
  }
  fromHash(true);
  addEventListener('hashchange', () => fromHash(false));

  /* ---------- 計測の道具(?perf=1): 開閉のフレーム時間・入力から最初の描画まで・開閉を繰り返したときの記憶域 ----------
     立体が1枚描くたびに時刻を記録する(onFrame)。入力は、指・キーを押した時刻(event.timeStamp)から、次の1枚を描き終えるまで(画面に出るのは次の垂直同期) */
  function perfTools() {
    const P = { frames: [], inputs: [], marks: [], pend: null };
    const note = e => { if (P.pend == null) P.pend = e.timeStamp; };
    addEventListener('pointerdown', note, true); addEventListener('keydown', note, true);
    P.frame = () => { const now = performance.now(); P.frames.push(now); if (P.frames.length > 30000) P.frames.splice(0, 15000); if (P.pend != null) { P.inputs.push(Math.round(now - P.pend)); P.pend = null; } };
    P.mark = (k, id) => P.marks.push({ k, id, t: performance.now() });
    const stat = a => { const s = a.slice().sort((x, y) => x - y), q = f => s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * f))] * 10) / 10 : 0; return { n: s.length, med: q(.5), p95: q(.95), max: q(1), over50: s.filter(v => v > 50).length }; };
    const gaps = (t0, t1) => { const f = P.frames.filter(t => t >= t0 && t <= t1), g = []; for (let i = 1; i < f.length; i++) g.push(f[i] - f[i - 1]); return g; };
    P.report = (win = 1600) => ({ tier: ctl && ctl.tier, open: stat(P.marks.filter(m => m.k === 'open').flatMap(m => gaps(m.t, m.t + win))), close: stat(P.marks.filter(m => m.k === 'close').flatMap(m => gaps(m.t, m.t + win))), input: stat(P.inputs), each: P.marks.map(m => ({ k: m.k, id: m.id, ...stat(gaps(m.t, m.t + win)) })) });
    P.mem = () => { const r = ctl && ctl.renderer, m = performance.memory; return { heapMB: m ? Math.round(m.usedJSHeapSize / 104857.6) / 10 : null, geo: r ? r.info.memory.geometries : null, tex: r ? r.info.memory.textures : null, prog: r && r.info.programs ? r.info.programs.length : null }; };
    P.cycle = async (n = 24, gap = [1800, 1300]) => {   // 建物を順に開いて閉じる(n 回)。8 回ごとに記憶域を記録
      const wait = ms => new Promise(r => setTimeout(r, ms)), out = [{ i: 0, ...P.mem() }];
      for (let i = 0; i < n; i++) { openB(RING[i % RING.length], null, { focus: false }); await wait(gap[0]); closeB(false); await wait(gap[1]); if ((i + 1) % 8 === 0) out.push({ i: i + 1, ...P.mem() }); }
      return out;
    };
    /* 画面の表示(社長の iPhone で見るため): 左下に小さく。直近のこまの間隔と手番の時間、50ms を超えたこまの数、品質の段・画素比・描く量。押すと数え直す */
    const hud = document.createElement('div'); hud.className = 'perf-hud'; hud.setAttribute('aria-hidden', 'true'); document.body.append(hud);
    hud.addEventListener('click', () => { if (ctl && ctl.perfReset) ctl.perfReset(); });
    setInterval(() => {
      if (!ctl || !ctl.perfStats) { hud.textContent = '計測: 立体に替わるのを待っています'; return; }
      const r = ctl.perfStats();
      hud.textContent = `こまの間隔 中央 ${r.gapMed}ms・95% ${r.gapP95}ms(50ms超 ${r.over50}/${Math.min(r.n, 240)})\n手番 中央 ${r.jsMed}ms・95% ${r.jsP95}ms\n段 ${r.tier}・画素比 ${r.dpr}・${Math.round(r.px / 1e4)}万画素・描く ${r.calls}回・${Math.round(r.tris / 1e3)}千三角形${r.scrub ? '・舞台' : ''}`;
    }, 500);
    window.__perf = P;
    return P;
  }
}
