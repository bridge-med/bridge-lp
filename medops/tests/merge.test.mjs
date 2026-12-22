/* 二つのタブの表の合わせ方を総当たりで確かめる。 node --test medops/tests/merge.test.mjs
   画面と同じ writeSheet を、書き込みを失敗させられる保存先で動かす。
   軸: A の操作(なし・追加・削除・編集・別の行の編集・並べ替え) × B の操作(同じ6つ)
       × B の書き込み(成功・失敗のまま・失敗してから回復) × 順(A が先・B が先) × A が何回に分けて書くか(1・3) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseState, writeSheet, emptyState, toText } from '../assets/sheet-core.mjs';

const KEY = 'k';
const defs = [{ id: 'x', cols: [{ k: 'a' }, { k: 'b' }], rows: 0, seeds: [{ a: '行1' }, { a: '行2' }, { a: '行3' }] }];

const makeStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const failing = (s) => ({ ...s, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('full'); } });
const open = (store) => ({ state: parseState(store.getItem(KEY)).state, last: store.getItem(KEY), notes: 0 });
const rows = (tab) => tab.state.tables.x || [{ _id: 's0', a: '行1', b: '' }, { _id: 's1', a: '行2', b: '' }, { _id: 's2', a: '行3', b: '' }];
const save = (tab, store) => {
  const r = writeSheet(store, KEY, tab.last, tab.state, defs, () => true);
  tab.state = r.state; tab.last = r.last; tab.notes += r.notes.length;
  return r.ok;
};
/* 画面と同じく、保存できていないタブは知らせを受けると合わせ直し、そうでなければ読み直す */
const notify = (tab, store, dirty, writer) => {
  if (dirty) return save(tab, writer);
  tab.state = parseState(store.getItem(KEY)).state; tab.last = store.getItem(KEY);
  return true;
};
/* 実際に表が変わったら true(消えた行への直しは、何も起きない) */
const edit = (tab, fn) => { const was = JSON.stringify(rows(tab)); tab.state = { ...tab.state, base: tab.state.base || '2027-01-01', tables: { ...tab.state.tables, x: fn(rows(tab).map((r) => ({ ...r }))) } }; return JSON.stringify(rows(tab)) !== was; };
const OPS = {
  none: () => (r) => r,
  add: (who) => (r) => (r.some((x) => x._id === 'n' + who) ? r.map((x) => (x._id === 'n' + who ? { ...x, a: x.a + '+' } : x)) : [...r, { _id: 'n' + who, a: who + 'の行', b: '' }]),
  del: () => (r) => r.filter((x) => x._id !== 's1'),
  edit: (who) => (r) => r.map((x) => (x._id === 's1' ? { ...x, b: x.b + who } : x)),
  other: (who) => (r) => r.map((x) => (x._id === (who === 'A' ? 's0' : 's2') ? { ...x, b: x.b + who } : x)),
  sort: () => (r) => [...r].reverse(),
};

function run(opA, opB, mode, first, steps) {
  const store = makeStore();
  store.setItem(KEY, JSON.stringify({ ...emptyState(), base: '2027-01-01' }));
  const A = open(store); const B = open(store);
  const bStore = mode === 'ok' ? store : failing(store);
  let bDirty = false;
  const did = { A: false, B: false };
  const doB = () => { did.B = edit(B, OPS[opB]('B')); bDirty = !save(B, bStore); if (!bDirty) notify(A, store, false); };
  const doA = () => {
    for (let i = 0; i < steps; i++) {
      if (i && (opA === 'del' || opA === 'sort' || opA === 'none')) break;
      did.A = edit(A, OPS[opA]('A')) || did.A; assert.ok(save(A, store));
      bDirty = !notify(B, store, bDirty, bStore);
    }
  };
  (first === 'A' ? [doA, doB] : [doB, doA]).forEach((f) => f());
  if (mode === 'recover') { assert.ok(save(B, store)); bDirty = false; notify(A, store, false); }
  /* もう一度書いても、知らせを受けても、行が増えない */
  const before = JSON.stringify(rows(B));
  save(B, mode === 'fail' ? bStore : store);
  save(B, mode === 'fail' ? bStore : store);
  assert.equal(JSON.stringify(rows(B)), before, '書き直しで変わる');
  return { A, B, store, did };
}

