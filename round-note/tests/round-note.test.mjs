// 本部長の巡回手帖の回帰テスト。node --test round-note/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RN = require('../app/logic.js');
const createStore = require('../app/store.js');

const TODAY = '2026-12-22';
const NOW = () => new Date(2026, 11, 22, 10, 0, 0);
function memory(init = {}, { full = false } = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (full) throw new Error('quota'); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    map: m,
  };
}
// 改修前の版が書いていた形(v: 1)
const V1 = JSON.stringify({
  v: 1,
  facilities: [{ id: 'f_abc', name: '旧の施設', leader: '田中', kind: 'クリニック', createdAt: '2026-11-01T01:00:00.000Z' }],
  items: [
    { id: 'i_1', facilityId: 'f_abc', type: 'task', text: '予約枠を見直す', owner: 'hq', due: '2026-12-01', done: false, createdAt: '2026-11-01T01:00:00.000Z' },
    { id: 'i_2', facilityId: 'f_abc', type: 'task', text: '面談', owner: 'site', due: null, done: true, doneAt: '2026-12-10T01:00:00.000Z', createdAt: '2026-11-01T01:00:00.000Z' },
    { id: 'i_3', facilityId: 'f_abc', type: 'note', text: '掲示が古い', createdAt: '2026-12-01T01:00:00.000Z' },
  ],
});

test('v1 の保存データをそのまま読み、キーを変えずに控えを残す', () => {
  const mem = memory({ 'round-note:v1': V1 });
  const s = createStore(mem, NOW);
  assert.equal(s.problem, '');
  assert.equal(s.data.facilities[0].name, '旧の施設');
  assert.equal(s.data.items.length, 3);
  assert.equal(mem.getItem('round-note:v1'), V1, '読むだけでは書き換えない');
  s.addItem({ facilityId: 'f_abc', type: 'note', text: '追記' });
  assert.equal(mem.getItem('round-note:v1:v1copy'), V1);
  const saved = JSON.parse(mem.getItem('round-note:v1'));
  assert.equal(saved.v, 2);
  assert.equal(saved.items.length, 4);
});

test('読めない保存内容は退避し、黙って消さない', () => {
  const mem = memory({ 'round-note:v1': '{こわれた' });
  const s = createStore(mem, NOW);
  assert.match(s.problem, /読み取れません/);
  assert.equal(s.brokenCopies()[0].raw, '{こわれた');
  createStore(mem, NOW);
  assert.equal(s.brokenCopies().length, 1, '同じ内容を重ねて退避しない');
});

test('一部だけ読めないときも元の内容を退避する', () => {
  const raw = JSON.stringify({ facilities: [{ id: 'a', name: 'A' }], items: [{ id: 'x', facilityId: 'nai', text: '迷子' }] });
  const s = createStore(memory({ 'round-note:v1': raw }), NOW);
  assert.match(s.problem, /1件/);
  assert.equal(s.brokenCopies()[0].raw, raw);
});

test('保存できないときは注意を出す', () => {
  const s = createStore(memory({}, { full: true }), NOW);
  assert.equal(s.addFacility({ name: 'A' }), null, '保存できないときは成功を返さない');
  assert.match(s.problem, /保存できなかった/);
  assert.equal(s.data.facilities.length, 0, '保存できていないものを画面に残さない');
});

test('メモ1行で記録できる。宿題は担当・期限・優先を持つ', () => {
  const s = createStore(memory(), NOW);
  const f = s.addFacility({ name: 'A' });
  const n = s.addItem({ facilityId: f.id, text: 'ひとこと' });
  assert.equal(n.type, 'note');
  assert.equal(n.date, TODAY);
  const t = s.addItem({ facilityId: f.id, type: 'task', text: 'やる', owner: 'hq', who: '佐藤', due: '2026-12-25', priority: '1', date: '2026-12-15' });
  assert.deepEqual([t.owner, t.who, t.due, t.priority, t.date], ['hq', '佐藤', '2026-12-25', 'high', '2026-12-15']);
  assert.equal(s.addItem({ facilityId: f.id, text: '   ' }), null);
});

