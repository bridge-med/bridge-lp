// 定期実行が使う .github/scripts の 2 本。失敗したのに緑になる・空の一覧で上書きする、を防ぐ。通信はしない(gh は偽物)。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { ROOT } from '../quality/files.mjs';

const inTemp = (fn) => { const d = mkdtempSync(join(tmpdir(), 'bot-')); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const SCRIPTS = join(ROOT, '.github/scripts');

const item = (title, link, image = 'https://assets.st-note.com/production/a.png') => `<item><title>${title}</title><link>${link}</link><pubDate>Wed, 04 Nov 2026 19:00:00 +0900</pubDate><description>架空の本文</description><media:thumbnail>${image}</media:thumbnail></item>`;
/** RSS を渡して変換し、終了コードと、書かれた一覧(書かれなければ null)を返す */
const convert = (items) => inTemp((d) => {
  writeFileSync(join(d, 'in.xml'), `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>${items.join('')}</channel></rss>`);
  const r = spawnSync('python3', [join(SCRIPTS, 'rss-to-json.py'), join(d, 'in.xml'), join(d, 'out.json')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  return { code: r.status, out: r.stdout + r.stderr, feed: existsSync(join(d, 'out.json')) ? JSON.parse(readFileSync(join(d, 'out.json'), 'utf8')) : null };
});

test('note の一覧: 読めた記事だけを書き、note の外のリンクと画像は受け取らない', () => {
  const r = convert([item('架空の記事', 'https://note.com/x/n/n1'), item('仕込み', 'javascript:alert(1)'), item('よその場所', 'https://note.com.example.invalid/x'), item('画像がよそ', 'https://note.com/x/n/n2', 'http://example.invalid/a.png')]);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(r.feed.items.map((i) => [i.title, i.url, i.thumbnail]), [
    ['架空の記事', 'https://note.com/x/n/n1', 'https://assets.st-note.com/production/a.png'],
    ['画像がよそ', 'https://note.com/x/n/n2', ''],
  ]);
});

test('note の一覧: 1 件も読めないときは、いまの一覧を残して失敗する', () => {
  for (const items of [[], [item('仕込み', 'javascript:alert(1)')]]) {
    const r = convert(items);
    assert.notEqual(r.code, 0, r.out);
    assert.equal(r.feed, null, '一覧を書いてしまった');
  }
});

/** 偽の gh で配信を起こす。answers は、見に行くたびに返す状態(最後のものを返し続ける) */
const deploy = (answers, { start = 0 } = {}) => inTemp((d) => {
  writeFileSync(join(d, 'answers'), answers.join('\n') + '\n');
  writeFileSync(join(d, 'gh'), `#!/usr/bin/env bash
echo "$*" >> "${d}/calls"
case "$1 $2" in
  "workflow run") exit ${start} ;;
  "run list") head -1 "${d}/answers"; [ "$(wc -l < "${d}/answers")" -gt 1 ] && sed -i 1d "${d}/answers"; exit 0 ;;
esac
exit 9
`);
  chmodSync(join(d, 'gh'), 0o755);
  const r = spawnSync('bash', [join(SCRIPTS, 'deploy-and-wait.sh')], { encoding: 'utf8', env: { ...process.env, PATH: d + delimiter + process.env.PATH, GITHUB_REPOSITORY: 'example/example', WAIT_TRIES: '4', WAIT_SECONDS: '0' } });
  return { code: r.status, out: r.stdout + r.stderr, calls: readFileSync(join(d, 'calls'), 'utf8').trim().split('\n') };
});

test('配信: 終わるまで待ち、成功だけを成功にする', () => {
  const ok = deploy(['', 'queued  https://x/1', 'in_progress  https://x/1', 'completed success https://x/1']);
  assert.equal(ok.code, 0, ok.out);
  assert.equal(ok.calls[0], 'workflow run deploy.yml --repo example/example --ref master');
  assert.equal(ok.calls.length, 5);
  assert.match(ok.calls[1], /--event workflow_dispatch --branch master --created >=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ /);
  for (const c of ['failure', 'timed_out', 'startup_failure', 'action_required']) {
    const ng = deploy([`completed ${c} https://x/1`]);
    assert.equal(ng.code, 1, c); assert.match(ng.out, /::error::配信に失敗しました/);
  }
  assert.equal(deploy(['completed cancelled https://x/1']).code, 0, 'あとの配信に置き換わったとき');
});

test('配信: 起こせない・結果が分からないときは失敗にする', () => {
  const ng = deploy(['completed success https://x/1'], { start: 1 });
  assert.notEqual(ng.code, 0); assert.equal(ng.calls.length, 1, '起こせなかったのに待ちに行った');
  const slow = deploy(['in_progress  https://x/1']);
  assert.equal(slow.code, 1); assert.match(slow.out, /結果を確かめられませんでした/);
});

test('定期実行は、配信をこのスクリプトから起こす(結果を捨てる呼び方をしない)', () => {
  for (const f of ['refresh-note-feed', 'weekly-ledger']) {
    const y = readFileSync(join(ROOT, `.github/workflows/${f}.yml`), 'utf8');
    assert.match(y, /run: bash \.github\/scripts\/deploy-and-wait\.sh/, f);
    assert.doesNotMatch(y, /\/dispatches/, f);
  }
});
