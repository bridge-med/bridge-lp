/* 紹介ページ4つ(RehaBoard・HIM Quiz・StudyBoard・面接官の手帖)の形。
   第三者レビュー(2026-12-22)と独立監査(2026-12-23)で、4つとも「問題4枚・機能4枚・創業者の言葉」の同じ型で、
   成果物より説明が先に出ていた。実物が先・型を写さない・受け付けていない相談へ送らない、を保つ。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGES = ['rehaboard', 'him-quiz', 'study-board', 'interview-kit'];
const html = Object.fromEntries(PAGES.map((p) => [p, readFileSync(join(ROOT, p, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')]));
const main = (p) => { const m = html[p].match(/<main id="main">([\s\S]*)<\/main>/); assert.ok(m, `${p}: <main id="main"> がない`); return m[1]; };
const text = (s) => s.replace(/<[^>]+>/g, '');

/** webp の画素数(VP8・VP8L・VP8X) */
function webpSize(file) {
  const b = readFileSync(file), k = b.toString('latin1', 12, 16);
  if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (k === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}

for (const p of PAGES) {
  test(`${p}: 見出しの次に実物があり、始めるボタンはその後`, () => {
    const m = main(p), h1 = m.indexOf('<h1'), shot = m.indexOf('lp-shot'), cta = m.indexOf('class="buy-btn primary"');
    assert.ok(h1 >= 0 && h1 < shot && shot < cta, `h1 ${h1} / 実物 ${shot} / ボタン ${cta}`);
  });
  test(`${p}: 手描きの画面・同じ型の札・創業者の言葉を並べない`, () => {
    for (const c of ['mock-wrap', 'problem-item', 'feat-item', 'phil-card', 'ba-grid', 'founder-quote']) assert.ok(!main(p).includes(c), c);
    assert.doesNotMatch(text(main(p)), /[\u26A0\u2600-\u26FF\u{1F300}-\u{1FAFF}]/u, '絵文字');
  });
  test(`${p}: 受け付けていない相談・依頼へ送らない`, () => {
    assert.doesNotMatch(main(p), /href="[^"]*(community|services)\//);
    assert.doesNotMatch(text(main(p)), /相談する|依頼する|お問い合わせはこちら/);
  });
  test(`${p}: 画像の width・height は、ファイルの画素数と同じ(読み込みで本文が動かない)`, () => {
    const tags = [...main(p).matchAll(/<(?:img|source)\b[^>]*?(?:src|srcset)="\.\.\/(images\/products\/[^"]+\.webp)"[^>]*>/g)].filter(([t]) => !t.includes('data-src'));
    assert.ok(tags.length >= 2);
    for (const [t, f] of tags) {
      assert.ok(existsSync(join(ROOT, f)), f);
      assert.deepEqual([+t.match(/width="(\d+)"/)[1], +t.match(/height="(\d+)"/)[1]], webpSize(join(ROOT, f)), f);
    }
  });
}

test('4つの紹介は、章の見出しと並びを互いに写さない', () => {
  const heads = PAGES.map((p) => [...main(p).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => text(m[1]).trim()).filter((t) => !/^(使う前に|買う前に)$/.test(t)));
  const all = heads.flat();
  assert.equal(new Set(all).size, all.length, all.join(' / '));
  for (const h of heads) assert.ok(h.length <= 5, h.join(' / '));
});

test('HIM Quiz の1問: 選択肢の値と、説明にある割り算が合い、正解は1つ', () => {
  const opts = [...main('him-quiz').matchAll(/<button type="button" data-note="([^"]*)"( data-ok)?>([\d.]+)％<\/button>/g)];
  assert.equal(opts.length, 5);
  assert.equal(opts.filter((o) => o[2]).length, 1);
  for (const [, note, ok, v] of opts) {
    const [a, b] = ok ? [252, 280] : note.match(/\((\d+)÷(\d+)\)/).slice(1).map(Number);
    assert.equal((a / b * 100).toFixed(1), v);
  }
});