test('期限切れ・今週期限・止まっている の区分', () => {
  const task = (id, more) => ({ id, facilityId: 'a', type: 'task', text: id, owner: 'site', done: false, createdAt: '2026-12-01T10:00:00', date: '2026-12-01', ...more });
  const data = { facilities: [{ id: 'a', name: 'A' }], items: [
    task('over', { due: '2026-12-21' }), task('today', { due: TODAY }), task('d7', { due: '2026-12-29' }),
    task('stale', {}), task('moved', { log: [{ date: '2026-12-20', text: '対応中' }] }),
    task('new', { date: TODAY }), task('done', { due: '2026-12-01', done: true }),
  ] };
  const r = RN.followUps(data, TODAY);
  assert.deepEqual(r.overdue.map((i) => i.id), ['over']);
  assert.deepEqual(r.soon.map((i) => i.id), ['today', 'd7']);
  assert.deepEqual(r.stale.map((i) => i.id), ['stale']);
  assert.equal(r.open, 6);
  assert.equal(RN.followUps(data, TODAY, 'hq').open, 0);
});

test('前回の記録と、そこからの変化', () => {
  const data = RN.sampleData(TODAY);
  const b = RN.briefing(data, 's_f1', TODAY);
  assert.equal(b.prev, '2026-12-15');
  assert.deepEqual(b.newlyOverdue.map((i) => i.text), ['リハ室の予約枠の見直し案を作る']);
  assert.equal(b.open.length, 2);
  const c = RN.briefing(data, 's_f3', TODAY);
  assert.equal(c.prev, '2026-12-12', '完了を付けただけの日は前回にしない');
  assert.deepEqual(c.done.map((i) => i.text), ['緊急時の連絡先の一覧を更新する']);
});

test('期限の変更は経過に残る', () => {
  const s = createStore(memory(), NOW);
  const f = s.addFacility({ name: 'A' });
  const t = s.addItem({ facilityId: f.id, type: 'task', text: 'やる', due: '2026-12-25' });
  s.updateItem(t.id, { type: 'task', text: 'やる', due: '2027-01-10' });
  assert.match(s.data.items[0].log[0].text, /期限を 12\/25\(金\) から 1\/10\(日\) に変更/);
});

test('報告は期間と拠点で絞り、展開状況を載せる', () => {
  const data = RN.sampleData(TODAY);
  const all = RN.report(data, { from: '2026-11-23', to: TODAY, today: TODAY, facilityIds: null, notes: true });
  assert.equal(all.totals.done, 1);
  assert.equal(all.totals.overdue, 1);
  assert.equal(all.good.length, 1);
  const text = RN.reportText(all, { note: '人員の相談', sample: true });
  assert.match(text, /^※架空の見本データで作成/);
  assert.match(text, /■ 所見・相談\n人員の相談/);
  assert.match(text, /展開: 見本クリニックA 実施中、見本訪問看護C 検討中/);
  // 紙に残る報告: 期間に年が付き、作成日と作成した人、期限切れが拠点の明細より先に出る
  assert.match(text, /^巡回報告 2026\/11\/23\(月\)〜12\/22\(火\)$/m);
  const by = RN.reportText(all, { by: '架空 花子' });
  assert.match(by, /^作成 2026\/12\/22\(火\) 架空 花子$/m);
  assert.equal(all.overdue.length, all.totals.overdue);
  assert.ok(by.indexOf('■ 期限切れの宿題') > 0 && by.indexOf('■ 期限切れの宿題') < by.indexOf('■ 見本クリニックA'));
  assert.match(by, /■ 期限切れの宿題\n・(【優先】)?見本クリニックA: .+・期限 12\/\d+\(.\)、\d+日過ぎ\)/);
  // 年をまたぐ期間は、終わりにも年が付く
  assert.equal(RN.period('2026-12-05', '2027-01-04'), '2026/12/5(土)〜2027/1/4(月)');
  const one = RN.report(data, { from: '2026-12-20', to: TODAY, today: TODAY, facilityIds: ['s_f3'], notes: false });
  assert.equal(one.facilities.length, 1);
  assert.equal(one.sections[0].decisions.length, 0);
  assert.equal(one.sections[0].notes.length, 0);
  assert.equal(one.sections[0].open.length, 1);
});

