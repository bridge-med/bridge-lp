import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PMI_QUESTIONS, PMI_CHECKS, PMI_EXTRA_CHECKS, PMI_TYPES } = createRequire(import.meta.url)('../app/data.js');

test('確認リストは場面と1対1', () => assert.equal(PMI_CHECKS.length, PMI_QUESTIONS.length));
test('雇用契約と、就業規則・36協定・診療録の引き継ぎも確かめる', () => {
  assert.match(PMI_EXTRA_CHECKS.join(''), /雇用契約と労働条件の引き継ぎ/);
  assert.match(PMI_EXTRA_CHECKS.join(''), /就業規則、36協定、診療録の引き継ぎ/);
});
test('どの場面も、選んだ行動をタイプから一つに引ける(保存は回答のタイプだけ)', () => {
  for (const q of PMI_QUESTIONS) {
    const types = q.choices.map((c) => c.type);
    assert.equal(new Set(types).size, types.length, q.scene);
    for (const t of types) assert.ok(PMI_TYPES[t], t);
  }
});
