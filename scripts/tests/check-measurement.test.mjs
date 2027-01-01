import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEventNames, checkInternalUtm, checkDocNames, isOwnLink, EVENT_NAME_MAX } from '../check-measurement.mjs';

const names = (html) => checkEventNames(html).map(v => v.ref);
const a = (attr) => `<a href="https://example.com/" ${attr}>x</a>`;

test('操作の計測の名前: 既存の名前と、規約の形(<面>-<操作>、<出どころ>-to-<行き先>、番号つき)は通る', () => {
  for (const n of ['compass-start', 'compass-result', 'rehaboard-purchase', 'pack-inquiry', 'rehaboard-demo-open', 'him-quiz-open',
    'medops-template-t02', 'manager-template-t03', 'a001-to-rehaboard', 'medops-to-rehaboard', 'manager-check-start', 'manager-check-complete', 'manager-to-pack']) {
    assert.deepEqual(names(a(`data-goatcounter-click="${n}"`)), [], n);
  }
  assert.deepEqual(names(a(`data-goatcounter-click='starter-consult' data-goatcounter-title="題"`)), []);
  assert.deepEqual(names('<a href="x">名前のないリンク</a>'), []);
});

test('操作の計測の名前: 1 語・大文字・アンダースコア・スラッシュ・空・空白・組み立ての跡・長すぎは落ちる', () => {
  for (const n of ['purchase', 'Rehaboard-Purchase', 'rehaboard_purchase', '/rehaboard-purchase', '', 'rehaboard purchase', 'rehaboard-', '-open', 'a--b', '${id}-open', 'medops-template-{{id}}', '購入-open']) {
    assert.equal(names(a(`data-goatcounter-click="${n}"`)).length, 1, JSON.stringify(n));
  }
  const long = 'a-' + 'b'.repeat(EVENT_NAME_MAX - 1);
  assert.equal(long.length, EVENT_NAME_MAX + 1);
  assert.equal(names(a(`data-goatcounter-click="${long}"`)).length, 1);
  assert.deepEqual(names(a(`data-goatcounter-click="${long.slice(0, EVENT_NAME_MAX)}"`)), []);
  assert.equal(names(a('data-goatcounter-click=Bad')).length, 1, '引用符なしの値も見る');
  assert.deepEqual(names(`<!-- ${a('data-goatcounter-click="Bad"')} -->`), [], 'コメントの中は見ない');
});

test('サイト内リンクの utm: 相対の道と自サイトのホストは落ち、他サイトと utm のないリンクは通る', () => {
  const utm = (href) => checkInternalUtm(`<a href="${href}">x</a>`).length;
  assert.equal(utm('../rehaboard/?utm_source=x'), 1);
  assert.equal(utm('rehaboard/index.html?a=1&amp;utm_medium=social'), 1);
  assert.equal(utm('/bridge-lp/medops/?utm_campaign=c'), 1);
  assert.equal(utm('https://bridge-med.jp/rehaboard/?utm_source=note'), 1);
  assert.equal(utm('https://www.bridge-med.jp/?utm_source=note'), 1);
  assert.equal(utm('https://bridge-med.github.io/rehaboard-demo/?utm_source=lp'), 1);
  assert.equal(utm('https://note.com/x/n/abc?utm_source=bridge'), 0, '他サイトへのリンクは、この検査の外');
  assert.equal(utm('../rehaboard/'), 0);
  assert.equal(utm('../rehaboard/?ref=top'), 0);
  assert.equal(utm('mailto:a@example.com?subject=utm_source=x'), 0);
  assert.equal(checkInternalUtm('<!-- <a href="../x/?utm_source=x">x</a> -->').length, 0);
});

test('自サイトのリンクの判定', () => {
  assert.equal(isOwnLink('../a/'), true);
  assert.equal(isOwnLink('//bridge-med.jp/a/'), true);
  assert.equal(isOwnLink('https://BRIDGE-MED.jp/a/'), true);
  assert.equal(isOwnLink('https://bridge-med.jp.example.com/'), false);
  assert.equal(isOwnLink('#top'), false);
  assert.equal(isOwnLink('tel:000'), false);
});

test('文書の表と HTML の名前: 表にない名前と、種類の数の食い違いは落ちる', () => {
  const doc = '| `him-quiz-open` | x |\n| `medops-template-<名前>`(2 種) | x |\n本文の `other-open` は数えない';
  assert.deepEqual(checkDocNames(doc, ['him-quiz-open', 'medops-template-a', 'medops-template-b']), []);
  assert.deepEqual(checkDocNames(doc, ['medops-template-a', 'medops-template-b', 'other-open']).map((v) => v.ref), ['other-open']);
  assert.deepEqual(checkDocNames(doc, ['medops-template-a']).map((v) => v.ref), ['medops-template-<名前>']);
});
