/* 回復期リハ病棟入院料1の点数のテスト
 * 実行: node clinic-flow-3d/tests/ward-fee.test.mjs
 * この点数だけは KB パックに無く、game.js に直接持つ。2026-12-23 まで、令和6年度改定の点数(2,229点)が6か所に書き写されて残っていた。
 * 値は1か所(WARD_POINTS)に置き、画面の文はそこから作る。別の台本(staff.js)の文だけは、ここで一致を見る。
 * 根拠: 診療報酬の算定方法 別表第一 A308 の1「2,346点」(令和8年厚生労働省告示第69号、令和8年6月1日適用)。
 *       医科診療行為マスター(2026-12-01 版)の「回復期リハビリテーション病棟入院料1」も 2346.00点 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const APP = join(dirname(dirname(fileURLToPath(import.meta.url))), 'app');
const game = readFileSync(join(APP, 'game.js'), 'utf8');
const staff = readFileSync(join(APP, 'staff.js'), 'utf8');
let failed = 0;
const ok = (name, cond, detail = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ` ${detail}`}`); if (!cond) failed++; };

const POINTS = 2346;
const decl = [...game.matchAll(/const WARD_POINTS = (\d+);/g)];
ok('点数の置き場は1か所', decl.length === 1, `${decl.length}か所`);
ok('令和8年6月1日からの点数', Number(decl[0]?.[1]) === POINTS, decl[0]?.[1]);
ok('1日の売上は点数の10倍', /const WARD_FEE = WARD_POINTS \* 10;/.test(game));
// 「入院料」の近くに点数を直接書くと、改定のときに直し忘れる
const written = [...game.matchAll(/入院料1?[^\n]{0,14}?([\d,]{5,})点/g)].map((m) => m[0]);
ok('画面の文に点数を書き写していない', written.length === 0, written.join(' / '));
const inStaff = [...staff.matchAll(/入院料1?([\d,]+)点\/日/g)].map((m) => Number(m[1].replace(/,/g, '')));
ok('スタッフの相談の文も同じ点数', inStaff.length === 1 && inStaff[0] === POINTS, inStaff.join('、'));

if (failed) { console.error(`${failed}件の不合格`); process.exit(1); }
console.log('回復期リハ病棟入院料1の点数: すべて合格');
