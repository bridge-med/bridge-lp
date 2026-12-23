/* 書式の計算・保存・持ち出し・検索の回帰テスト: node --test medops/tests/*.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, monthsWithin, monthsBefore, toBackup, readBackup, dueOf, dateLabel, parseState, emptyState, isEmptyState, orphans, progress, csvCell, toCsv, toText, tableRows, matches, dueIn, endOdd, mergeState, rankOf, diffOf, diffText, baseText, HEAD,
} from '../assets/sheet-core.mjs';
import { SHEETS } from '../data/sheets.mjs';
import { SOURCES } from '../data/sources.mjs';
import { DOMAINS } from '../data/domains.mjs';
import { publishedTemplates } from '../data/templates.mjs';
import { publishedArticles } from '../data/articles.mjs';
import { sheetModel, validateSheet } from '../../scripts/medops/sheet.mjs';
import { tplText, tplItems, artText } from '../../scripts/medops/html.mjs';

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
    ['succession-schedule', 'yotei', -3], ['succession-schedule', 'xray', 10], ['kanri-ishi-contacts', 'xray', 10], ['opening-schedule', 'gaisan', 50], ['opening-schedule', 'kaigyo', 2],
    ['leaving-handover', 'gensen', 1], ['leaving-handover', 'taishoku', 1], ['leaving-handover', 'juminzei', 10], ['merger-schedule', 'kinou', -3], ['opening-schedule', 'kata', -6], ['opening-schedule', 'todoke', 10],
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
  assert.deepEqual(r.state.tables, { t: [{ x: '1', _id: 's0' }] });
});

test('保存: 書き出して読み直しても同じ。項目がなくなった記入は返ってくる', () => {
  const m = modelOf('closing-schedule');
  const s = { ...emptyState(), base: '2027-03-31', rows: { hokenjo: { c: 1, d: '', o: '本部', m: 'a\n"b"' }, gone: { c: 0, d: '', o: '', m: '消えた項目' } }, fields: { oldf: '前の欄' }, tables: { oldt: [{ a: '前の表', _id: 's0' }] } };
  assert.deepEqual(parseState(JSON.stringify(s)).state, s);
  assert.deepEqual(orphans(m, s).map((x) => x[1]), ['消えた項目', '前の欄', '前の表']);
  assert.match(toCsv(m, s), /前の版で記入した項目[\s\S]*消えた項目/);
  assert.match(toText(m, s), /前の版で記入した項目[\s\S]*前の表/);
  assert.deepEqual(progress(m, s), { done: 1, total: 28, na: 0 });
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
  assert.match(csv, /診療所の廃止の届出\(保健所\),2027-04-05,月,10日以内/, '自分で直した期限が優先');
  assert.match(csv, /2027-04-15,木,15日以内/);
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
  const found = (q) => tpls.map((t) => [t.id, rankOf({ title: t.title, text: tplText(t), items: tplItems(t) }, q)]).filter((x) => x[1].rank >= 0);
  const hit = (q) => found(q).map((x) => x[0]);
  for (const [q, id] of [
    ['統合 チェックリスト', 'integration-first-checklist'], ['統合　チェックリスト', 'merger-schedule'], ['閉院', 'closing-schedule'], ['廃院', 'closing-schedule'],
    ['開業', 'opening-schedule'], ['Ｍ＆Ａ', 'succession-schedule'], ['pmi', 'pmi-100days'], ['院長交代', 'kanri-ishi-contacts'], ['管理者変更', 'kanri-ishi-contacts'],
    ['求人', 'hiring-onboarding'], ['離職', 'leaving-handover'], ['引継ぎ', 'leaving-handover'], ['経営会議', 'monthly-management'], ['効率化', 'kaizen-4weeks'],
    ['インシデント', 'safety-system-check'], ['往診', 'homecare-operation-check'], ['リハビリ', 'rehab-monthly-check'], ['面談', 'oneonone-sheet'], ['文例', 'inquiry-letters'], ['麻薬', 'closing-schedule'],
  ]) assert.ok(hit(q).includes(id), `「${q}」で ${id} が出ない: ${hit(q)}`);
  assert.deepEqual(hit('宇宙飛行士'), []);
  assert.equal(hit('').length, tpls.length);
  assert.ok(publishedArticles().some((a) => matches(artText(a), 'カルテ 移行')));
  assert.ok(found('閉院').filter((x) => x[1].rank < 2).length <= 6, '広がりすぎ');
  for (const [q, id] of [['開業届', 'opening-schedule'], ['廃業届', 'closing-schedule'], ['院内感染', 'safety-system-check'], ['36協定', 'opening-schedule'], ['３６協定', 'succession-schedule'], ['定款', 'closing-schedule'], ['レセプト', 'closing-schedule'], ['源泉徴収票', 'leaving-handover'], ['サイバーセキュリティ', 'safety-system-check']]) assert.ok(hit(q).includes(id), `「${q}」で ${id} が出ない: ${hit(q)}`);
  const rank = (q, id) => found(q).find((x) => x[0] === id)[1].rank;
  assert.equal(rank('閉院', 'closing-schedule'), 0, '名前が先'); assert.equal(rank('麻薬', 'kanri-ishi-contacts'), 1); assert.equal(rank('定款', 'closing-schedule'), 2);
  assert.match(found('定款').find((x) => x[0] === 'closing-schedule')[1].hit, /定款/);
});

test('旧の側の期限: 新体制の初日が 4/1 なら、前日の 3/31 から数える。廃止日を直せばそこから数える', () => {
  const due = (id, k, st) => { const m = modelOf(id); return dueIn(m, { ...emptyState(), base: '2027-04-01', ...st }, m.blocks.flatMap((b) => b.items || []).find((i) => i.k === k)); };
  for (const [id, k, v] of [
    ['succession-schedule', 'close', '2027-04-10'], ['succession-schedule', 'seiho', '2027-04-10'], ['succession-schedule', 'mayaku', '2027-04-15'],
    ['succession-schedule', 'koyo', '2027-04-10'], ['succession-schedule', 'shaho', '2027-04-05'], ['succession-schedule', 'xray', '2027-04-10'],
    ['merger-schedule', 'close', '2027-04-10'], ['kanri-ishi-contacts', 'mayaku2', '2027-04-15'],
    ['succession-schedule', 'open', '2027-04-11'], ['kanri-ishi-contacts', 'hokenjo', '2027-04-11'], ['kanri-ishi-contacts', 'seiho', '2027-04-11'],
  ]) assert.equal(due(id, k), v, `${id} ${k}`);
  assert.equal(due('succession-schedule', 'close', { end: '2027-04-01' }), '2027-04-11', '廃止日と指定日が同じ日');
  assert.equal(due('succession-schedule', 'open', { end: '2027-02-01' }), '2027-04-11', '新の側は動かない');
  const csv = toCsv(modelOf('succession-schedule'), { ...emptyState(), base: '2027-04-01' });
  assert.match(csv, /旧の廃止日,2027-03-31/); assert.match(csv, /旧の開設者の廃止の届出\(保健所\),2027-04-10/);
  assert.match(toText(modelOf('succession-schedule'), { ...emptyState(), base: '2027-04-01' }), /旧の廃止日: 2027\/3\/31/);
});

test('前の形の記録(end・n なし)は、記入も自分で直した期限もそのまま読める', () => {
  const r = parseState('{"v":1,"base":"2027-04-01","rows":{"close":{"c":1,"d":"2027-04-08","o":"院長","m":"済"}},"fields":{"old":"A"},"tables":{},"updated":"2026-12-22T00:00:00.000Z"}');
  assert.ok(r.ok); assert.equal(r.state.end, ''); assert.deepEqual(r.state.rows.close, { c: 1, d: '2027-04-08', o: '院長', m: '済' });
  assert.match(toCsv(modelOf('succession-schedule'), r.state), /済,旧の開設者の廃止の届出\(保健所\),2027-04-08/);
});

test('「速やかに」「遅滞なく」の行に、計算した日付を入れない', () => {
  for (const [id, S] of Object.entries(SHEETS)) for (const i of S.blocks.flatMap((b) => b.items || [])) {
    if (/速やかに|遅滞なく/.test(i.when || '')) assert.equal(dueOf(i, '2027-04-01'), '', `${id} ${i.k}`);
  }
});

test('該当しない項目は数から外れ、CSV と文字に「該当なし」と出て、期限は出ない', () => {
  const m = modelOf('closing-schedule');
  const s = parseState(JSON.stringify({ ...emptyState(), base: '2027-03-31', rows: { xray: { c: 0, d: '', o: '', m: '', n: 1 } } })).state;
  assert.equal(s.rows.xray.n, 1); assert.deepEqual(progress(m, s), { done: 0, total: 27, na: 1 });
  assert.match(toCsv(m, s), /該当なし,エックス線装置を備えなくなった届出\(保健所\),,/); assert.match(toText(m, s), /エックス線.*該当なし/);
});

test('二つのタブ: 自分が直した欄だけを重ね、相手の記入を消さない', () => {
  const st = (o) => ({ ...emptyState(), ...o }); const row = (o) => ({ c: 0, d: '', o: '', m: '', ...o });
  const was = st({ base: '2027-04-01', rows: { a: row({ o: '院長' }) }, fields: { f: '前' }, tables: { t: [{ x: '1', y: '2' }] } });
  const mine = st({ base: '2027-04-01', rows: { a: row({ o: '院長', m: '私のメモ' }) }, fields: { f: '前' }, tables: { t: [{ x: '1', y: '私' }] } });
  const theirs = st({ base: '2027-05-01', rows: { a: row({ c: 1, o: '事務長' }), b: row({ c: 1 }) }, fields: { f: '相手', g: '新' }, tables: { t: [{ x: '相手', y: '2' }] } });
  const r = mergeState(was, mine, theirs);
  assert.equal(r.base, '2027-05-01'); assert.deepEqual(r.rows, { a: row({ c: 1, o: '事務長', m: '私のメモ' }), b: row({ c: 1 }) });
  assert.deepEqual(r.fields, { f: '相手', g: '新' }); assert.deepEqual(r.tables, { t: [{ x: '相手', y: '私', _id: 's0' }] });
  assert.ok(isEmptyState(mergeState(was, was, emptyState())), '相手が消したら消える');
});

test('旧の側の日が基準日の前日でも同日でもないとき、3つの書式とも知らせる', () => {
  for (const id of ['succession-schedule', 'merger-schedule', 'kanri-ishi-contacts']) {
    const m = modelOf(id); const odd = (base, end) => endOdd(m, { ...emptyState(), base, end });
    assert.equal(odd('2027-04-01', ''), ''); assert.equal(odd('2027-04-01', '2027-04-01'), ''); assert.equal(odd('', '2027-04-01'), '');
    for (const b of ['2027-03-01', '2027-05-01']) assert.match(odd(b, '2027-04-01'), /前日でも同日でもありません/, `${id} ${b}`);
  }
  assert.equal(endOdd(modelOf('closing-schedule'), { ...emptyState(), base: '2027-04-01' }), '');
});

test('退職: 引き継ぎと返却物は最終出勤日から、届出は退職日から数える', () => {
  const m = modelOf('leaving-handover'); const st = { ...emptyState(), base: '2027-01-31', end: '2027-01-22' };
  const due = (k, s = st) => dueIn(m, s, m.blocks.flatMap((b) => b.items || []).find((i) => i.k === k));
  for (const [k, v] of [['open', '2027-01-22'], ['talk', '2027-01-22'], ['return', '2027-01-22'], ['idoff', '2027-01-22'], ['together', '2027-01-15'], ['patients', '2027-01-08'], ['listup', '2026-12-22'], ['shaho', '2027-02-05'], ['koyo', '2027-02-10'], ['juminzei', '2027-02-10'], ['kenpo', '2027-01-31']]) assert.equal(due(k), v, k);
  assert.equal(due('return', { ...st, end: '' }), '2027-01-31', '有給休暇を残さないときは退職日と同じ');
  /* 所得税法226条の「退職の日以後一月以内」は、退職日を1日目と数える */
  for (const [base, v] of [['2027-01-15', '2027-02-14'], ['2027-01-31', '2027-02-28'], ['2027-03-31', '2027-04-30'], ['2027-06-30', '2027-07-29']]) for (const k of ['gensen', 'taishoku']) assert.equal(due(k, { ...st, base }), v, `${base} ${k}`);
  /* 有給休暇のぶん離れているのは普通。退職日より後か、離れすぎているときだけ知らせる */
  const odd = (end) => endOdd(m, { ...st, end });
  assert.equal(odd('2027-01-22'), ''); assert.equal(odd('2026-12-01'), '');
  assert.match(odd('2027-02-01'), /退職日より後/); assert.match(odd('2026-09-30'), /3か月以上前/);
});

