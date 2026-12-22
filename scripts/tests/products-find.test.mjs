import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readData } from '../products-static.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const F = createRequire(import.meta.url)(join(ROOT, 'products', 'find.js'));
const { PRODUCTS, USES } = readData(readFileSync(join(ROOT, 'products', 'index.html'), 'utf8'));
const find = (q) => F.search(PRODUCTS, USES, q);
const ids = (q) => find(q).ids;

test('探す: PRODUCTS と META の顔ぶれが同じで、関連と職種の指す先がある', () => {
  assert.equal(Object.keys(F.META).sort().join(), Array.from(PRODUCTS, (p) => p.id).sort().join());
  for (const [id, m] of Object.entries(F.META)) {
    assert.ok(m.make, id + ' の make');
    assert.ok(m.rel.length >= 1 && m.rel.length <= 3, id + ' の rel');
    for (const r of m.rel) assert.ok(F.META[r] && r !== id, `${id} → ${r}`);
    for (const w of m.who) assert.ok(F.WHO.some((x) => x.id === w), `${id} の who ${w}`);
  }
});

test('探す: 第三者レビュー(2026-12-22)で出なかった語', () => {
  for (const q of ['休診', '臨時休診', '臨時休診のお知らせ', 'お休み']) assert.equal(ids(q)[0], 'keiji', q);
  for (const q of ['リハビリ', 'リハ', 'リハビリテーション', 'りはびり', '運動器', '理学療法士']) {
    assert.ok(ids(q).includes('rehaboard'), q);
    assert.ok(ids(q).includes('reha-checklist'), q);
  }
  for (const q of ['リハビリ', 'リハ', '運動器']) assert.equal(Array.from(ids(q)).slice(0, 2).sort().join(), 'reha-checklist,rehaboard', q);
  assert.ok(ids('待ち時間').includes('consult-simulator'));
  assert.ok(ids('承継').includes('pmi-quest') && ids('承継').includes('medops'));
});

test('探す: 仕事の言葉・言いかえ・全角と半角で当たる', () => {
  const first = { 面接: 'interview-kit', 採用: 'interview-kit', 履歴書: 'tanaoroshi', 診療情報管理士: 'him-quiz', ＦＡＸ: 'nidodema', 'KPI': 'rehaboard', rehaboard: 'rehaboard', 英語: 'english-trainer' };
  for (const [q, id] of Object.entries(first)) assert.equal(ids(q)[0], id, q);
  assert.ok(ids('分院').includes('round-note'));
  assert.ok(ids('テンプレ').includes('medops'));
  assert.ok(ids('クレームの返信').includes('yawagaeshi'));
  assert.ok(ids('PT').includes('rehaboard'));
});

test('探す: 複数の語は全部に当たるものだけ。なければ一部に当たるものを、そうと分かる形で返す', () => {
  assert.equal(ids('リハ 報告')[0], 'rehaboard');
  assert.equal(find('リハ 報告').partial, false);
  const r = find('休診 英語');
  assert.equal(r.partial, true);
  assert.ok(r.ids.includes('keiji') && r.ids.includes('english-trainer'));
});

test('探す: 関係のない語は0件、空なら全件が元の並び', () => {
  for (const q of ['放射線治療計画', 'zzz', 'option', '<script>']) assert.equal(ids(q).length, 0, q + ' → ' + ids(q).join());
  assert.equal(ids('  　').join(), PRODUCTS.map((p) => p.id).join());
});

test('費用の区分: 有料の本体があるもの・メール登録が要るものを、無料・登録なしに混ぜない', () => {
  const by = Object.fromEntries(PRODUCTS.map((p) => [p.id, F.feeOf(p)]));
  assert.equal(by.rehaboard, 'paid');
  assert.equal(by.medboard, 'demo');
  assert.equal(by.karte, '', '費用の表示がないものは、無料と言い切らない');
  assert.equal(by['reha-checklist'], 'mail');
  assert.equal(by.keiji, 'free');
});

test('探す: 長い語の途中の短い語・一般的すぎる語・打ちかけの1字では当てない', () => {
  for (const q of ['ヒヤリハット', 'ヒヤリハ']) assert.ok(!ids(q).includes('rehaboard') && !ids(q).includes('compass'), q);
  assert.equal(ids('受付').join(), 'keiji,nidodema');
  assert.ok(!ids('看護師長').includes('compass'));
  assert.equal(ids('クリニック開業').join(), 'clinic-flow-3d');
  assert.equal(ids('クリニックを閉める').join(), 'medops');
  for (const q of ['ー', '・', 'の', 'a']) assert.equal(ids(q).length, PRODUCTS.length, q);
});

test('探す: 立場の語は「誰向け」を先に。同じ点なら仕事の道具を先に。英語名は打ちかけでも当てる', () => {
  assert.equal(Array.from(ids('院長')).slice(0, 2).sort().join(), 'consult-simulator,medboard');
  assert.notEqual(ids('PMI')[0], 'pmi-quest');
  assert.equal(ids('経営')[0], 'medboard');
  for (const q of ['in', 'int', 'interview']) assert.equal(ids(q)[0], 'interview-kit', q);
  assert.equal(ids('院長に報告')[0], 'rehaboard');
});

test('探す: 医療管理実務ライブラリのテーマと書式は、どの語でも当たる', () => {
  for (const q of ['統合', '承継', '閉院', '採用', '人事', '労務', '業務改善', '医療安全', '感染対策', '研修記録', '電子カルテ', 'レセプト', '施設基準', '業務分担', '届け出', 'ひな型', 'AI']) assert.ok(ids(q).includes('medops'), q);
});
