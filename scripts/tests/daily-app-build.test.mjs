// 公開中のキャリアログ(daily-app/)の本体に、確認を通らない送信が残っていないか。ブラウザは要らない。
// 本体は 3MB の圧縮済みファイルなので、元の書き出し(コミット cfb5d5cf)+台本(mobile/scripts/patch-web-build.mjs)と一字一句同じかで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scanText } from '../check-secrets.mjs';
import { OFF, PUBLISHED, aiIsOff, build, differences } from '../../mobile/scripts/patch-web-build.mjs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p.split('/').map(encodeURIComponent).join('/'), root), 'utf8');
const JS = 'daily-app/_expo/static/js/web/';
const made = build();
const entry = read(JS + made.entry);
const files = readdirSync(new URL('daily-app/', root), { recursive: true }).map((p) => `daily-app/${p}`);
const pages = files.filter((p) => p.endsWith('.html'));
const plain = (js) => js.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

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
  assert.ok(PUBLISHED.length >= 2 && !PUBLISHED.includes(made.entry));
  for (const name of PUBLISHED) {
    const old = read(JS + name);
    assert.ok(old.length < 2000 && !/fetch\(/.test(old), name);
    assert.ok(old.indexOf('send-consent.js?v=') > 0 && old.indexOf(made.entry) > old.indexOf('send-consent.js?v='), `${name}: 関門を先に読んでいない`);
  }
});

test('実際と違う説明が、画面の文に戻っていない', () => {
  const text = plain(entry);
  for (const s of ['AIはアプリ内で完結', 'データは端末内だけに保存', 'AIが発信ネタ', 'プレビューではデモ購入', '！']) { // 「！」は憲法 第19条
    assert.equal(text.includes(s), false, s);
    for (const p of pages) assert.equal(read(p).includes(s), false, `${p}: ${s}`);
  }
});

test('先に表示される HTML に、本体が濃くする前の色が残っていない', () => {
  // 字のオレンジ・薄い茶と、題名の上の小さい英字。本体が動くまでの間に、薄い字が出て色が変わるのを防ぐ
  for (const p of pages) for (const c of ['rgba(232,131,60,1.00)', 'rgba(154,138,116,1.00)', 'rgba(255,253,248,0.66)', 'Color:#DCCDB4']) assert.equal(read(p).includes(c), false, `${p}: ${c}`);
});

test('最初に読み込む書体は、画面で使うものだけ。使う書体は、どの画面でも読み込む', () => {
  // 日本語の書体は 1 本で 1〜4MB(圧縮後)ある。使わない 4 本まで読み込んでいて、開くのが遅くなっていた
  const fonts = [...read('mobile/lib/theme.ts').matchAll(/^  (\w+): '((?:Zen|Shippori)\w+)',$/gm)];
  assert.ok(fonts.length >= 6, `書体が ${fonts.length} 本しか見つからない`);
  for (const [, key] of fonts) assert.ok(new RegExp(`\\.fonts\\.${key}\\b`).test(entry), `どの画面でも使っていない: ${key}`);
  const want = fonts.map(([, , name]) => name).sort();
  const loads = entry.slice(entry.indexOf('.useFonts)({'), entry.indexOf('.font})', entry.indexOf('.useFonts)({')));
  assert.deepEqual([...loads.matchAll(/(\w+):\w\.\1/g)].map((m) => m[1]).sort(), want, '本体が読み込む書体');
  for (const p of pages) {
    const html = read(p);
    const got = [...html.matchAll(/@font-face\{font-family:"([^"]+)"/g)].map((m) => m[1]).filter((n) => n !== 'feather').sort();
    if (!got.length && /404|\+not-found|_sitemap/.test(p)) continue; // 部品が作る画面。書体の宣言がない
    assert.deepEqual(got, want, `${p}: 書体の宣言`);
    assert.deepEqual([...html.matchAll(/rel="preload"[^>]*\/((?:Zen|Shippori)\w+)\./g)].map((m) => m[1]).sort(), want, `${p}: 先に読み込む書体`);
  }
});

test('AI の関数を呼ぶ共有の合言葉が、公開するファイルに入っていない', () => {
  // 値は書かない。元の書き出し(公開リポジトリの履歴)から取り出し、どのファイルにも残っていないことだけを見る
  const value = execFileSync('git', ['show', 'cfb5d5cf:daily-app/_expo/static/js/web/entry-97f148486a945cd57083872e61e32de8.js'], { cwd: fileURLToPath(root), encoding: 'utf8', maxBuffer: 1 << 27 }).match(/appToken:\w+\(void 0\)\|\|'([^']+)'/)?.[1];
  assert.ok(value?.length > 20, '元の書き出しから、比べる値を取り出せない');
  const left = files.filter((p) => statSync(new URL(p.split('/').map(encodeURIComponent).join('/'), root)).isFile() && readFileSync(new URL(p.split('/').map(encodeURIComponent).join('/'), root), 'latin1').includes(value));
  assert.deepEqual(left, [], '公開済みの合言葉が残っているファイル');
  // 別の値に替えて入れ直しても落ちる
  assert.equal([...entry.matchAll(/appToken:\w+\(void 0\)\|\|''/g)].length, 1, '合言葉の既定値が空でない');
  const kinds = new Set(files.filter((p) => /\.(js|html|json)$/.test(p)).flatMap((p) => scanText(read(p)).map((f) => f.kind)));
  assert.deepEqual([...kinds].filter((k) => !['supabase-key', 'supabase-url-with-key'].includes(k)), [], '公開用の鍵のほかに、秘密情報の形がある');
});

test('外部の AI は止めてある。止めている間はボタンに札が付き、戻せば元の文になる', () => {
  // サーバーの側に、使う人の確認と回数の上限を足し、経営者が再開を決めたら、この行を変える
  assert.equal(aiIsOff(), true, 'AI_OFF が true でない');
  const [off, on] = [true, false].map((x) => { const b = build(x); return plain([...b.out].find(([p]) => p.endsWith(b.entry))[1]); });
  assert.equal(off.split('停止中').length > 10 && !on.includes('停止中'), true);
  for (const [, to] of OFF) assert.ok(off.includes(to) && !on.includes(to), to);
  // 使えない間は、使うコインの数を出さない。先に表示される HTML も同じ
  const coins = /1回2コイン|（1回 |残り ",\w+," コイン|残り <!-- -->\d+<!-- --> コイン/;
  assert.ok(coins.test(on) && !coins.test(off));
  for (const p of pages) assert.doesNotMatch(read(p), coins, p);
  assert.equal(plain(entry), off);
});
