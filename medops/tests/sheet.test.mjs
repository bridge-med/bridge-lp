/* 書式の計算・保存・持ち出し・検索の回帰テスト: node --test medops/tests/*.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, dueOf, dateLabel, parseState, emptyState, isEmptyState, orphans, progress, csvCell, toCsv, toText, tableRows, matches,
} from '../assets/sheet-core.mjs';
import { SHEETS } from '../data/sheets.mjs';
import { SOURCES } from '../data/sources.mjs';
import { DOMAINS } from '../data/domains.mjs';
import { publishedTemplates } from '../data/templates.mjs';
import { publishedArticles } from '../data/articles.mjs';
import { sheetModel, validateSheet } from '../../scripts/medops/sheet.mjs';
import { tplText, artText } from '../../scripts/medops/html.mjs';

const tpls = publishedTemplates();
const modelOf = (id) => sheetModel(tpls.find((t) => t.id === id), SHEETS[id]);

test('期限: 10日以内は基準日の翌日から数え、月末・うるう年・年またぎをそろえる', () => {
  assert.equal(addDays('2027-03-31', 10), '2027-04-10');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2027-03-31', -6), '2026-09-30');
  assert.equal(addMonths('2027-01-15', -1), '2026-12-15');
  assert.equal(dueOf({ nextMonth: 10 }, '2027-01-31'), '2027-02-10');
  assert.equal(dueOf({ nextMonth: 10 }, '2026-12-01'), '2027-01-10');
  assert.equal(dueOf({ d: 0 }, '2027-04-01'), '2027-04-01');
  assert.equal(dueOf({ d: 10 }, ''), '');
  assert.equal(dueOf({ d: 10 }, '2027-02-30'), '');
  assert.equal(dueOf({ when: '管轄に確認' }, '2027-04-01'), '');
  assert.equal(dateLabel('2027-04-11'), '2027/4/11(日)');
});

test('法定の期限は、確かめた日数のまま変わっていない', () => {
  const due = (id, k) => { const i = SHEETS[id].blocks.flatMap((b) => b.items || []).find((x) => x.k === k); return [i.d, i.m, i.nextMonth].find((x) => x !== undefined); };
  for (const [id, k, v] of [
    ['closing-schedule', 'nenkin', 5], ['closing-schedule', 'hokenjo', 10], ['closing-schedule', 'xray', 10], ['closing-schedule', 'seiho', 10],
    ['closing-schedule', 'hello', 10], ['closing-schedule', 'mayaku2', 15], ['closing-schedule', 'zeimu', 1], ['closing-schedule', 'roudou', 50],
    ['kanri-ishi-contacts', 'hokenjo', 10], ['kanri-ishi-contacts', 'seiho', 10], ['kanri-ishi-contacts', 'mayaku2', 15],
    ['succession-schedule', 'yotei', -3], ['merger-schedule', 'kinou', -3], ['opening-schedule', 'kata', -6], ['opening-schedule', 'todoke', 10],
    ['hiring-onboarding', 'shaho', 5], ['hiring-onboarding', 'koyo', 10], ['leaving-handover', 'shaho', 5], ['leaving-handover', 'koyo', 10],
  ]) assert.equal(due(id, k), v, `${id} ${k}`);
});

test('法定の日数を書いた行には根拠があり、出典には URL と確認日がある', () => {
  for (const [id, S] of Object.entries(SHEETS)) {
    assert.deepEqual(validateSheet(id, S), []);
    for (const i of S.blocks.filter((b) => b.type === 'checks').flatMap((b) => b.items)) {
      if (/^(翌日から)?\d+日以内$|^\d+か月以内$|^翌月\d+日まで$/.test(i.when || '')) assert.ok(i.src, `${id} ${i.k}「${i.when}」に根拠がない`);
      const n = /^(?:翌日から)?(\d+)日以内$/.exec(i.when || ''); if (n) assert.equal(i.d, +n[1], `${id} ${i.k} の表示と計算が違う`);
      const m = /^(\d+)か月前(?:\(目安\)|まで)?$/.exec(i.when || ''); if (m) assert.equal(i.m, -m[1], `${id} ${i.k} の表示と計算が違う`);
    }
  }
  for (const s of Object.values(SOURCES)) { assert.match(s.url, /^https:\/\//); assert.match(s.checkedOn, /^\d{4}-\d\d-\d\d$/); }
});

test('保存: 読めない記録・新しい版の記録は ok:false にして、呼ぶ側が消さずに済む', () => {
  for (const raw of ['{', '[]', '"x"', '{"v":2}', '{"rows":{}}', 'null']) assert.equal(parseState(raw).ok, false, raw);
  assert.equal(parseState(null).ok, true);
  assert.ok(isEmptyState(parseState('').state));
  const r = parseState(JSON.stringify({ v: 1, base: 'x', rows: { a: { c: true, d: '2027-99-99', o: 3, m: 'メモ' }, b: 'x' }, fields: { f: 1, g: '書いた' }, tables: { t: [{ x: '1' }, 'y'] } }));
  assert.ok(r.ok);
  assert.deepEqual(r.state.rows, { a: { c: 1, d: '', o: '', m: 'メモ' } });
  assert.deepEqual(r.state.fields, { g: '書いた' });
  assert.deepEqual(r.state.tables, { t: [{ x: '1' }] });
});

test('保存: 書き出して読み直しても同じ。項目がなくなった記入は返ってくる', () => {
  const m = modelOf('closing-schedule');
  const s = { ...emptyState(), base: '2027-03-31', rows: { hokenjo: { c: 1, d: '', o: '本部', m: 'a\n"b"' }, gone: { c: 0, d: '', o: '', m: '消えた項目' } }, fields: { oldf: '前の欄' }, tables: { oldt: [{ a: '前の表' }] } };
  assert.deepEqual(parseState(JSON.stringify(s)).state, s);
  assert.deepEqual(orphans(m, s).map((x) => x[1]), ['消えた項目', '前の欄', '前の表']);
  assert.match(toCsv(m, s), /前の版で記入した項目[\s\S]*消えた項目/);
  assert.match(toText(m, s), /前の版で記入した項目[\s\S]*前の表/);
  assert.deepEqual(progress(m, s), { done: 1, total: 28 });
});

test('CSV: BOM と CRLF、引用符・改行・式の無害化。ただの数は数のまま', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  for (const v of ['+1+1', '-cmd', '@SUM(A1)', '=1', '＝1', '\t=1']) assert.ok(csvCell(v).startsWith("'") , v);
  for (const v of ['-1200', '+3.5', '-1', '18,400', '-5%']) assert.ok(!csvCell(v).includes("'"), v);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('a\r\nb'), '"a\nb"');
  const csv = toCsv(modelOf('closing-schedule'), { ...emptyState(), base: '2027-03-31', rows: { hokenjo: { c: 0, d: '2027-04-05', o: '', m: '' } } });
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(!/[^\r]\n/.test(csv.replace(/"[^"]*"/g, '')));
  assert.match(csv, /診療所の廃止の届出\(保健所\),2027-04-05,10日以内/, '自分で直した期限が優先');
  assert.match(csv, /2027-04-15,15日以内/);
});

test('すべての書式が、空でも記入例でも CSV と文字にできる', () => {
  for (const t of tpls) {
    const m = modelOf(t.id); const x = SHEETS[t.id].ex || {};
    const s = { ...emptyState(), base: x.base || '', rows: Object.fromEntries((x.rows || []).map(([k, c, o, n]) => [k, { c, d: '', o, m: n }])), fields: Object.fromEntries(x.fields || []), tables: x.table || {} };
    for (const st of [emptyState(), s]) { assert.ok(!/undefined|NaN|\[object/.test(toCsv(m, st) + toText(m, st)), t.id); }
    assert.deepEqual(orphans(m, s), [], t.id);
    for (const b of m.blocks.filter((q) => q.type === 'table')) assert.ok(tableRows(b, emptyState()).length > 0);
  }
});

test('入口: 用事の一覧は公開中の書式だけを指し、すべての書式に入口がある', () => {
  const ids = new Set(tpls.map((t) => t.id)); const used = new Set(DOMAINS.flatMap((d) => d.rows.map((r) => r.tpl)));
  assert.deepEqual([...used].filter((x) => !ids.has(x)), []);
  assert.deepEqual([...ids].filter((x) => !used.has(x)), []);
});

test('検索: 使う人の言葉で、目当ての書式が出る', () => {
  const hit = (q) => tpls.filter((t) => matches(tplText(t), q)).map((t) => t.id);
  for (const [q, id] of [
    ['統合 チェックリスト', 'integration-first-checklist'], ['統合　チェックリスト', 'merger-schedule'], ['閉院', 'closing-schedule'], ['廃院', 'closing-schedule'],
    ['開業', 'opening-schedule'], ['Ｍ＆Ａ', 'succession-schedule'], ['pmi', 'pmi-100days'], ['院長交代', 'kanri-ishi-contacts'], ['管理者変更', 'kanri-ishi-contacts'],
    ['求人', 'hiring-onboarding'], ['離職', 'leaving-handover'], ['引継ぎ', 'leaving-handover'], ['経営会議', 'monthly-management'], ['効率化', 'kaizen-4weeks'],
    ['インシデント', 'safety-system-check'], ['往診', 'homecare-operation-check'], ['リハビリ', 'rehab-monthly-check'], ['面談', 'oneonone-sheet'], ['文例', 'inquiry-letters'], ['麻薬', 'closing-schedule'],
  ]) assert.ok(hit(q).includes(id), `「${q}」で ${id} が出ない: ${hit(q)}`);
  assert.deepEqual(hit('宇宙飛行士'), []);
  assert.equal(hit('').length, tpls.length);
  assert.ok(publishedArticles().some((a) => matches(artText(a), 'カルテ 移行')));
  assert.ok(hit('閉院').length <= 6, '広がりすぎ');
});
