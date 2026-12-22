import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app/store.js', import.meta.url), 'utf8');
const KEY = 'bridge-growth-v1';

function load(initial) {
  const data = new Map(Object.entries(initial || {}));
  const window = {
    localStorage: {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k),
      key: (i) => [...data.keys()][i],
      get length() { return data.size; },
    },
  };
  vm.runInNewContext(src, { window, console });
  window.GrowthStore.init();
  return { S: window.GrowthStore, data };
}
const old = JSON.stringify({ v: 1, worklogs: [{ id: 'a', date: '2026-10-01', title: '架空の例' }], settings: { monthlyGoal: 5000 } });

test('以前の版の保存データはそのまま読み、サンプル扱いにしない', () => {
  const { S } = load({ [KEY]: old });
  assert.equal(S.worklogs().length, 1);
  assert.equal(S.settings().monthlyGoal, 5000);
  assert.ok(!S.settings().demo);
});

test('初回はサンプルの印が付き、空にすると外れる', () => {
  const { S } = load();
  assert.equal(S.settings().demo, true);
  S.clearAll();
  assert.equal(S.worklogs().length, 0);
  assert.ok(!S.settings().demo);
});

test('読めないデータは退避してから初期化する', () => {
  for (const raw of ['{broken', '{"worklogs":"x"}']) {
    const { S, data } = load({ [KEY]: raw });
    assert.equal(data.get(KEY + '.broken'), raw);
    assert.equal(S.brokenData(), raw);
  }
});

test('書き出したJSONを読み戻せる。形が違えば今のデータを変えない', () => {
  const { S } = load({ [KEY]: old });
  const out = S.exportJson();
  S.clearAll();
  S.importJson(out);
  assert.equal(S.worklogs()[0].id, 'a');
  assert.throws(() => S.importJson('{"worklogs":null}'));
  S.importJson('{"worklogs":[null],"tasks":"x"}');
  assert.equal(S.worklogs().length, 0);
  assert.equal(S.all ? S.all('tasks').length : S.tasks().length, 0);
});

test('サンプルだけを消し、自分の記録と手を加えたサンプルは残す', () => {
  const first = load();
  const seeded = first.data.get(KEY);
  // 旧版の利用者(印がない)でも見分ける
  const legacy = JSON.parse(seeded);
  delete legacy.settings.demo;
  const { S } = load({ [KEY]: JSON.stringify(legacy) });
  assert.ok(S.sampleCount() > 10);
  S.add('worklogs', { date: '2026-12-22', title: '自分の記録' });
  const edited = S.all('ideas')[0];
  S.update('ideas', edited.id, { priceIdea: '変えた' });
  S.removeSamples();
  assert.equal(S.worklogs().map((w) => w.title).join(), '自分の記録');
  assert.equal(S.all('ideas').map((i) => i.id).join(), edited.id);
  assert.equal(S.sampleCount(), 0);
});

test('2回目の退避で前の退避を上書きしない', () => {
  const { data } = load({ [KEY]: '{second', [KEY + '.broken']: '{first' });
  const kept = [...data].filter(([k]) => k.startsWith(KEY + '.broken')).map(([, v]) => v).sort();
  assert.equal(kept.join(), ['{first', '{second'].sort().join());
});