test('月の初め・半ば・終わりの期限は、基準日がその月のどの日でも、同じ月の中に入る', () => {
  const m = modelOf('rehab-monthly-check'); const rows = m.blocks.flatMap((b) => b.items || []);
  for (const [base, last] of [['2027-02-01', '28'], ['2028-02-29', '29'], ['2026-12-25', '31'], ['2027-04-30', '30'], ['2027-01-31', '31']]) {
    for (const i of rows) {
      const want = { '月の初め': '01', '月の半ば': '15', '月の終わり': last }[i.when];
      assert.ok(want, `${i.k} の言い方`); assert.equal(dueIn(m, { ...emptyState(), base }, i), base.slice(0, 8) + want, `${base} ${i.k}`);
    }
  }
  assert.equal(baseText(m, '2027-02-20'), '2027年2月');
  assert.match(toText(m, { ...emptyState(), base: '2027-02-20' }), /点検する月: 2027年2月/);
});

test('数の表の増減: 桁区切りと全角を読み、数でない欄は出さない', () => {
  const D = ['now', 'prev', '前月'];
  assert.equal(diffText({ now: '17,600', prev: '18,400' }, D), '前月より -800 (-4.3%)');
  assert.equal(diffText({ now: '１８２', prev: '176' }, D), '前月より +6 (+3.4%)');
  assert.equal(diffText({ now: '20.5', prev: '20.4' }, D), '前月より +0.1 (+0.5%)');
  assert.equal(diffText({ now: '5', prev: '0' }, D), '前月より +5');
  assert.equal(diffText({ now: '5', prev: '5' }, D), '前月より 0 (0.0%)');
  for (const r of [{ now: '2 / 1', prev: '1 / 0' }, { now: '速報 176', prev: '182' }, { now: '', prev: '182' }, {}]) assert.equal(diffText(r, D), '');
  assert.equal(diffOf({ now: '-300', prev: '200' }, D), -500);
  const m = modelOf('monthly-management');
  const csv = toCsv(m, { ...emptyState(), tables: { nums: [{ item: '在宅の患者数', prev: '182', now: '176', last: '165', why: '入院' }] } });
  assert.match(csv, /動いた理由\(仮説\),前月との差,前年との差/); assert.match(csv, /在宅の患者数,182,176,165,入院,-6,11/);
});

