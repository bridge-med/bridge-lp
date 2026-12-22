import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/data.js', import.meta.url), 'utf8');
const D = new Function(src + '; return { ENTRIES, CATEGORIES, ROLES };')();

test('現場の言葉は一意(保存データ kotoba_v1 はこの言葉を鍵にする)', () => {
  assert.equal(new Set(D.ENTRIES.map((e) => e.genba)).size, D.ENTRIES.length);
});

test('全件に文例と成り立つ条件があり、場面と職種の参照が切れていない', () => {
  for (const e of D.ENTRIES) {
    assert.ok(e.kotoba && e.rei && e.joken, e.genba);
    assert.ok(!e.rei.endsWith('。'), e.genba); // 出力側で句点を付ける
    assert.ok(D.CATEGORIES.some((c) => c.id === e.cat), e.genba);
    for (const r of e.roles || []) assert.ok(D.ROLES.some((x) => x.id === r), e.genba);
  }
});
