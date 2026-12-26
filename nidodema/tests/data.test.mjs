import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { DEPTS, TASKS, CLASSES, WHY } = createRequire(import.meta.url)('../app/data.js');

test('すべての項目に、分類と理由と最初の一歩がある', () => {
  for (const d of DEPTS) for (const t of TASKS[d.id]) {
    assert.ok(CLASSES[t.cls] && WHY[t.id] && t.step, t.id);
  }
});

test('理由の宛先は、実在する項目だけ(保存データのidを変えていない)', () => {
  const ids = DEPTS.flatMap((d) => TASKS[d.id].map((t) => t.id));
  assert.deepEqual(Object.keys(WHY).sort(), [...ids].sort());
  assert.equal(ids.length, 44);
});

test('訪問先の順路を地図アプリに入れる案は、事業所が認めた端末とアカウントに限る', () => {
  const data = readFileSync(new URL('../app/data.js', import.meta.url), 'utf8');
  assert.match(data, /id: 'h6'[\s\S]{0,120}事業所が認めた端末とアカウントで/);
});