test('頭書き(施設・作成した人)は持ち出しに載り、置き場所のない記入とは扱わない', () => {
  const s = { ...emptyState(), base: '2027-01-31', fields: { _org: '架空まち整形外科', _by: '事務長' } };
  for (const t of tpls.filter((x) => !SHEETS[x.id].blocks.every((b) => b.type === 'letters'))) {
    const m = modelOf(t.id);
    assert.deepEqual(orphans(m, s), []);
    assert.match(toCsv(m, s, '2026-12-23'), /施設・部門,架空まち整形外科\r\n作成した人,事務長\r\n書き出した日,2026-12-23/);
    assert.match(toText(m, s), /施設・部門: 架空まち整形外科\n作成した人: 事務長/);
  }
  assert.ok(!toText(modelOf('leaving-handover'), emptyState()).includes(HEAD[0].t), '書いていなければ出さない');
});

test('前もって済ませる日付には、期限か目安かを書く', () => {
  const S = structuredClone(SHEETS['hiring-onboarding']); const i = S.blocks.flatMap((b) => b.items || []).find((x) => x.k === 'terms');
  i.when = '契約を結ぶとき';
  assert.match(validateSheet('hiring-onboarding', S).join(), /期限か目安か分からない/);
});

test('「n か月以内」は初日を数えず、暦で数える(民法140条・143条)', () => {
  assert.equal(monthsWithin('2027-02-28', 1), '2027-03-31');
  assert.equal(monthsWithin('2027-04-30', 1), '2027-05-31');
  assert.equal(monthsWithin('2028-02-29', 1), '2028-03-31');
  assert.equal(monthsWithin('2028-02-28', 1), '2028-03-28');
  assert.equal(monthsWithin('2027-01-31', 1), '2027-02-28');
  assert.equal(monthsWithin('2027-01-29', 1), '2027-02-28');
  assert.equal(monthsWithin('2026-12-31', 2), '2027-02-28');
  assert.equal(monthsWithin('2027-03-15', 1), '2027-04-15');
  assert.equal(dueOf({ m: 1, when: '1か月以内' }, '2027-02-28'), '2027-03-31');
  assert.equal(dueOf({ m: -1, when: '1か月前(目安)' }, '2027-03-31'), '2027-02-28');
});