test('CSV は BOM と CRLF を付け、数式の実行を防ぐ', () => {
  for (const bad of ['=1+1', '+A1', '-2', '@x', '\t=1', ' =cmd', '　＝1']) assert.ok(RN.csvCell(bad).startsWith('"\''), bad);
  assert.equal(RN.csvCell('a"b'), '"a""b"');
  const data = RN.sampleData(TODAY);
  data.items[0].text = '=HYPERLINK("http://example.com")';
  data.items[0].who = '@who';
  const csv = RN.toCSV(data);
  assert.ok(csv.startsWith('\uFEFF"拠点"'));
  assert.ok(csv.includes('"\'=HYPERLINK(""http://example.com"")"'));
  assert.ok(csv.includes('"\'@who"'));
  assert.equal(csv.split('\r\n').length, data.items.length + 2);
});

test('書き出し→読み込み→元に戻す', () => {
  const a = createStore(memory({ 'round-note:v1': V1 }), NOW);
  const json = a.exportJSON();
  const mem = memory();
  const b = createStore(mem, NOW);
  b.addFacility({ name: '上書き前' });
  const res = b.inspect('\uFEFF' + json);
  assert.equal(res.skipped, 0);
  assert.equal(b.replaceAll(res.data), true);
  assert.equal(b.data.items.length, 3);
  assert.equal(b.restoreBefore(), true);
  assert.equal(b.data.facilities[0].name, '上書き前');
  assert.equal(b.restoreBefore(), true);
  assert.equal(b.data.items.length, 3);
});

test('読み込めないファイルは何も変えない', () => {
  const s = createStore(memory(), NOW);
  for (const bad of ['x', '[]', '{"a":1}', '{"facilities":[],"items":[]}']) assert.ok(s.inspect(bad).error, bad);
  const proto = s.inspect('{"facilities":[{"id":"__proto__","name":"x"},{"id":"a\\"><img>","name":"y"},{"id":"ok","name":"z"}],"items":[]}');
  assert.equal(proto.data.facilities.length, 1);
  assert.equal(proto.skipped, 2);
});

test('削除の前に控えを作り、控えられないときは削除しない', () => {
  const s = createStore(memory({ 'round-note:v1': V1 }), NOW);
  assert.equal(s.clearAll(), true);
  assert.equal(s.data.items.length, 0);
  s.restoreBefore();
  assert.equal(s.data.items.length, 3);
  const full = createStore(memory({ 'round-note:v1': V1 }, { full: true }), NOW);
  assert.equal(full.clearAll(), false);
  assert.equal(full.data.items.length, 3);
});

test('見本は自分の記録と混ざらず、消せる', () => {
  const mem = memory({ 'round-note:v1': V1 });
  const s = createStore(mem, NOW);
  assert.equal(s.startSample(), true);
  assert.equal(s.sample, true);
  assert.equal(s.data.facilities.length, 3);
  s.addItem({ facilityId: 's_f1', text: '見本に書く' });
  assert.equal(mem.getItem('round-note:v1'), V1);
  assert.ok(s.inspect(s.exportJSON()).error);
  assert.equal(createStore(mem, NOW).sample, true, '再読み込みしても見本の表示が続く');
  s.endSample();
  assert.equal(s.sample, false);
  assert.equal(s.data.facilities[0].name, '旧の施設');
  assert.equal(mem.getItem('round-note:sample'), null);
});

test('好事例の展開状況', () => {
  const s = createStore(memory(), NOW);
  const a = s.addFacility({ name: 'A' });
  const b = s.addFacility({ name: 'B' });
  const n = s.addItem({ facilityId: a.id, text: '良い工夫' });
  s.toggleGood(n.id);
  s.setSpread(n.id, b.id, 'doing');
  assert.equal(RN.goodPractices(s.data)[0].spread[0].status, 'doing');
  s.setSpread(n.id, b.id, 'none');
  assert.equal(RN.goodPractices(s.data)[0].spread[0].status, 'none');
});

test('削除の取り消しは消した行だけを戻し、あとの記録を消さない', () => {
  const s = createStore(memory(), NOW);
  const f = s.addFacility({ name: 'A' });
  const a = s.addItem({ facilityId: f.id, text: '記録1' });
  s.removeItem(a.id);
  s.addItem({ facilityId: f.id, text: 'あとで書いた' });
  assert.equal(s.undoRemove(), true);
  assert.deepEqual(s.data.items.map((i) => i.text).sort(), ['あとで書いた', '記録1']);
  s.removeFacility(f.id);
  s.addFacility({ name: 'B' });
  assert.equal(s.undoRemove(), true);
  assert.deepEqual(s.data.facilities.map((x) => x.name), ['A', 'B']);
  assert.equal(s.data.items.length, 2);
});

