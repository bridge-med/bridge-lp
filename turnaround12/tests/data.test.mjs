import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { TA_EVENTS, TA_FIRST_EVENT, TA_LAST_EVENT, TA_CHECKS } = createRequire(import.meta.url)('../app/data.js');

test('どの出来事にも、実務で確かめる項目がある', () => {
  const ids = [TA_FIRST_EVENT, TA_LAST_EVENT, ...TA_EVENTS].map((e) => e.id);
  assert.deepEqual(Object.keys(TA_CHECKS).sort(), [...ids].sort());
});

test('以前の版の記録(idなし)は場面の名で引けるので、場面の名は重ならない', () => {
  const scenes = [TA_FIRST_EVENT, TA_LAST_EVENT, ...TA_EVENTS].map((e) => e.scene);
  assert.equal(new Set(scenes).size, scenes.length);
});

test('医師が不在の週の選択肢に、医師なしでできない診療行為を入れない', () => {
  const ev = TA_EVENTS.find((e) => e.id === 'academic');
  assert.equal(ev.choices.length, 3);
  assert.doesNotMatch(ev.choices.map((c) => c.label + c.result).join(''), /リハ|処置/);
  assert.match(TA_CHECKS.academic, /医師が不在の日に、できない診療行為を院長と確かめる/);
});

test('施設基準の要件割れは、その月の算定分の扱いを確認する', () => {
  assert.match(TA_EVENTS.find((e) => e.id === 'kijun').choices[0].result, /算定分の扱い\(返還を含む\)を地方厚生局に確認/);
});
