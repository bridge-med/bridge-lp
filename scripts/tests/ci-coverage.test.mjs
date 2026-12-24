// 「リポジトリにあるのに、CI で一度も走らないテスト」を見つける。
// 2026-12 まで check.yml が走らせるファイルを名前で並べていて、製品ごとに足した 10 ファイルが走っていなかった。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { NOT_RUN, ROOT, SEPARATE, e2eTests, listed, unitTests } from '../quality/files.mjs';
import { selfCount } from '../quality/unit.mjs';

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const FLOWS = readdirSync(join(ROOT, '.github/workflows')).map((f) => `.github/workflows/${f}`);
const CHECK = '.github/workflows/check.yml', QUALITY = '.github/workflows/quality.yml';

/** cmd だけを走らせる段が、落ちたら赤くなる形であるか。cond は、その段に付いていてよい条件 */
function runs(flow, cmd, cond) {
  const step = read(flow).split(/\n {6}- /).slice(1).find((s) => s.split('\n').some((l) => l.trim() === `run: ${cmd}`));
  assert.ok(step, `${flow} に「run: ${cmd}」の段がありません`);
  assert.doesNotMatch(step, /continue-on-error/, `${flow} の「${cmd}」は、落ちても緑になります`);
  const has = /(?:^|\n {8})if: (.*)/.exec(step)?.[1];
  assert.ok(has === undefined || has === cond, `${flow} の「${cmd}」に、走らないことがある条件「${has}」が付いています`);
}

test('*.test.mjs は、名前で並べずに check.yml で全部走る', () => {
  runs(CHECK, 'node scripts/quality/unit.mjs', '${{ !cancelled() }}');
  assert.match(read(CHECK), /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[master\]\n/m);
  for (const f of FLOWS) assert.doesNotMatch(read(f), /node --test/, `${f}: 走らせるテストを名前で並べると、足したテストが漏れます。scripts/quality/unit.mjs を使います`);
  assert.deepEqual(unitTests(), listed(ROOT, '*.test.mjs'));
});

test('*.e2e.cjs は、quality.yml のどれかの仕事で全部走る', () => {
  runs(QUALITY, 'node scripts/quality/e2e.mjs', '${{ !cancelled() && !inputs.live }}');
  for (const cmd of Object.values(SEPARATE)) runs(QUALITY, cmd, 'steps.changed.outputs.run');
  assert.deepEqual([...e2eTests(), ...Object.keys(SEPARATE)].sort(), listed(ROOT, '*.e2e.cjs'));
});

test('テストや検査の形をしたほかのファイルは、CI で走るか、走らせない理由が files.mjs にある', () => {
  const like = (f) => /\.(mjs|cjs|js|tsx?|py|sh)$/.test(f) && (
    /(^|\/)(tests?|__tests__|e2e|spec)\//.test(f) || /[._-](test|spec|e2e|smoke)\.\w+$/.test(f)
    || (/(^|\/)(check|validate|verify|audit|smoke)[._-][^/]*$/.test(f) && /process\.exit\(|exitCode|sys\.exit/.test(read(f))));
  // 直に呼ばれるもの(ワークフロー)と、check-site.mjs から呼ばれるもの
  const called = FLOWS.map(read).join('\n'), viaSite = read('scripts/check-site.mjs');
  const known = new Set([...unitTests(), ...e2eTests(), ...Object.keys(SEPARATE)]);
  const rest = listed().filter((f) => like(f) && !known.has(f) && !called.includes(f) && !(f.startsWith('scripts/') && viaSite.includes(basename(f))));
  assert.deepEqual(rest.filter((f) => !NOT_RUN.some(([re]) => re.test(f))), [], 'CI で走らせるか、scripts/quality/files.mjs の NOT_RUN に理由を書きます');
  for (const [re, why] of NOT_RUN) { assert.ok(rest.some((f) => re.test(f)), `NOT_RUN の ${re} に当たるファイルがもうありません`); assert.ok(why.length > 10); }
});

/** files の中身で小さなリポジトリを作り、道具を走らせる */
function trial(tool, files, env = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ci-coverage-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    for (const [f, body] of Object.entries(files)) { mkdirSync(join(root, dirname(f)), { recursive: true }); writeFileSync(join(root, f), body); }
    const full = { ...process.env, CI: '', ...env }; delete full.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/quality', tool), '--root', root], { env: full, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally { rmSync(root, { recursive: true, force: true }); }
}
const HEAD = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n";
const GOOD = `${HEAD}test('数が合う', () => assert.equal(1, 1));\n`;

test('足したテストは、置いた所がどこでも走る', () => {
  const ok = trial('unit.mjs', { 'a/tests/a.test.mjs': GOOD, '新しい製品/深い 所/b.test.mjs': GOOD });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /\*\.test\.mjs 2 本、2 件。飛ばした 0 件/);
  const ng = trial('unit.mjs', { 'a/tests/a.test.mjs': GOOD, '新しい製品/b.test.mjs': GOOD.replace('1, 1', '1, 2') });
  assert.equal(ng.code, 1, ng.out);
  assert.match(ng.out, /不合格 新しい製品\/b\.test\.mjs: 不合格のテストがあります/);
});

test('検査を報告しないファイルと、途中で抜けるファイルは不合格', () => {
  const r = trial('unit.mjs', {
    'ok.test.mjs': GOOD,
    'self.test.mjs': "console.log('  ok 1 - x');\nconsole.log('self.test: 1 passed / 0 failed');\nprocess.exit(0);\n",
    'empty.test.mjs': '// まだ書いていない\n',
    'cut.test.mjs': `${GOOD}test('途中で抜ける', () => process.exit(0));\ntest('走らない', () => assert.equal(1, 2));\n`,
    'self-cut.test.mjs': "console.log('  ok 1 - x');\nprocess.exit(0);\nconsole.log('self-cut.test: 2 passed / 0 failed');\n",
  });
  assert.equal(r.code, 1, r.out);
  assert.deepEqual([...r.out.matchAll(/^不合格 (\S+): 検査を 1 件も報告していません/gm)].map((m) => m[1]).sort(), ['cut.test.mjs', 'empty.test.mjs', 'self-cut.test.mjs']);
  assert.equal(trial('unit.mjs', { 'README.md': 'テストなし' }).code, 1, '1 本も見つからないとき');
});

test('自分で数えるテストの、最後の行から件数を読む', () => {
  assert.equal(selfCount('  ok 1 - x\nkasan.test: 13 passed / 0 failed\n'), 13);
  assert.equal(selfCount('  ok 1 - x\n\n全61件 合格\n'), 61);
  assert.equal(selfCount('  ok - x\n  ok - y\n\n合格\n'), 2);
  for (const s of ['', '  ok 1 - x\n', 'a.test: 0 passed / 0 failed', 'a.test: 12 passed / 1 failed', '全0件 合格', '合格']) assert.equal(selfCount(s), 0, s);
});

test('通しのテストの「見送り」は、CI では不合格', () => {
  const files = { 'a/tests/a.e2e.cjs': "console.log('ok');\n", 'b/tests/b.e2e.cjs': "console.log('見送り: 用意がない');\nprocess.exit(3);\n" };
  const local = trial('e2e.mjs', files), ci = trial('e2e.mjs', files, { CI: 'true' });
  assert.equal(local.code, 0, local.out);
  assert.match(local.out, /2 本のうち不合格 0 本、見送り 1 本/);
  assert.equal(ci.code, 1, ci.out);
  assert.equal(trial('e2e.mjs', { 'README.md': 'テストなし' }).code, 1, '1 本も見つからないとき');
});
