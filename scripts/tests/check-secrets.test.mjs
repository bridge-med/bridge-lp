import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { scanText, looksSecret, checkSecrets } from '../check-secrets.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/* 見本の鍵は実行時に組み立てる(このファイル自身が検査に掛からないように。どれも実在しない値) */
const R = (n, seed = 'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7cF0hL') => seed.repeat(Math.ceil(n / seed.length)).slice(0, n);
const kinds = (text) => [...new Set(scanText(text).map((f) => f.kind))].sort();

test('鍵の形を種類ごとに拾う', () => {
  assert.deepEqual(kinds('-----BEGIN RSA ' + 'PRIVATE KEY-----'), ['private-key']);
  assert.deepEqual(kinds('-----BEGIN ' + 'PRIVATE KEY-----'), ['private-key']);
  assert.deepEqual(kinds('x = sk-' + 'ant-' + R(40)), ['anthropic-key']);
  assert.deepEqual(kinds('AK' + 'IA' + 'ABCDEFGHIJKLMNOP'), ['aws-access-key']);
  assert.deepEqual(kinds('gh' + 'p_' + R(36)), ['github-token']);
  assert.deepEqual(kinds('github' + '_pat_' + R(40)), ['github-token']);
  assert.deepEqual(kinds('xox' + 'b-123456789012-' + R(20)), ['slack-token']);
  assert.deepEqual(kinds('sk' + '_live_' + R(24)), ['stripe-key']);
  assert.deepEqual(kinds('ey' + 'J' + R(20) + '.ey' + 'J' + R(30) + '.' + R(30)), ['jwt']);
  assert.deepEqual(kinds('sb' + '_publishable_' + R(30)), ['supabase-key']);
});

test('名前への長い文字列の代入を拾う(引用つき・|| の既定値・minify 後・.env の形)', () => {
  const v = R(32);
  for (const line of [
    `const apiKey = "${v}";`,
    `password: '${v}',`,
    `  appToken: clean(process.env.EXPO_PUBLIC_APP_TOKEN) || '${v}',`,
    `appToken:f(void 0)||"${v}",`,
    `"client_secret": "${v}"`,
    `APP_SHARED_SECRET=${v}`,
    `//registry.example/:_authToken=${v}`,
  ]) assert.deepEqual(kinds(line), ['assigned-secret'], line.replace(v, '<v>'));
});

test('鍵でないものは拾わない(置き場所の名前・説明・プレースホルダ・短い値)', () => {
  for (const line of [
    "const TOKEN_KEY = 'bridge-worklog-token-v2';",
    "token: 'short1',",
    'password: "ここにパスワードを入れてください(8文字以上)"',
    "apiKey: process.env.API_KEY ?? '',",
    'APP_SHARED_SECRET=a-long-random-string-you-choose',
    'GEMINI_API_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    "secret: '${{ secrets.EXPO_TOKEN }}'",
    "const tokens = text.split(' ');",
    'https://example.supabase.co を使う',
  ]) assert.deepEqual(kinds(line), [], line);
  assert.equal(looksSecret('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'), false);
  assert.equal(looksSecret(R(32)), true);
});

test('Supabase の URL は、同じファイルに鍵があるときだけ組として拾う', () => {
  const url = 'https://' + 'abcdefghijklmnopqrst' + '.supabase.co';
  assert.deepEqual(kinds(`const u = '${url}';`), []);
  assert.deepEqual(kinds(`const u = '${url}';\nconst k = 'sb` + `_publishable_${R(30)}';`), ['supabase-key', 'supabase-url-with-key']);
});

test('検出は値を持ち出さない(行番号・種類・行のハッシュだけ)', () => {
  const v = R(40);
  const found = scanText(`a\nconst secret = "${v}";\n`);
  assert.equal(found.length, 1);
  assert.deepEqual(Object.keys(found[0]).sort(), ['hash', 'kind', 'line']);
  assert.equal(found[0].line, 2);
  assert.match(found[0].hash, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(found).includes(v));
});

test('リポジトリの走査: 業務ファイル・鍵ファイル・allow・businessFiles', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-secrets-test-'));
  try {
    const v = R(32);
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'sources'));
    writeFileSync(join(dir, 'src', 'env.js'), `export const token = "${v}";\n`);
    writeFileSync(join(dir, 'src', 'ok.js'), 'export const a = 1;\n');
    writeFileSync(join(dir, '実績.xlsx'), 'x');
    writeFileSync(join(dir, 'sources', 'public.pdf'), 'x');
    writeFileSync(join(dir, '.env'), 'A=1\n');
    writeFileSync(join(dir, '.env.example'), 'A=\n');
    writeFileSync(join(dir, 'server.pem'), 'x');
    const paths = ['src/env.js', 'src/ok.js', '実績.xlsx', 'sources/public.pdf', '.env', '.env.example', 'server.pem', 'gone.js'];
    const r = checkSecrets(dir, { paths, config: { businessFiles: [{ pattern: 'sources/**', reason: '公開資料' }] } });
    const got = r.findings.map((f) => `${f.path}:${f.kind}`).sort();
    assert.deepEqual(got, ['.env:key-file', 'server.pem:key-file', 'src/env.js:assigned-secret', '実績.xlsx:business-file']);
    assert.ok(!r.violations.join('\n').includes(v), '表示に値が出ない');
    const hash = r.findings.find((f) => f.kind === 'assigned-secret').hash;
    const allowed = checkSecrets(dir, { paths: ['src/env.js'], config: { allow: [{ path: 'src/env.js', kind: 'assigned-secret', hash, reason: '見本' }] } });
    assert.deepEqual(allowed.violations, []);
    const stale = checkSecrets(dir, { paths: ['src/ok.js'], config: { allow: [{ path: 'src/env.js', kind: 'assigned-secret', hash, reason: '見本' }] } });
    assert.equal(stale.unused.length, 1, '使われなかった allow は知らせる');
    const noReason = checkSecrets(dir, { paths: ['src/ok.js'], config: { allow: [{ path: 'src/env.js', kind: 'assigned-secret', hash }] } });
    assert.equal(noReason.violations.length, 1, '理由のない allow は違反');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('実物: いまのリポジトリで検出なし。単体でも走り、値を出さない', () => {
  const r = spawnSync('node', [join(repo, 'scripts', 'check-secrets.mjs')], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^OK/m);
});