test('控えに戻す前に、日時と消える件数が分かる', () => {
  const s = createStore(memory({ 'round-note:v1': V1 }), NOW);
  s.clearAll();
  const f = s.addFacility({ name: 'B' });
  s.addItem({ facilityId: f.id, text: '新しい' });
  const b = s.beforeInfo();
  assert.deepEqual([b.facilities, b.items, b.lost, b.at], [1, 3, 1, NOW().toISOString()]);
});

test('作成した人の名前は別のキーに残り、完全に削除すると消える', () => {
  const st = memory();
  const store = createStore(st, NOW);
  assert.equal(store.setReportBy('架空 花子'), true);
  assert.equal(createStore(st, NOW).reportBy(), '架空 花子');
  assert.equal(st.getItem('round-note:v1'), null);
  store.startSample();
  assert.equal(store.reportBy(), '');
  store.endSample();
  assert.equal(store.purgeAll(), true);
  assert.equal(createStore(st, NOW).reportBy(), '');
});

test('完全に削除すると控えも退避も残らない', () => {
  const mem = memory({ 'round-note:v1': V1, 'round-note:v1:broken-1': 'x' });
  const s = createStore(mem, NOW);
  s.addItem({ facilityId: 'f_abc', text: 'a' });
  s.removeItem(s.data.items[0].id);
  s.clearAll();
  assert.equal(s.hasCopies(), true);
  assert.equal(s.purgeAll(), true);
  assert.equal(mem.map.size, 0);
});

test('保存できない端末は起動時に分かり、失敗が saveFailed になる', () => {
  const s = createStore(memory({}, { full: true }), NOW);
  assert.match(s.problem, /保存できません/);
  s.addFacility({ name: 'A' });
  assert.equal(s.saveFailed, true);
  assert.equal(createStore(memory(), NOW).saveFailed, false);
});

