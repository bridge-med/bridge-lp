// 公開中のキャリアログ(daily-app/)の本体に、確認を通らない送信が残っていないか。ブラウザは要らない。
// 本体は 3MB の圧縮済みファイルなので、元の書き出し(コミット cfb5d5cf)+台本(mobile/scripts/patch-web-build.mjs)と一字一句同じかで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { build, differences } from '../../mobile/scripts/patch-web-build.mjs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p.split('/').map(encodeURIComponent).join('/'), root), 'utf8');
const JS = 'daily-app/_expo/static/js/web/';
const made = build();
const entry = read(JS + made.entry);
const pages = readdirSync(new URL('daily-app/', root), { recursive: true }).map((p) => `daily-app/${p}`).filter((p) => p.endsWith('.html'));

test('公開する中身が、元の書き出しと台本から作ったものと同じ', () => {
  assert.deepEqual(differences(made), []);
});

test('本文を送る口は、関門を通る 1 か所だけ', () => {
  assert.equal(entry.split('globalThis.__sendWithConsent(').length - 1, 1);
  // ほかに本文を送れるのは、通知の登録の 2 か所だけ。送るのは端末の札と版の情報で、書いた文は入らない(Web では呼ばれない)
  const posts = [...entry.matchAll(/fetch\((\w+),\{[^}]*body:JSON\.stringify\((\w+)\)|fetch\([^;]{0,200}body:/g)].map((m) => entry.slice(m.index - 420, m.index + m[0].length));
  assert.equal(posts.length, 2, posts.map((x) => x.slice(-120)).join('\n'));
  assert.ok(posts[0].includes('T={type:O,deviceId:y.toLowerCase(),development:_,appId:w,deviceToken:l(s),projectId:R}'));
  assert.ok(posts[1].includes('d={deviceId:s.toLowerCase(),development:c,deviceToken:n.data,appId:e.applicationId,type:h(n)}'));
  for (const api of ['XMLHttpRequest(', 'sendBeacon(', 'new WebSocket(', 'new EventSource(']) assert.equal(entry.includes(api), false, api);
});

test('どの画面も、関門を先に読み、版の印が中身と合っている', () => {
  const gate = createHash('md5').update(read('daily-app/send-consent.js')).digest('hex').slice(0, 8);
  assert.equal(made.entry, `entry-${createHash('md5').update(entry).digest('hex')}.js`);
  assert.ok(pages.length >= 30, `画面が ${pages.length} 枚しかない`);
  for (const p of pages) {
    const src = [...read(p).matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(src, [`/bridge-lp/daily-app/send-consent.js?v=${gate}`, `/bridge-lp/${JS}${made.entry}`], p);
  }
});

test('前に公開した本体の名前は、いまの版を読む入口になっている', () => {
  const old = read(JS + 'entry-97f148486a945cd57083872e61e32de8.js');
  assert.ok(old.length < 2000 && !/fetch\(/.test(old));
  assert.ok(old.indexOf('send-consent.js?v=') > 0 && old.indexOf(made.entry) > old.indexOf('send-consent.js?v='), '関門を先に読んでいない');
});

test('実際と違う説明が、画面の文に戻っていない', () => {
  const plain = entry.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  for (const s of ['AIはアプリ内で完結', 'データは端末内だけに保存', 'AIが発信ネタ', 'プレビューではデモ購入']) {
    assert.equal(plain.includes(s), false, s);
    for (const p of pages) assert.equal(read(p).includes(s), false, `${p}: ${s}`);
  }
});
