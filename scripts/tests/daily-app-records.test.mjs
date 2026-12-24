// キャリアログ(daily-app/)の記録が、2つのタブ・保存の失敗・バックアップの取り込みで黙って消えないか。ブラウザは要らない。
// 公開する本体から保存の道具(mobile/lib を入れたモジュール)だけを取り出し、仮の保存場所の上で動かす。
// 同じソースが iOS・Android のアプリでも動くので、別のタブの知らせがなく、読み書きに時間がかかる環境でも見る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { build } from '../../mobile/scripts/patch-web-build.mjs';

const { entry } = build();
const source = readFileSync(new URL(`../../daily-app/_expo/static/js/web/${entry}`, import.meta.url), 'utf8');
const ID = { store: 892, data: 890, modules: 891, prefs: 847, credits: 878, cosmetics: 877, progress: 882, vocabdeck: 1039, wordbank: 895 };
const REAL = [881, 883, 891, 893, 894, 896, ...Object.values(ID)]; // 本体のまま動かすもの。React・知らせ・保存場所(39・164・1150)は仮のもの
const text = (id) => {
  const end = new RegExp(`\\},${id},\\[[\\d,]*\\]\\);`).exec(source);
  return source.slice(source.lastIndexOf('\n__d(function', end.index) + 1, end.index + end[0].length);
};
const script = new vm.Script([...new Set(REAL)].map(text).join('\n'));

/**
 * 端末の保存場所。タブどうしで共有し、書き込みを失敗させられる(full は全部か1つの鍵、room は入る文字数の上限)。
 * late は、別のタブの書き込みが遅れて届くブラウザー(WebKit の StorageAreaMap と同じ動き)。
 * タブごとに写しを持ち、書き込みは自分の写しに先に入り、late ミリ秒あとに保存先とほかのタブへ届く。自分の書き込みが届くまで、ほかのタブの変更は写しに入れない。
 */
function device({ events = true, slow = false, late = 0 } = {}) {
  const store = new Map();
  const tabs = [];
  const d = { store, full: false, room: Infinity, said: [], json: (k) => JSON.parse(store.get(`bridge-daily:${k}`) ?? 'null') };
  const size = () => [...store].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const fails = (k, v) => (d.full === true || `bridge-daily:${d.full}` === k || size() - (store.get(k)?.length ?? 0) + v.length > d.room) && Object.assign(new Error(`Setting the value of '${k}' exceeded the quota.`), { name: 'QuotaExceededError' });
  d.tab = () => {
    const heard = [], mine = new Map(), sending = new Map();
    const hear = (key) => {
      if (!sending.get(key)) mine.delete(key);
      if (events) heard.forEach(([type, fn]) => type === 'storage' && fn({ key }));
    };
    const read = (k) => { if (late && !mine.has(k)) mine.set(k, store.get(k) ?? null); return late ? mine.get(k) : store.get(k) ?? null; };
    const arrive = (k, v) => { if (v === null) store.delete(k); else store.set(k, v); tabs.forEach((t) => t !== hear && t(k)); };
    const write = (k, v) => {
      if (!late) return arrive(k, v);
      mine.set(k, v); sending.set(k, (sending.get(k) ?? 0) + 1);
      setTimeout(() => { arrive(k, v); sending.set(k, sending.get(k) - 1); }, late);
    };
    const wait = () => (slow ? new Promise((r) => setTimeout(r, Math.random() * 3)) : undefined);
    const storage = {
      getItem: async (k) => { await wait(); if (d.blocked) throw new Error('blocked'); return read(k); },
      setItem: async (k, v) => { await wait(); const e = d.blocked ? new Error('blocked') : fails(k, v); if (e) throw e; write(k, v); },
      removeItem: async (k) => { await wait(); write(k, null); },
    };
    const defs = new Map([
      [39, { exports: { useSyncExternalStore: (_, get) => get() } }],
      [164, { exports: { default: { alert: (title, message, buttons) => d.said.push({ title, message, buttons }) } } }],
      [1150, { exports: { default: storage } }],
    ]);
    const window = events ? { addEventListener: (type, fn) => heard.push([type, fn]) } : {}; // React Native の window には addEventListener がない
    script.runInNewContext({ __d: (make, id, deps) => defs.set(id, { make, deps }), window, console });
    const load = (id) => {
      const m = defs.get(id);
      if (!m.exports) { m.exports = {}; m.make(null, load, null, null, m, m.exports, m.deps); }
      return m.exports;
    };
    tabs.push(hear);
    const t = Object.fromEntries(Object.entries(ID).map(([name, id]) => [name, load(id)]));
    t.lists = [t.data.workLogs, t.data.quickMemos, t.data.tasks, t.data.reflections, t.data.careerOutputs, t.data.langCards, t.data.logInsights, t.data.assetCandidates, ...t.modules.MODULES.map((m) => t.modules.moduleCollection(m.key))];
    return t;
  };
  return d;
}
const idle = () => new Promise((r) => setTimeout(r, 60));
const DAY = '2026-01-01';
const rec = (id, x) => ({ id, date: DAY, title: id, content: id, logId: id, tags: [], ...x });
const plain = (v) => JSON.parse(JSON.stringify(v)); // vm の中で作った値を、比べられる形にする
const PLACES = { 'ブラウザのタブ': {}, '知らせの届かないタブ': { events: false }, '別のタブの書き込みが遅れて届くタブ(Safari)': { late: 15 }, 'アプリ(知らせがなく、読み書きに時間がかかる)': { events: false, slow: true } };

