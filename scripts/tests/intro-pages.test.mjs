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

test('「それで十分」の一文は、4ページのうち1ページだけ(第29条: 同じ一文を別のページへ写さない)', () => {
  assert.deepEqual(PAGES.filter((p) => text(html[p]).includes('それで十分')), ['interview-kit']);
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

/* 本体の新しい版(study-board d3eafd3・interview-kit 4b80693・him-quiz 9dca2ae)に合わせた事実 */
for (const p of ['study-board', 'interview-kit', 'him-quiz']) {
  test(`${p}: 保存の説明と同じ段落に、Safari で記録が消えることと控えの書き出しを書く(閉じた注記の中だけにしない)`, () => {
    const open = main(p).replace(/<details[\s\S]*?<\/details>/g, '');
    const para = [...open.matchAll(/<(p|dd)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => text(m[2])).filter((t) => /ブラウザ(の中)?にだけ保存/.test(t)).join('\n');
    assert.ok(para, '保存の説明がない');
    assert.match(para, /iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。間が空くときは、控えを書き出しておいてください。/);
  });
}
test('Reha Checklist の案内: 保存の説明と同じ段落に、Safari で回答が消えることと書き出しを書く', () => {
  const g = readFileSync(join(ROOT, 'products/guide/reha-checklist/index.html'), 'utf8');
  const para = [...g.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1])).find((t) => t.includes('ブラウザの中にだけ保存'));
  assert.match(para ?? '', /Safari では、7日ほど開かないと、回答が自動で消えることがあります。.*書き出しておいてください。/);
});
test('StudyBoard・面接官の手帖: いまの本体にない画面や、変わる前の言葉を書かない', () => {
  assert.doesNotMatch(html['study-board'], /ヒートマップ|円グラフ|手薄|ダッシュボード|科目バランス/);
  assert.doesNotMatch(html['interview-kit'], /5軸|文化適合|物理的に/);
  assert.match(text(main('interview-kit')), /5項目の採点/);
});
test('StudyBoard: 「30分」を押す前と後の表は、時間が30分ずつ、記録した日が1日ふえる', () => {
  const min = (t) => { const m = t.match(/^(?:(\d+)時間)?(?:(\d+)分)?$/); return m && t ? (+m[1] || 0) * 60 + (+m[2] || 0) : null; };
  const rows = [...main('study-board').matchAll(/<tr><th scope="row">([^<]+)<\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)].map((m) => m.slice(1, 4));
  assert.equal(rows.length, 4);
  for (const [name, a, b] of rows) {
    if (/日$/.test(a)) assert.equal(parseInt(b, 10) - parseInt(a, 10), 1, name);
    else assert.equal(min(b) - min(a), 30, name);
  }
});
