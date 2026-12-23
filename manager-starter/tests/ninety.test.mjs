import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { emptyState, load, dayNumber, phaseOf, statusText, nextThree, leftBefore, summary, summaryText, jp } from '../assets/ninety-core.mjs';
import { ITEMS, PHASES } from '../data/ninety.mjs';

test('着任日を1日目として数え、月末・うるう年・年越しでもずれない', () => {
  assert.equal(dayNumber('2026-04-01', '2026-04-01'), 1);
  assert.equal(dayNumber('2026-04-01', '2026-05-01'), 31);
  assert.equal(dayNumber('2028-02-28', '2028-03-01'), 3);
  assert.equal(dayNumber('2026-12-31', '2027-01-01'), 2);
  assert.equal(dayNumber('2026-04-10', '2026-04-01'), -8);
  assert.equal(dayNumber('', '2026-04-01'), null);
  assert.equal(dayNumber('2026-02-30', '2026-04-01'), null);
});

test('時期の境目', () => {
  for (const [d, p] of [[null, 'p30'], [-5, 'p30'], [30, 'p30'], [31, 'p60'], [60, 'p60'], [61, 'p90'], [200, 'p90']]) assert.equal(phaseOf(d), p, String(d));
  assert.match(statusText(0), /あと1日/);
  assert.match(statusText(91), /90日を過ぎ/);
  assert.equal(jp('2026-04-05'), '2026/4/5');
});

test('先にやる3つは、いまの時期の未完了を順に。終われば次の時期', () => {
  assert.deepEqual(nextThree(ITEMS, {}, 'p30').map((i) => i.id), ['expect', 'time', 'people']);
  assert.equal(nextThree(ITEMS, {}, 'p60')[0].id, 'collect');
  const done = Object.fromEntries(ITEMS.filter((i) => i.phase === 'p30').map((i) => [i.id, '2026-01-01']));
  assert.equal(nextThree(ITEMS, done, 'p30')[0].id, 'collect');
  assert.equal(leftBefore(ITEMS, {}, 'p60'), ITEMS.filter((i) => i.phase === 'p30').length);
  assert.equal(leftBefore(ITEMS, done, 'p60'), 0);
});

test('後の時期だけ済ませても、前の時期の残りが先にやる3つと面談メモに出る', () => {
  const p90 = Object.fromEntries(ITEMS.filter((i) => i.phase === 'p90').map((i) => [i.id, '2026-07-01']));
  assert.deepEqual(nextThree(ITEMS, p90, 'p90').map((i) => i.id), ['expect', 'time', 'people']);
  const s = { ...emptyState(), start: '2026-04-01', done: p90 };
  assert.ok(summary(s, ITEMS, '2026-07-01').sections.some((x) => x.h === 'これからやること' && x.rows.length === 3));
  const all = Object.fromEntries(ITEMS.map((i) => [i.id, '2026-07-01']));
  for (const p of PHASES) assert.equal(nextThree(ITEMS, all, p.id).length, 0, p.id);
});

test('保存した記録を読み戻せる。知らない id は残し、壊れた記録は unreadable', () => {
  const s = emptyState();
  s.start = '2026-04-01'; s.done = { expect: '2026-04-02', old: '2026-04-02' }; s.memo = { expect: 'メモ' };
  s.focus[0] = { issue: 'a', step: 'b' };
  assert.deepEqual(load(JSON.stringify(s)), { state: s, unreadable: false });
  assert.equal(load(null).unreadable, false);
  for (const raw of ['{', '[]', '"x"', '{"v":2,"done":{}}']) assert.equal(load(raw).unreadable, true, raw);
  const odd = load('{"v":1,"start":"いつか","done":[1],"focus":null,"memo":{"a":3}}').state;
  assert.deepEqual(odd, emptyState());
});

test('要約は、済んだこと・途中・課題・相談を載せ、空の見出しは出さない。点数は出さない', () => {
  const empty = summary(emptyState(), ITEMS, '2026-04-01');
  assert.deepEqual(empty.sections.map((s) => s.h), ['これからやること']);
  const s = emptyState();
  s.start = '2026-04-01'; s.done.expect = '2026-04-03'; s.memo.expect = '報告は金曜\n1枚'; s.memo.time = '調整中';
  s.focus[1] = { issue: '申し送りが長い', step: '書式をそろえる' }; s.ask = '応援の相談\n\n研修';
  const text = summaryText(summary(s, ITEMS, '2026-04-20'));
  assert.match(text, /着任20日目/);
  assert.match(text, /期待されていることを聞く … 報告は金曜 \/ 1枚/);
  assert.match(text, /■ 途中のこと\n・管理の仕事をする時間/);
  assert.match(text, /申し送りが長い \/ 試すこと: 書式をそろえる/);
  assert.match(text, /■ 相談したいこと\n・応援の相談\n・研修/);
  assert.doesNotMatch(text, /%|点|達成率/);
});

test('項目の id は重ならず、時期と紹介先がそろっている', () => {
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (const i of ITEMS) {
    assert.ok(PHASES.some((p) => p.id === i.phase), i.id);
    assert.ok(i.check && i.who && i.done, i.id);
    if (i.link) assert.ok(existsSync(new URL('../' + i.link[1], import.meta.url)), i.link[1]);
  }
});

/* 現在地チェックの結果 */
test('現在地チェック: 今週やることは「まだ」「一部」の答えからだけ選び、できていることを挙げない', async () => {
  const { DIAG, resultOf } = await import('../data/diagnosis.mjs');
  const act = Object.fromEntries(DIAG.questions.map((q) => [q.act, q]));
  for (let seed = 0; seed < 400; seed += 1) {
    const a = DIAG.questions.map((_, i) => Math.floor(Math.abs(Math.sin(seed * 31.7 + i * 7.3)) * 3) % 3);
    const r = resultOf(a);
    const open = a.filter((v) => v < 2).length;
    if (!open) continue;
    assert.equal(r.week.length, Math.min(3, open));
    r.week.forEach((w) => assert.ok(a[DIAG.questions.indexOf(act[w])] < 2, `できている項目を挙げた: ${w}`));
    const least = Math.min(...r.scores.map((s) => s.got));
    assert.equal(r.scores.find((s) => s.area.id === r.lowest).got, least);
  }
});

test('現在地チェック: 全部できているときに「現状把握から」と返さず、ほかの領域を決めつけない', async () => {
  const { DIAG, resultOf } = await import('../data/diagnosis.mjs');
  const all = resultOf(DIAG.questions.map(() => 2));
  assert.equal(all.lowest, null);
  assert.doesNotMatch(all.title + all.description + all.week.join(''), /現状把握|空振り|メンバー情報/);
  DIAG.results.forEach((r) => assert.doesNotMatch(r.description, /できている一方|つかめている一方|できつつある/));
  const { publishedTemplates } = await import('../data/templates.mjs');
  const ids = new Set(publishedTemplates().map((t) => t.id));
  [...DIAG.questions.map((q) => q.tpl), ...all.tpl].forEach((id) => assert.ok(ids.has(id), `無いテンプレート: ${id}`));
});