test('期間後に完了した宿題は、期間末に未完了として残る', () => {
  const data = RN.sampleData(TODAY);
  Object.assign(data.items[0], { done: true, doneAt: '2026-12-05T10:00:00', date: '2026-11-10', createdAt: '2026-11-10T10:00:00' });
  const r = RN.report(data, { from: '2026-11-01', to: '2026-11-30', today: TODAY, facilityIds: ['s_f1'], notes: false });
  assert.equal(r.totals.doneLater, 1);
  assert.equal(r.totals.done, 0);
  const text = RN.reportText(r, {});
  assert.match(text, /期間末に未完了の宿題 1件\(その後完了 1件/);
  assert.match(text, /12\/5\(土\) 完了/);
});

test('所見は月ごと。以前の形の所見は今月分に引き継ぐ', () => {
  const raw = JSON.stringify({ v: 2, facilities: [{ id: 'a', name: 'A' }], items: [], reportNote: '以前の所見' });
  const mem = memory({ 'round-note:v1': raw });
  const s = createStore(mem, NOW);
  assert.equal(s.reportNote('2026-12'), '以前の所見');
  assert.equal(s.reportNote('2027-01'), '');
  s.setReportNote('2027-01', '翌月');
  const again = createStore(mem, NOW);
  assert.equal(again.reportNote('2026-12'), '以前の所見');
  assert.equal(again.reportNote('2027-01'), '翌月');
  assert.equal(again.inspect(again.exportJSON()).data.reportNotes['2027-01'], '翌月');
});

test('見本に実在の人を思わせる姓を使わない', () => {
  assert.doesNotMatch(JSON.stringify(RN.sampleData(TODAY)), /橋本|田中|佐藤|鈴木|山本/);
});

// 途中から保存できなくなる端末
function filling() {
  const mem = memory();
  const set = mem.setItem;
  mem.full = false;
  mem.setItem = (k, v) => { if (mem.full) throw new Error('quota'); set(k, v); };
  return mem;
}
function seeded() {
  const mem = filling();
  const s = createStore(mem, NOW);
  const f = s.addFacility({ name: '一つ目' });
  const g = s.addFacility({ name: '二つ目' });
  const t = s.addItem({ facilityId: f.id, type: 'task', text: '宿題' });
  return { mem, s, f, g, t };
}

test('途中から保存に失敗したら、どの操作も成功を返さず、画面と端末の内容が食い違わない', () => {
  const { mem, s, f, g, t } = seeded();
  const stored = mem.getItem('round-note:v1');
  const shown = JSON.stringify(s.data);
  mem.full = true;
  const results = [
    s.addFacility({ name: 'x' }), s.updateFacility(f.id, { name: 'x' }), s.removeFacility(f.id),
    s.addItem({ facilityId: f.id, type: 'note', text: 'x' }), s.updateItem(t.id, { text: 'x', type: 'task' }),
    s.removeItem(t.id), s.toggleTask(t.id), s.addLog(t.id, 'x'), s.toggleGood(t.id),
    s.setSpread(t.id, g.id, 'doing'), s.clearAll(), s.restoreBefore(),
    s.replaceAll({ facilities: [], items: [], reportNote: '', reportNotes: {} }),
  ];
  assert.deepEqual(results.filter(Boolean), []);
  assert.equal(JSON.stringify(s.data), shown);
  assert.equal(mem.getItem('round-note:v1'), stored);
  assert.equal(s.saveFailed, true);
  mem.full = false;
  assert.ok(s.addItem({ facilityId: f.id, type: 'note', text: 'やり直し' }));
  assert.equal(s.saveFailed, false);
  assert.equal(JSON.parse(mem.getItem('round-note:v1')).items.length, 2);
});

test('削除の控えだけ書けて本体を保存できないとき、戻せる削除が増えない', () => {
  const { mem, s, t } = seeded();
  const set = mem.setItem;
  mem.setItem = (k, v) => { if (k === 'round-note:v1') throw new Error('quota'); set(k, v); };
  assert.equal(s.removeItem(t.id), false);
  assert.equal(s.lastRemoved(), null);
  assert.equal(s.data.items.length, 1);
});

test('保存できなかった所見は、打った文を報告に残す', () => {
  const { mem, s } = seeded();
  mem.full = true;
  assert.equal(s.setReportNote('2026-12', '相談がある'), false);
  assert.equal(s.reportNote('2026-12'), '相談がある');
});

test('報告の文章に拠点の比較が入る', () => {
  const { s } = seeded();
  const r = RN.report(s.data, { from: '2026-12-01', to: TODAY, today: TODAY });
  assert.match(RN.reportText(r, {}), /■ 拠点の比較\n・一つ目: 記録を書いた日 1、完了 0、未完了 1、うち期限切れ 0/);
});

test('保存できなかった所見は、ほかの保存が通るときに一緒に残る', () => {
  const { mem, s, f } = seeded();
  mem.full = true;
  s.setReportNote('2026-12', '相談がある');
  mem.full = false;
  assert.ok(s.addItem({ facilityId: f.id, type: 'note', text: '別の記録' }));
  assert.equal(createStore(mem, NOW).reportNote('2026-12'), '相談がある');
});

test('旧版が本体を書き直しても、所見は消えない', () => {
  const { mem, s } = seeded();
  s.setReportNote('2026-12', '相談がある');
  const cur = JSON.parse(mem.getItem('round-note:v1'));
  mem.setItem('round-note:v1', JSON.stringify({ v: 1, facilities: cur.facilities, items: cur.items }));
  assert.equal(createStore(mem, NOW).reportNote('2026-12'), '相談がある');
  assert.match(s.exportJSON(), /相談がある/);
  assert.equal(s.purgeAll(), true);
  assert.equal(mem.getItem('round-note:v1:notes'), null);
});

test('過去の期間の比較は、期間末の未完了とその後の完了を分けて書く', () => {
  const { s, t } = seeded();
  s.updateItem(t.id, { type: 'task', text: '宿題', date: '2026-11-10' });
  s.toggleTask(t.id);
  const r = RN.report(s.data, { from: '2026-11-01', to: '2026-11-30', today: TODAY });
  assert.match(RN.reportText(r, {}), /期間末に未完了 1\(その後完了 1\)/);
});

// 同じ端末を2つのタブで開く。片方だけ書き込みが失敗する
function twoTabs() {
  const { mem } = seeded();
  const tab = () => {
    const state = { full: false };
    const storage = {
      getItem: (k) => mem.getItem(k), removeItem: (k) => mem.removeItem(k), key: (i) => mem.key(i),
      get length() { return mem.length; },
      setItem: (k, v) => { if (state.full) throw new Error('quota'); mem.setItem(k, v); },
    };
    return Object.assign(state, { store: createStore(storage, NOW) });
  };
  return { mem, a: tab(), b: tab() };
}

for (const reloaded of [true, false]) {
  test(`2タブ: Aの失敗→Bの保存→Aの回復で、所見は両方残る(読み直し${reloaded ? 'あり' : 'なし'})`, () => {
    const { mem, a, b } = twoTabs();
    a.full = true;
    a.store.setReportNote('2026-12', 'Aの所見');
    b.store.reload();
    b.store.setReportNote('2026-12', 'Bの所見');
    if (reloaded) a.store.reload();
    a.full = false;
    assert.equal(a.store.setReportNote('2026-12', 'Aの所見、続き'), true);
    assert.equal(createStore(mem, NOW).reportNote('2026-12'), 'Bの所見\nAの所見、続き');
    assert.equal(a.store.reportNote('2026-12'), 'Bの所見\nAの所見、続き');
    assert.equal(a.store.mergedNote, '2026-12');
  });
}

test('2タブ: Bが変えていなければ、Aの回復でつながない', () => {
  const { mem, a, b } = twoTabs();
  a.store.setReportNote('2026-12', '元の文');
  a.full = true;
  a.store.setReportNote('2026-12', '直した文');
  b.store.reload();
  b.store.addItem({ facilityId: b.store.data.facilities[0].id, type: 'note', text: 'Bの記録' });
  a.store.reload();
  a.full = false;
  a.store.addItem({ facilityId: a.store.data.facilities[0].id, type: 'note', text: 'Aの記録' });
  const s = createStore(mem, NOW);
  assert.equal(s.reportNote('2026-12'), '直した文');
  assert.equal(s.data.items.length, 3);
  assert.equal(a.store.mergedNote, '');
});

test('読み込みと控え戻しが通っても、未保存の所見は捨てない', () => {
  for (const op of ['replaceAll', 'restoreBefore']) {
    const { mem, s } = seeded();
    s.setReportNote('2026-12', '保存済み');
    s.clearAll();
    s.restoreBefore();
    s.clearAll();
    mem.full = true;
    s.setReportNote('2026-12', '未保存');
    mem.full = false;
    const next = { facilities: [], items: [], reportNote: '', reportNotes: { '2026-12': '読み込んだ所見' } };
    assert.equal(op === 'replaceAll' ? s.replaceAll(next) : s.restoreBefore(), true);
    assert.match(createStore(mem, NOW).reportNote('2026-12'), /未保存/, op);
  }
});

test('壊れた所見は知らせ、退避は1回だけ', () => {
  for (const raw of ['{こわれた', '5']) {
    const mem = memory({ 'round-note:v1:notes': raw });
    const s = createStore(mem, NOW);
    assert.match(s.problem, /所見を読み取れません/);
    createStore(mem, NOW);
    assert.equal(s.brokenCopies().length, 1);
  }
});

test('読み込みに失敗したら、記録も、前からあった控えも、そのまま残る', () => {
  const mem = memory(), s = createStore(mem, NOW);
  s.addFacility({ name: '前の施設' }); assert.equal(s.clearAll(), true);          // 控え = 前の施設
  s.addFacility({ name: 'いまの施設' });
  const kept = new Map(mem.map), set = mem.setItem;
  mem.setItem = (k, v) => { if (String(v).includes('大きいファイル')) throw new Error('quota'); set(k, v); };
  const next = s.inspect(JSON.stringify({ app: 'round-note', v: 2, facilities: [{ id: 'f_x', name: '大きいファイル', createdAt: '2026-12-01T00:00:00.000Z' }], items: [] }));
  assert.equal(s.replaceAll(next.data), false);
  assert.deepEqual(new Map(mem.map), kept);
  assert.equal(s.restoreBefore(), true);
  assert.deepEqual(s.data.facilities.map((f) => f.name), ['前の施設']);
});
