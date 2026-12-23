import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const E = require('../app/engine.js');
const src = readFileSync(new URL('../app/data.js', import.meta.url), 'utf8');
const D = new Function(src + '; return { MOYA_TYPES, MOYA_TYPE_ORDER, MOYA_QUESTIONS, MOYA_SUPPORT };')();
const order = D.MOYA_TYPE_ORDER;

test('最多のタイプが結果。同点は後に選んだ方', () => {
  assert.equal(E.computeResult(['unseen', 'unseen', 'busy'], order).primaryId, 'unseen');
  assert.equal(E.computeResult(['unseen', 'busy'], order).primaryId, 'busy');
});

test('3タイプ以上の同点は複合型', () => {
  const r = E.computeResult(['unseen', 'busy', 'growth'], order);
  assert.equal(r.isComposite, true);
  assert.equal(r.primaryId, 'growth');
  assert.equal(r.secondaryId, 'busy');
});

const offers = E.countOffers(D.MOYA_QUESTIONS, order);

test('選択肢に出てくる回数の少ないタイプも、選んだ割合が高ければ結果になる', () => {
  assert.ok(offers.unseen > offers.busy, '前提: 出てくる回数はタイプで違う');
  // 忙しすぎ: 出てきた4回のうち3回。評価されない: 出てきた10回のうち4回
  const r = E.computeResult(['unseen', 'unseen', 'busy', 'busy', 'unseen', 'relation', 'busy', 'swayed', 'growth', 'unseen'], order, offers);
  assert.equal(r.primaryId, 'busy');
});

test('どのタイプの悩みでも、6割の場面で選べば、過半の人がそのタイプになる', () => {
  let seed = 20261223;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const own of order) {
    let hit = 0;
    for (let i = 0; i < 4000; i++) {
      const a = D.MOYA_QUESTIONS.map((q) => {
        if (q.choices.some((c) => c.type === own) && rnd() < 0.6) return own;
        const rest = q.choices.filter((c) => c.type !== own);
        return rest[Math.floor(rnd() * rest.length)].type;
      });
      const r = E.computeResult(a, order, offers);
      if (r.primaryId === own) hit++;
    }
    assert.ok(hit / 4000 > 0.55, `${own} ${hit / 4000}`);
  }
});

test('2つのタイプが並んだときは、もう1つも伝える', () => {
  const r = E.computeResult(['unseen', 'swayed', 'unseen', 'swayed', 'unseen', 'swayed', 'unseen', 'swayed', 'unseen', 'swayed'], order, offers);
  assert.deepEqual([r.primaryId, r.alsoId, r.isComposite].map(String).sort(), ['false', 'swayed', 'unseen']);
});

test('以前の版の途中保存(moyamoyaShindan_v1)を読める', () => {
  const raw = JSON.stringify({ answers: ['unseen', 'busy'] });
  assert.deepEqual(E.parseAnswers(raw, D.MOYA_TYPES, 1, 9), ['unseen', 'busy']);
});

test('壊れた保存・知らないID・問数の外は読まない', () => {
  for (const raw of [null, 'x', '{}', '{"answers":[]}', '{"answers":["toString"]}']) {
    assert.equal(E.parseAnswers(raw, D.MOYA_TYPES, 1, 9), null, String(raw));
  }
});

test('相談先は公的な一次情報と確認日を持つ', () => {
  for (const l of D.MOYA_SUPPORT.links) assert.match(l.href, /^https:\/\/[a-z]+\.mhlw\.go\.jp\/|^https:\/\/www\.mhlw\.go\.jp\//);
  assert.match(D.MOYA_SUPPORT.checked, /^\d{4}-\d{2}-\d{2}$/);
});

test('相談先の先頭は厚労省の切迫時の窓口で、ダークの指定は画面だけにかかる', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../app/data.js'), /const MOYA_SUPPORT[\s\S]*?links: \[\s*\{ label: 'まもろうよ こころ[^}]*https:\/\/www\.mhlw\.go\.jp\/mamorouyokokoro\//);
  assert.doesNotMatch(read('../app/styles.css'), /@media \(prefers-color-scheme: dark\)/);
});