test('総当たり: 行を失わず、重ねず、別の行に字を付けない', () => {
  const ops = Object.keys(OPS);
  let n = 0;
  for (const opA of ops) for (const opB of ops) for (const mode of ['ok', 'fail', 'recover']) for (const first of ['A', 'B']) for (const steps of [1, 3]) {
    const name = `A=${opA} B=${opB} B=${mode} ${first}が先 ${steps}回`;
    const { A, B, store, did } = run(opA, opB, mode, first, steps);
    const got = rows(B);
    /* B が保存できず先に直したときだけ、二つの直しは互いに知らないまま重なる。ほかは順番に起きる(後の人は前の直しを見て消している) */
    const together = mode !== 'ok' && first === 'B';
    const [a, b] = [did.A ? opA : 'none', did.B ? opB : 'none'];
    const ids = got.map((r) => r._id);
    n += 1;
    assert.equal(new Set(ids).size, ids.length, `${name}: id が重なる`);
    /* 足した行は1行ずつ、最後の字で残る */
    for (const [who, op] of [['A', a], ['B', b]]) {
      const mine = got.filter((r) => r._id === 'n' + who);
      assert.equal(mine.length, op === 'add' ? 1 : 0, `${name}: ${who} の行の数`);
      if (op === 'add') assert.equal(mine[0].a, who + 'の行' + (who === 'A' ? '+'.repeat(steps - 1) : ''), `${name}: ${who} の字`);
    }
    /* 直した字は、直した行にだけ残る */
    for (const [who, op] of [['A', a], ['B', b]]) {
      const id = op === 'edit' ? 's1' : op === 'other' ? (who === 'A' ? 's0' : 's2') : null;
      for (const r of got) if ((r.b || '').includes(who)) assert.ok(r._id.split('~')[0] === id, `${name}: ${who} の字が ${r._id} に付いた`);
      const removedAfter = !together && first === who && (who === 'A' ? b : a) === 'del' && id === 's1';
      if (id && !removedAfter) assert.ok(got.some((r) => r._id.split('~')[0] === id && (r.b || '').includes(who)), `${name}: ${who} の直しが消えた`);
    }
    /* 初めからある行は、消した人がいて誰も直していなければ消え、そうでなければ残る */
    for (const id of ['s0', 's1', 's2']) {
      const edited = [['A', a], ['B', b]].some(([who, op]) => (op === 'edit' && id === 's1') || (op === 'other' && id === (who === 'A' ? 's0' : 's2')));
      const deleted = id === 's1' && (a === 'del' || b === 'del');
      /* 消したあとで相手の直しが届く順でも、直しは残る。消した行は、直しが無ければ戻らない */
      assert.equal(got.some((r) => r._id === id), !deleted || (together && edited), `${name}: ${id}`);
    }
    /* 同じ欄を両方が直したら、写しは1つだけで、知らせる */
    const copies = got.filter((r) => r._id.includes('~'));
    if (a === 'edit' && b === 'edit' && !(mode === 'ok')) assert.ok(copies.length <= 1, `${name}: 写し ${copies.length}`);
    if (!(a === 'edit' && b === 'edit')) assert.equal(copies.length, 0, `${name}: 要らない写し`);
    if (copies.length) assert.ok(A.notes + B.notes > 0, `${name}: 知らせがない`);
    /* 両方が保存できたら、端末と二つのタブが同じになる */
    if (mode !== 'fail') {
      assert.deepEqual(rows(open(store)), got, `${name}: 端末と違う`);
      assert.deepEqual(rows(A), got, `${name}: A と違う`);
    }
  }
  assert.equal(n, 6 * 6 * 3 * 2 * 2);
});

test('id の無い以前の記録は、どのタブで読んでも同じ id になる。書き出しに id は出ない', () => {
  const old = JSON.stringify({ v: 1, tables: { x: [{ a: '一', b: '' }, { a: '', b: '' }] } });
  const s = parseState(old).state;
  assert.deepEqual(s.tables.x.map((r) => r._id), ['s0', 's1']);
  assert.deepEqual(parseState(old).state, s);
  const model = { title: 't', blocks: [{ type: 'table', id: 'x', title: '表', cols: defs[0].cols.map((c) => ({ ...c, label: c.k })) }] };
  assert.equal(toText(model, s), 't\n\n■ 表\na\tb\n一\t\n');
});