test('控えは同じ書式にだけ戻る', () => {
  const model = { id: 'a', title: 'A' };
  const state = { ...emptyState(), base: '2027-01-01' };
  assert.equal(readBackup(toBackup(model, state), model).state.base, '2027-01-01');
  assert.equal(readBackup(toBackup(model, state), { id: 'b', title: 'B' }).ok, false);
  assert.equal(readBackup(toBackup(model, emptyState()), model).ok, false);
  for (const bad of ['', '{', 'null', '[]', '{"app":"x","state":{}}']) assert.equal(readBackup(bad, model).ok, false, bad);
});

test('提出先の台帳は、実在する書式と行だけを指し、届出の行に抜けがない', async () => {
  const { FILINGS } = await import('../data/filings.mjs');
  const { SHEETS } = await import('../data/sheets.mjs');
  for (const [id, rows] of Object.entries(FILINGS)) {
    const keys = SHEETS[id].blocks.flatMap((b) => (b.type === 'checks' ? b.items.map((i) => i.k) : []));
    for (const [k, v] of Object.entries(rows)) { assert.ok(keys.includes(k), `${id}.${k}`); assert.equal(v.length, 2); }
    /* 期限が法令の日数で決まる行は、提出先が要る */
    for (const i of SHEETS[id].blocks.flatMap((b) => b.items || [])) if (/以内|翌月10日まで/.test(i.when || '') && !/目安/.test(i.when)) assert.ok(rows[i.k], `${id}.${i.k} の提出先がない`);
  }
});