for (const [place, how] of Object.entries(PLACES)) {
  const switched = () => how.late && idle(); // 人がタブを替える間。遅れて届くブラウザーでも、この間に届く。間のない書き込みは mobile/README.md「わかっている限界」
  test(`19 種類の一覧: 2つのタブの追加・変更・削除が全部残る — ${place}`, async () => {
    const d = device(how);
    const [a, b] = [d.tab(), d.tab()];
    assert.equal(a.lists.length, 19);
    for (const [i, c] of a.lists.entries()) {
      await c.load(); // 画面が開いているのと同じ状態
      for (const id of ['消す', '直す', '残す']) await c.upsert(rec(id));
      await switched();
      await b.lists[i].load(); // b は 3 件を読んだところ
      await Promise.all([c.remove('消す'), c.upsert({ id: '直す', note: 'A' }), c.upsert(rec('A が足した'))]);
      await switched();
      await Promise.all([b.lists[i].upsert(rec('B が足した')), b.lists[i].upsert({ id: '残す', note: 'B' })]);
      await idle();
      const saved = JSON.parse(d.store.get(c.key));
      assert.deepEqual(saved.map((x) => x.id + (x.note ?? '')).sort(), ['A が足した', 'B が足した', '残すB', '直すA'], c.key);
      assert.deepEqual(plain(b.lists[i].getSnapshot()), saved, `${c.key}: 画面の中身が保存とちがう`);
      if (how.events !== false) assert.deepEqual(plain(c.getSnapshot()), saved, `${c.key}: 別のタブの画面に出ていない`);
    }
  });

  test(`コイン・設定・成長・きせかえ・学習・単語も、2つのタブの変更が合わさる — ${place}`, async () => {
    const d = device(how);
    const [a, b] = [d.tab(), d.tab()];
    const did = async (work) => { const r = await work; await switched(); return r; };
    for (const t of [a, b]) await Promise.all([t.credits.credits, t.prefs.prefs, t.progress.progress, t.cosmetics.cosmetics, t.vocabdeck.vocabDeck, t.wordbank.wordbank].map((s) => s.load()));
    await did(a.credits.credits.add(100)); await did(b.credits.credits.add(50)); assert.equal(await did(a.credits.credits.spend(3)), true); await did(b.credits.credits.add(1));
    assert.equal(d.json('coins'), 3 + 100 + 50 - 3 + 1);
    await did(a.prefs.prefs.set({ buddyName: '架空の相棒' })); await did(b.prefs.prefs.set({ accent: 'ai', profession: '架空の職種' }));
    assert.deepEqual([d.json('prefs').buddyName, d.json('prefs').profession], ['架空の相棒', '架空の職種']);
    const coins = d.json('coins');
    await did(a.cosmetics.cosmetics.buy('hat_ribbon')); await did(b.cosmetics.cosmetics.buy('pot_sky')); await did(b.cosmetics.cosmetics.buy('hat_ribbon')); // 3 つめは a が買ったので、払わない
    assert.deepEqual(d.json('cosmetics').owned.slice(-2), ['hat_ribbon', 'pot_sky']);
    assert.equal(d.json('coins'), coins - 25 - 30);
    await did(a.vocabdeck.vocabDeck.review('en', 'make', true)); await did(b.vocabdeck.vocabDeck.review('en', 'take', true)); await did(b.vocabdeck.vocabDeck.review('en', 'make', true));
    assert.deepEqual(Object.entries(d.json('vocabdeck')).map(([k, v]) => k + v.box), ['en:make2', 'en:take1']);
    await did(a.wordbank.wordbank.add('会議')); await did(b.wordbank.wordbank.collectFrom('資料を作った')); await did(a.wordbank.wordbank.remove('会議')); await did(b.wordbank.wordbank.review('資料', true));
    assert.deepEqual(Object.keys(d.json('wordbank').words), ['資料']);
    await did(Promise.all(['log', 'memo'].map((x) => a.progress.progress.recordActivity(x)))); // 続けて呼んでも、両方が入る
    const { xp } = d.json('progress');
    await did(b.progress.progress.recordActivity('log'));
    const p = d.json('progress');
    assert.deepEqual([p.logsCount, p.streak, p.badges.includes('first_log'), p.xp > xp], [2, 1, true, true]);
    assert.deepEqual(d.said, []);
  });
}

