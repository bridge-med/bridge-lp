/* 押して印を付けるチェックリスト(assets/check-core.mjs)の保存の形と、項目の k。 node --test manager-starter/tests/check.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRecord, roundOf, marksOf, setMark, countText, paperCols } from '../assets/check-core.mjs';
import { publishedTemplates } from '../data/templates.mjs';

const press = publishedTemplates().filter((t) => t.content.press);
const keysOf = (t) => t.content.groups.filter((g) => g.as === 'check').flatMap((g) => g.items.map((i) => i.k));
const rec = checkRecord('x', '試し');
const st = (marks) => ({ v: 1, marks });

test('「印を付けて」と書いてあるシートは、画面でも押せる', () => {
  for (const t of publishedTemplates()) assert.equal(/印を付け|印が付/.test(t.content.intro || ''), !!t.content.press, t.id);
  assert.equal(press.length, 4);
});

test('項目の k は変えない(変えると、前に付けた印が見えなくなる)。項目を足すときは、ここにも足す', () => {
  assert.deepEqual(Object.fromEntries(press.map((t) => [t.id, keysOf(t).join(' ')])), {
    'first-7days': 'boss pred senior members calendar numbers handover incidents report intro nochange',
    'manager-selfcheck': 'onlyme myself dayoff status time clinical meetings nobody boss peers',
    'meeting-improvement': 'split timing shared visible owner convert sameday followup absent',
    'pre-promotion-10': 'scope authority ratio terms pred time oneonone contact training expect',
  });
  for (const t of press) assert.equal(new Set(keysOf(t)).size, keysOf(t).length, t.id);
});

test('印を付けて外すと、空の記録に戻る', () => {
  const s = rec.empty();
  setMark(s, 'all', 'a', '2026-12-24');
  assert.deepEqual(s, st({ all: { a: '2026-12-24' } }));
  assert.equal(rec.isEmpty(s), false);
  setMark(s, 'all', 'a', '');
  assert.equal(rec.isEmpty(s), true);
  assert.deepEqual(marksOf(s, 'all'), {});
});

test('保存した印を読み戻せる。壊れた記録と新しい版は unreadable、形の違う中身は捨てる', () => {
  const s = st({ '2026-12': { a: '2026-12-24' } });
  assert.deepEqual(rec.load(JSON.stringify(s)), { state: s, unreadable: false });
  for (const raw of ['{', '[]', '"x"', '{"v":2,"marks":{}}']) assert.equal(rec.load(raw).unreadable, true, raw);
  for (const raw of ['{"v":1}', '{"v":1,"marks":[1]}', '{"v":1,"marks":{"all":3,"b":{"a":1},"c":{}}}']) assert.deepEqual(rec.load(raw).state, rec.empty(), raw);
});

test('控えは、そのチェックリストのものだけを受け取る', () => {
  const s = st({ all: { a: '2026-12-24' } });
  assert.deepEqual(rec.readBackup(rec.toBackup(s)), { ok: true, state: s });
  const r = checkRecord('y', '別のシート').readBackup(rec.toBackup(s));
  assert.equal(r.ok, false); assert.match(r.why, /「別のシート」の控えではありません/);
  assert.equal(rec.readBackup(rec.toBackup(rec.empty())).ok, false);
});

test('二つのタブで別々に付けた印は、どちらも残る。片方で外した印は、外れたまま', () => {
  const store = new Map([['ms-check-x', JSON.stringify(st({ all: { a: '1', b: '1' } }))]]);
  const io = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const last = io.getItem('ms-check-x');
  io.setItem('ms-check-x', JSON.stringify(st({ all: { a: '1', b: '1', c: '2' } })));          // 相手が c を付けた
  const r = rec.writeState(io, last, st({ all: { b: '1', d: '2' } }), () => true);            // 自分は a を外し、d を付けた
  assert.equal(r.ok, true);
  assert.deepEqual(JSON.parse(store.get('ms-check-x')).marks, { all: { b: '1', c: '2', d: '2' } });
});

test('月ごとのシート: 月で分けて数え、先月に印があれば並べる。1月の先月は、前の年の12月', () => {
  assert.equal(roundOf('1', '2026-12-24'), '2026-12');
  assert.equal(roundOf(undefined, '2026-12-24'), 'all');
  const s = st({ '2026-10': { a: 'x' }, '2026-12': { a: 'x', b: 'x', old: 'x' }, '2027-01': { b: 'x' } });
  assert.equal(countText(s, ['a', 'b', 'c'], '2026-12'), '印の数 12月 2 / 3');                 // 11月は印がないので出さない。消えた項目 old は数えない
  assert.equal(countText(s, ['a', 'b', 'c'], '2027-01'), '印の数 1月 1 / 3、12月 2 / 3');
  assert.equal(countText(st({ all: { a: 'x' } }), ['a', 'b'], 'all'), '印の数 1 / 2');
});

test('紙には、新しい月から入る数だけを古い順に並べる。1回だけのシートは、最後に付けた日を見出しにする', () => {
  const s = st(Object.fromEntries(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map((m) => [m, { a: `${m}-01` }])));
  assert.deepEqual(paperCols(s, 6).map((c) => c.head), ['9月', '10月', '11月', '12月', '1月', '2月']);
  assert.deepEqual(paperCols(st({ all: { a: '2026-09-05', b: '2026-10-07' } }), 4).map((c) => c.head), ['10/7']);
  assert.deepEqual(paperCols(rec.empty(), 4), []);
});
