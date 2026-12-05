import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { globToRegExp, loadPublishRules, classify, listRepoPaths } from '../pages-publish.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rules = (cfg) => loadPublishRules(repo, cfg);

test('glob: 星1つは1階層、星2つは階層をまたぐ、「星2つ+スラッシュ」は0階層以上', () => {
  assert.ok(globToRegExp('*/README.md').test('worklog/README.md'));
  assert.ok(!globToRegExp('*/README.md').test('a/b/README.md'));
  assert.ok(!globToRegExp('*/README.md').test('README.md'));
  assert.ok(globToRegExp('**/docs/**').test('clinic-flow-3d/docs/a/b.md'));
  assert.ok(globToRegExp('**/docs/**').test('docs/a.md'));
  assert.ok(!globToRegExp('**/docs/**').test('clinic-flow-3d/mydocs/a.md'));
  assert.ok(globToRegExp('**/*.test.*').test('x/y/z.test.mjs'));
  assert.ok(!globToRegExp('a.b').test('aXb'), '点は文字どおり');
});

test('分類: publish / private / excluded / unclassified と、keep の優先', () => {
  const r = rules({ top: { site: 'publish', 'index.html': 'publish', internal: 'private' }, exclude: ['**/docs/**', '*/README.md'], keep: [{ pattern: 'site/docs/public.html', reason: 'ページが読む' }] });
  assert.equal(r.statusOf('site/app.js'), 'publish');
  assert.equal(r.statusOf('index.html'), 'publish');
  assert.equal(r.statusOf('internal/memo.md'), 'private');
  assert.equal(r.statusOf('site/docs/audit.md'), 'excluded');
  assert.equal(r.statusOf('site/README.md'), 'excluded');
  assert.equal(r.statusOf('site/docs/public.html'), 'publish');
  assert.equal(r.statusOf('newdir/x.html'), 'unclassified');
});

test('未分類の直下・必須の欠落・理由のない keep・不正な値は errors になる', () => {
  const c = classify(['site/a.html', 'newdir/x.html', 'new.txt'], rules({ top: { site: 'publish' }, require: ['index.html'] }));
  assert.ok(c.errors.some((e) => /"newdir" が未分類/.test(e)));
  assert.ok(c.errors.some((e) => /"new\.txt" が未分類/.test(e)));
  assert.ok(c.errors.some((e) => /必須の "index\.html"/.test(e)));
  assert.deepEqual(c.publish, ['site/a.html'], '未分類は配信物に入れない');
  assert.ok(rules({ top: { a: 'publish' }, keep: [{ pattern: 'a/x' }] }).errors.some((e) => /reason がない/.test(e)));
  assert.ok(rules({ top: { a: 'public' } }).errors.length, 'publish / private 以外の値');
  assert.ok(classify(['a/x'], rules({ top: { a: 'publish', gone: 'private' } })).errors.some((e) => /"gone" はリポジトリに無い/.test(e)));
});

test('実物の設定: 全件が分類され、内部のものは配信されず、サイトに要るものは残る', () => {
  const r = loadPublishRules(repo);
  const c = classify(listRepoPaths(repo), r);
  assert.deepEqual(c.errors, []);
  const have = new Set(c.publish);
  for (const p of ['.nojekyll', '404.html', 'robots.txt', 'sitemap.xml', 'index.html', 'shared/bridge.css', 'shared/bridge.js', 'products/index.html',
    'cockpit-76a805/index.html', 'cockpit-76a805/ledger.json', 'keiri-76a805/index.html', 'growth-76a805/index.html', 'clinic-flow-3d/data/kb-r08.js']) {
    assert.ok(have.has(p), `配信物に ${p} が要る`);
  }
  const withheld = [/^\.claude\//, /^\.github\//, /^scripts\//, /^docs\//, /^CLAUDE\.md$/, /^CONSTITUTION\.md$/, /^image-prompts\.md$/, /^\.git(ignore|attributes)$/,
    /^mobile\//, /^mobile-pomodoro\//, /^tools\//, /^medical-kb\//, /^cockpit-76a805\/drafts\//, /^cockpit-76a805\/shiplog\.jsonl$/,
    /^[^/]+\/README\.md$/, /\/(docs|native|worker|tests|supabase)\//, /\.test\./];
  for (const p of c.publish) for (const re of withheld) assert.ok(!re.test(p), `${p} は配信しない(${re})`);
  assert.ok(c.dropped.length > 300, '配信しないファイルが落ちている');
});

test('prepare-pages: 配信物に内部のファイルが出ない。出力先が既にあれば何も書かない', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-pages-test-'));
  const out = join(dir, 'out');
  try {
    const r = spawnSync('node', [join(repo, 'scripts', 'prepare-pages.mjs'), 'https://bridge-med.jp', out], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    for (const p of ['.claude', '.github', 'scripts', 'docs', 'CLAUDE.md', 'CONSTITUTION.md', 'mobile', 'mobile-pomodoro', 'tools', 'medical-kb', 'cockpit-76a805/drafts', 'cockpit-76a805/shiplog.jsonl', 'clinic-flow-3d/docs', 'clinic-flow-3d/tests', 'worklog/README.md']) {
      assert.ok(!existsSync(join(out, p)), `${p} が配信物にある`);
    }
    for (const p of ['.nojekyll', 'index.html', '404.html', 'sitemap.xml', 'robots.txt', 'shared/bridge.js', 'images', 'cockpit-76a805/ledger.json']) {
      assert.ok(existsSync(join(out, p)), `${p} が配信物にない`);
    }
    const rules2 = loadPublishRules(repo);
    for (const name of readdirSync(out)) assert.equal(rules2.top[name], 'publish', `直下の ${name}`);
    const again = spawnSync('node', [join(repo, 'scripts', 'prepare-pages.mjs'), 'https://bridge-med.jp', out], { cwd: repo, encoding: 'utf8' });
    assert.notEqual(again.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