test('消した記録に、一部だけの変更が来ても、名前のない記録を作らない。書いたものなら残す', async () => {
  const d = device({ events: false });
  const [a, b] = [d.tab(), d.tab()];
  await a.data.tasks.upsert(rec('t', { status: 'todo' })); await b.data.tasks.load(); await a.data.tasks.remove('t');
  await b.data.tasks.upsert({ id: 't', status: 'done' });
  assert.deepEqual(d.json('tasks'), []);
  await b.data.tasks.upsert(rec('t', { createdAt: `${DAY}T00:00:00.000Z` })); // 「元に戻す」と、開いたままの画面での保存
  assert.deepEqual(d.json('tasks').map((x) => [x.title, x.createdAt]), [['t', `${DAY}T00:00:00.000Z`]]);
});

test('保存できないとき: 理由と次にできることを知らせ、画面の中身を変えない。空きができれば、続けて保存できる', async () => {
  const d = device();
  const { data, prefs, progress, wordbank, vocabdeck, credits, cosmetics } = d.tab();
  await data.workLogs.upsert(rec('前からある'));
  await credits.credits.add(100);
  d.full = true;
  await assert.rejects(data.workLogs.upsert(rec('新しい')));
  assert.equal(d.said.length, 1);
  assert.equal(d.said[0].title, '仕事ログを保存できませんでした');
  for (const s of ['保存場所がいっぱい', 'コピーして控えます', '「バックアップを書き出す」', 'いらない記録を消して']) assert.ok(d.said[0].message.includes(s), s);
  assert.deepEqual(plain(data.workLogs.getSnapshot()).map((x) => x.id), ['前からある']);
  // 記録に付いてくるもの(成長・単語)は知らせない。続けて押す学習は、最初の1回だけ知らせる
  d.said.length = 0;
  await progress.progress.recordActivity('log'); assert.equal(await wordbank.wordbank.collectFrom('会議'), 0);
  assert.equal(d.said.length, 0);
  for (const w of ['make', 'take', 'give']) await assert.rejects(vocabdeck.vocabDeck.review('en', w, true));
  assert.equal(d.said.length, 1);
  // 設定は、保存できなくてもこの画面の間は効く(はじめの画面から先へ進める)
  await assert.rejects(prefs.prefs.set({ onboardingDone: true }));
  assert.equal(prefs.prefs.getSnapshot().onboardingDone, true);
  // きせかえを渡せなければ、コインは減らない
  d.full = 'cosmetics'; const coins = d.json('coins');
  await assert.rejects(cosmetics.cosmetics.buy('hat_ribbon'));
  assert.deepEqual([d.json('coins'), cosmetics.cosmetics.owns('hat_ribbon')], [coins, false]);
  d.full = false;
  await data.workLogs.upsert(rec('新しい'));
  assert.deepEqual(d.json('work_logs').map((x) => x.id), ['新しい', '前からある']);
});

test('保存場所を開けないとき: 空で開き、書くときに知らせる。待たずに呼ばれても、捕まえていない例外にしない', async () => {
  const d = device(); d.blocked = true;
  const { data, prefs } = d.tab();
  const loose = []; const catchIt = (e) => loose.push(e); process.on('unhandledRejection', catchIt);
  await data.loadAll(); await prefs.prefs.load();
  assert.deepEqual([data.tasks.getSnapshot().length, prefs.prefs.isLoaded()], [0, true]);
  data.tasks.upsert(rec('t')); prefs.prefs.set({ accent: 'ai' });
  await idle(); process.off('unhandledRejection', catchIt);
  assert.deepEqual(d.said.map((s) => s.title), ['タスクを保存できませんでした', '設定を保存できませんでした']);
  assert.ok(d.said[0].message.includes('保存が止められていることがあります'));
  assert.deepEqual(loose, []);
});

