import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const F = require('../app/format.js');
const src = readFileSync(new URL('../app/data.js', import.meta.url), 'utf8');
const D = new Function(src + '; return { QUESTIONS, CATEGORIES, INTERVIEW };')();
const resume = (a) => F.formatResume(a, D.QUESTIONS, D.CATEGORIES);
const interview = (a) => F.formatInterview(a, D.QUESTIONS, D.CATEGORIES, D.INTERVIEW);

// 架空の例。保存データ tanaoroshi_v1 の answers と同じ形
const answers = {
  0: { scene: '外来で', action: '手順を先に伝えた。', change: '表情がやわらいだ', later: false },
  6: { scene: '', action: '', change: '新人が一人でできるようになった。', later: false },
  9: { scene: '', action: '', change: '', later: true },
};

test('答えをカテゴリごとの箇条書きにする', () => {
  assert.equal(resume(answers),
    '【患者・利用者対応】\n・外来で、手順を先に伝えた。表情がやわらいだ。\n\n【後輩指導・教育】\n・新人が一人でできるようになった。');
});

test('変化だけの回答で「・。」を作らない', () => {
  assert.ok(!resume(answers).includes('・。'));
  assert.ok(!interview(answers).includes('\n。'));
  assert.ok(!interview(answers).includes('その結果、新人'));
});

test('下書き印だけの回答は出力に含めない', () => {
  assert.ok(!resume(answers).includes('業務改善'));
});

test('later の無い旧い形の保存データも読める', () => {
  assert.equal(resume({ 1: { scene: '退院前に', action: '説明した' } }), '【患者・利用者対応】\n・退院前に、説明した。');
});
