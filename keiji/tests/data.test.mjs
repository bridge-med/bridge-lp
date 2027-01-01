import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { KEIJI_TYPES, keijiCheckDates, keijiMissingDates } = createRequire(import.meta.url)('../app/data.js');
const build = (id, f) => KEIJI_TYPES.find((t) => t.id === id).build(f);
const text = (r) => r.blocks.map((b) => b.text || '').join('\n') + '\n' + r.web;

test('どの型も、空の入力で例外を出さない', () => {
  for (const t of KEIJI_TYPES) { const r = t.build({}); assert.ok(r.title && r.web, t.id); }
});

test('旧データ(保存されていた入力)をそのまま読める型idを保つ', () => {
  for (const id of ['rinji', 'jikan', 'tanto', 'kyuka', 'hatsunetsu', 'free']) assert.ok(KEIJI_TYPES.some((t) => t.id === id), id);
});

test('臨時休診: 午前のみ', () => {
  const r = build('rinji', { date: '2027-08-13', scope: '午前のみ', reason: '学会参加のため' });
  assert.match(text(r), /午前休診/);
  assert.match(r.web, /午後は通常どおり診療いたします/);
});

test('臨時休診: 「自分で書く」が空なら、選んでいない理由を書かない', () => {
  assert.doesNotMatch(text(build('rinji', { date: '2027-08-13', reason: '' })), /院内研修/);
  assert.match(build('rinji', {}).web, /院内研修のため/);
  assert.doesNotMatch(text(build('rinji', { reason: '院内行事のため、' })), /、、/);
});

test('休診期間: 名目が空なら年末年始と決めつけない', () => {
  assert.equal(build('kyuka', { name: '' }).title, '休診のお知らせ');
  assert.equal(build('kyuka', {}).title, '年末年始休診のお知らせ');
});

test('複数行の補足は句点を重ねずにつなぐ', () => {
  const r = build('kyuka', { emergency: '当番医をご利用ください。\n薬は早めに受診してください。' });
  assert.match(r.web, /ください。薬は早めに受診してください。ご迷惑/);
});

test('担当医の休診・代診: 複数日は日付順で重複を除く', () => {
  const r = build('daishin', { target: '内科外来', doc: '架空 医師', date: '2027-03-09', date2: '2027-03-02', date3: '2027-03-09', cover: 'この外来は休診' });
  assert.equal(r.title, '担当医休診のお知らせ');
  assert.equal(r.blocks[1].parts.length, 2);
  assert.match(r.blocks[1].parts[0], /3月2日/);
  assert.match(build('daishin', { doc: '架空 医師' }).web, /代わりの医師が診察/);
});

test('日付の前後関係の誤りを返す', () => {
  assert.equal(keijiCheckDates('kyuka', { start: '2027-01-03', end: '2027-01-01' })[0].key, 'end');
  assert.equal(keijiCheckDates('kyuka', { start: '2026-12-29', end: '2027-01-03', resume: '2027-01-04' }).length, 0);
  assert.equal(keijiCheckDates('rinji', { date: '2027-01-05', resume: '2027-01-05' })[0].key, 'resume');
  assert.equal(keijiCheckDates('jikan', { until: '当面の間', start: '2027-02-01', end: '2027-01-01' }).length, 0);
});

test('自由に書く: 改行を残す(箇条書きが1段落にならない)', () => {
  const r = build('free', { title: 'お願い', body: '次の点にご協力ください\n・保険証をお持ちください\n・お薬手帳をお持ちください\n\nよろしくお願いします。' });
  assert.equal(r.blocks[0].text, '次の点にご協力ください\n・保険証をお持ちください\n・お薬手帳をお持ちください');
  assert.equal(r.blocks.length, 2);
  assert.match(r.web, /【お願い】\n次の点にご協力ください\n・保険証/);
  assert.equal(build('free', { title: '工事', body: '工事を行います。' }).web, '【工事】工事を行います。');
});

test('理由が名詞で終わるときは「のため」を足してつなぐ', () => {
  // 掲示の日付は、今年と違う年にだけ年が付く。固定の年で書くと、その年に入った日から落ちる
  const y = new Date().getFullYear() + 1;
  assert.match(build('jikan', { start: `${y}-01-04`, reason: '医師の体制変更' }).blocks[0].text, new RegExp(`^医師の体制変更のため、${y}年1月4日`));
  assert.match(build('jikan', { start: `${y}-01-04`, reason: '医師の勤務体制の見直しのため' }).blocks[0].text, new RegExp(`見直しのため、${y}年`));
  assert.match(build('rinji', {}).blocks[0].text, /院内研修のため、下記/);
  assert.match(build('rinji', { reason: '都合により' }).blocks[0].text, /都合により、下記/);
});

test('診療時間の変更: 終了日ありで日付が空なら知らせる', () => {
  const f = { until: '終了日が決まっている', start: '2027-01-04' };
  assert.equal(keijiMissingDates('jikan', f)[0].key, 'end');
  assert.equal(keijiMissingDates('jikan', { ...f, end: '2027-03-31' }).length, 0);
  assert.equal(keijiMissingDates('jikan', { until: '当面の間' }).length, 0);
});
