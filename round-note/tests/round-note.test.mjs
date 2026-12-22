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
  s.addFacility({ name: 'A' });
  assert.match(s.problem, /保存できません/);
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
  assert.match(text, /展開: 北町整形クリニック 実施中、南口訪問看護ステーション 検討中/);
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
