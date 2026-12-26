// テストのファイルを、製品の名前や置き場に頼らず、リポジトリから見つける。
//   *.test.mjs  単体テスト。check.yml が unit.mjs で全部走らせる
//   *.e2e.cjs   ブラウザで使う通しのテスト。quality.yml が e2e.mjs で全部走らせる
// 名前で並べない(並べると、足した製品のテストが CI で走らないまま残る。2026-12 に 10 ファイルが残っていた)。
// ここに書いていない「どこでも走らないもの」があると、scripts/tests/ci-coverage.test.mjs が落ちる。
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** 追跡しているファイルと、これからコミットする(無視していない)ファイル */
export const listed = (root = ROOT, ...patterns) => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', ...patterns], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\0').filter((f) => f && existsSync(join(root, f))).sort();

export const unitTests = (root) => listed(root, '*.test.mjs');
export const e2eTests = (root) => listed(root, '*.e2e.cjs').filter((f) => !Object.hasOwn(SEPARATE, f));

/** e2e.mjs では走らせず、quality.yml の別の仕事で走らせるもの。値は、その仕事の中の命令 */
export const SEPARATE = {
  // mobile/ の依存を入れて Web 版を書き出すので、数分かかる。mobile/ を変えたときと手動のときだけ走る
  'mobile/tests/consent.e2e.cjs': 'node mobile/tests/consent.e2e.cjs',
};

/** テストや検査の形をしているが、CI では走らせないもの。[道, 理由] */
export const NOT_RUN = [
  [/^clinic-flow-3d\/tests\/measure-[^/]+\.mjs$/, '合否のない計測の道具。変更の前後の数字を見比べるときに手で使う(2 本は手元のサーバも要る)'],
  [/^town\/tools\/check-stage\.mjs$/, '立体の町の舞台を指の操作で進める検査。ブラウザと手元のサーバが要り、描画の遅い CI では時間が読めない。町を変えたときに手で走らせる'],
];