test('「n か月前まで」は丸 n か月を空ける早いほうの日', () => {
  assert.equal(monthsBefore('2027-04-01', 6), '2026-09-30');
  assert.equal(monthsBefore('2027-04-15', 3), '2027-01-14');
  assert.equal(monthsBefore('2028-03-01', 1), '2028-01-31');
  assert.equal(dueOf({ m: -6, when: '6か月前まで' }, '2027-04-01'), '2026-09-30');
  assert.equal(dueOf({ m: -6, when: '6か月前(目安)' }, '2027-04-01'), '2026-10-01');
});

test('表を合わせても行を失わない', () => {
  const t = (rows) => ({ ...emptyState(), tables: { x: rows } });
  const was = t([{ a: '1' }, { a: '2' }]);
  const notes = [];
  const v = mergeState(was, t([{ a: '自分' }, { a: '2' }]), t([{ a: '1' }, { a: '2' }, { a: '相手' }]), [], notes).tables.x;
  assert.deepEqual(v.map((r) => r.a), ['自分', '2', '相手']);
  assert.deepEqual(notes, [], '別の行の直しと追加は、そのまま合う');
  const w = mergeState(was, t([{ a: '自分' }, { a: '2' }]), t([{ a: '相手' }, { a: '2' }])).tables.x;
  assert.deepEqual(w.map((r) => r.a), ['自分', '相手', '2'], '相手の字は直した行の下に写す');
  assert.deepEqual(mergeState(was, t([{ a: '自分' }, { a: '2' }]), t([{ a: '1' }, { a: '相手' }])).tables.x.map((r) => r.a), ['自分', '相手']);
});