test('読めないデータは、別の名前へ退避してから使い始める。退避もできなければ、書かずに残す', async () => {
  const d = device();
  d.store.set('bridge-daily:tasks', '[{"id":"t1",こわれた');
  const { data } = d.tab();
  await data.tasks.load();
  assert.equal(d.said[0].title, '保存されていたデータを読めませんでした');
  await data.tasks.upsert(rec('t2'));
  assert.deepEqual([d.store.get('bridge-daily:tasks:broken'), d.json('tasks').length], ['[{"id":"t1",こわれた', 1]);
  const e = device();
  e.store.set('bridge-daily:tasks', 'こわれた'); e.full = 'tasks:broken';
  const t = e.tab().data.tasks;
  await assert.rejects(t.upsert(rec('t2')));
  assert.equal(e.store.get('bridge-daily:tasks'), 'こわれた');
  assert.ok(e.said.at(-1).message.includes('消さないように保存を止めています'));
  e.full = false; await t.upsert(rec('t2')); // 場所ができれば、退避して再開する
  assert.deepEqual([e.store.get('bridge-daily:tasks:broken'), e.json('tasks').length], ['こわれた', 1]);
});

test('取り込み: 欠けたファイルは断り、件数を見せ、選ばれたときだけ入れ替え、途中で書けなければ戻す', async () => {
  const d = device();
  const { data, modules } = d.tab();
  for (const id of ['l1', 'l2']) await data.workLogs.upsert(rec(id));
  await data.tasks.upsert(rec('t1')); await modules.moduleCollection('strengths').upsert(rec('s1'));
  const file = plain(data.buildExport());
  assert.deepEqual(Object.keys(file).sort(), ['app', 'assetCandidates', 'careerOutputs', 'exportedAt', 'langCards', 'logInsights', 'modules', 'quickMemos', 'reflections', 'tasks', 'version', 'workLogs']);
  await data.workLogs.upsert(rec('l3')); await data.tasks.remove('t1');
  const before = new Map(d.store);
  let done = 0;
  const bring = async (f) => { d.said.length = 0; await data.confirmImport(typeof f === 'string' ? f : JSON.stringify(f), () => { done += 1; }); await idle(); return d.said.at(-1); };
  const { reflections, ...lacking } = file;
  for (const f of [{ app: 'bridge-worklog' }, lacking, { ...file, tasks: {} }, { ...file, workLogs: [{ id: 'x' }] }, { ...file, modules: { strengths: [null] } }, { ...file, app: 'x' }, '{', 'null']) {
    const { title, message } = await bring(f);
    assert.equal(title, '取り込み失敗'); assert.ok(message.includes('いまの記録は変えていません'));
    assert.deepEqual(d.store, before);
  }
  const ask = await bring(file);
  assert.equal(ask.title, 'いまの記録と入れ替えますか');
  assert.deepEqual(ask.message.split('\n').slice(2), ['仕事ログ: いま 3件 → 2件', 'タスク: いま 0件 → 1件', '強み: いま 1件 → 1件']);
  assert.deepEqual([d.store, done], [before, 0]); // 選ぶ前は変えない
  d.full = 'mod_strengths'; ask.buttons[1].onPress(); await idle();
  assert.equal(d.said.at(-1).title, '取り込み失敗');
  assert.deepEqual([d.store, done, data.workLogs.getSnapshot().length], [before, 0, 3]);
  d.full = false; (await bring(file)).buttons[1].onPress(); await idle();
  assert.equal(d.said.at(-1).title, '取り込み完了');
  assert.deepEqual([d.json('work_logs').map((x) => x.id), d.json('tasks').map((x) => x.id), done], [['l2', 'l1'], ['t1'], 1]);
  // ほんとうにいっぱいで、仕事ログが減りメモが増えたところで止まっても、順に戻せる
  const long = (id, n) => rec(id, { content: 'あ'.repeat(n) });
  await data.workLogs.upsert(long('長いログ', 5000));
  const full = new Map(d.store);
  d.room = [...full].reduce((n, [k, v]) => n + k.length + v.length, 0) + 100;
  (await bring({ ...file, workLogs: [], quickMemos: [long('長いメモ', 4800)], tasks: [long('長いタスク', 3000)] })).buttons[1].onPress(); await idle();
  assert.equal(d.said.at(-1).title, '取り込み失敗');
  assert.ok(d.said.at(-1).message.includes('いまの記録は変えていません'), d.said.at(-1).message);
  assert.deepEqual(d.store, full);
  d.room = Infinity;
  // 版を重ねて増えた項目がない、古いファイルも読める
  const { langCards, logInsights, assetCandidates, modules: m, ...old } = file;
  assert.equal((await bring(old)).title, 'いまの記録と入れ替えますか');
});
