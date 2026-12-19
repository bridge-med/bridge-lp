/* 専門記事の取り込み(scripts/articles/import.mjs)・公開の門(validate.mjs)・一覧(list.mjs)のテスト。
   fixture は架空の最小の原稿(制度の実内容を書かない)。走らせ方: node --test scripts/tests/*.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { importArticle, formatArticle, parseFrontMatter, ImportError } from '../articles/import.mjs';
import { validateArticle, validateArticles, validateToolLinks, isEventName } from '../articles/validate.mjs';
import { selectArticles, row } from '../articles/list.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fx = (name) => readFileSync(join(here, 'fixtures', 'articles', name), 'utf8');
const MD = fx('T001_test-article.md');
const META = JSON.parse(fx('T001_meta.json'));
const OPTS = { section: 'medops', sellable: ['rehaboard/index.html'], exists: (p) => p === 'rehaboard/index.html' };
const run = (md = MD, meta = META, opts = OPTS) => importArticle(md, meta, opts);
const rejects = (fn, re) => assert.throws(fn, (e) => e instanceof ImportError && re.test(e.message));

test('取り込み: 欄と本文が記事オブジェクトになる', () => {
  const { article: a, notes } = run();
  assert.equal(a.id, 'test-article');
  assert.equal(a.articleId, 'A901');
  assert.equal(a.status, 'published');
  assert.equal(a.title, 'テスト用の記事(取り込みの確認)');
  assert.deepEqual(a.lead.learn, ['取り込みで変換される記法', '出力されない欄']);
  assert.equal(a.lead.audience, '取り込みの道具を確かめる人');
  assert.equal(a.introHtml, '<p>この段落は、最初の見出しの前の前置きです。</p>');
  assert.deepEqual(a.body.map((s) => s.h), ['段落と強調', '箇条書きと表']);
  assert.equal(a.body[0].html, '<p>これは<strong>強い強調</strong>と<em>強調</em>を含む段落です。二行目は同じ段落に入ります。</p><h3>小見出し</h3><blockquote><p>引用の一行目です。</p></blockquote>');
  const h = a.body[1].html;
  assert.ok(h.includes('<a href="https://example.com/doc" target="_blank" rel="noopener noreferrer">外のリンク</a>'));
  assert.ok(h.includes('<a href="../../../rehaboard/index.html">自分のサイト</a>'), '自分のサイトの URL は相対リンクになる');
  assert.ok(h.includes('<ol><li>手順の一</li>'));
  assert.ok(h.includes('<th scope="col">区分</th>'));
  assert.ok(h.includes('<td>架空の値 A &amp; B</td>') && h.includes('<td>架空の値 C &lt; D</td>'), '本文の文字は HTML として描かない');
  assert.ok(notes.some((n) => n.includes('ledgerWeek')), '知らないメタの欄は出力せず、注記に出す');
  assert.ok(notes.some((n) => n.includes('「出典」')) && notes.some((n) => n.includes('「関連する道具」')));
});

test('取り込み: 作業用の欄と、メタから描く節は出力しない', () => {
  const text = formatArticle(run().article);
  for (const k of ['open_questions', 'visual', 'main_keyword', 'checked_on', 'ledgerWeek', 'この節は出力されない', "status: 'テスト用'"]) assert.ok(!text.includes(k), k);
  assert.ok(text.includes("status: 'published'"));
  assert.ok(text.includes('legalNotice: NOTICE,'), '注意事項の文は data の定数を指す');
});

test('取り込み: 出力は data/articles.mjs に貼れる式で、公開の門を通る', () => {
  const text = formatArticle(run().article);
  const back = new Function('NOTICE', `return [\n${text}];`)('注意');
  assert.equal(back.length, 1);
  assert.equal(back[0].sources[0].checkedOn, '2026-12-15');
  assert.equal(back[0].revisions[0].type, 'correction');
  assert.deepEqual(validateArticle(back[0], OPTS), []);
});

test('取り込みの拒否: open_questions・要確認・approvalRef なし', () => {
  rejects(() => run(MD.replace('open_questions: []', 'open_questions:\n  - "テスト用の未確認"')), /open_questions が 1 件/);
  rejects(() => run(MD.replace('架空の値 A & B', '架空の値(要確認)')), /要確認/);
  const { approvalRef, ...noRef } = META;
  rejects(() => run(MD, noRef), /approvalRef/);
  rejects(() => run(MD, { ...META, approvalRef: ' ' }), /approvalRef/);
});

test('取り込みの拒否: 対応していない記法と、文体の禁則', () => {
  const add = (s) => MD.replace('## 箇条書きと表', `## 追加\n\n${s}\n\n## 箇条書きと表`);
  rejects(() => run(add('```\ncode\n```')), /コードの塊/);
  rejects(() => run(add('![図](https://example.com/a.png)')), /画像/);
  rejects(() => run(add('文の中の <b>タグ</b>')), /HTML のタグ/);
  rejects(() => run(add('- 親\n  - 子')), /入れ子/);
  rejects(() => run(add('#### 深い見出し\n\n本文')), /h3/);
  rejects(() => run(add('---')), /区切り線/);
  rejects(() => run(add('脚注[^1]')), /脚注/);
  rejects(() => run(add('[古いリンク](http://example.com/)')), /https/);
  rejects(() => run(add('[無いページ](https://bridge-med.jp/nai/index.html)')), /リンク先「nai\/index.html」がない/);
  rejects(() => run(add('閉じていない**強調')), /閉じていない/);
  rejects(() => run(add('すごい!')), /「!」/);
  rejects(() => run(MD.replace('## 段落と強調', '## 段落と強調。')), /句点/);
  rejects(() => run(MD.replace('slug: "test-article"', 'slug: "test-article"\nmemo: "x"')), /知らない欄「memo」/);
  rejects(() => run(MD.replace('- 取り込みで変換される記法\n- 出力されない欄\n', '')), /この記事で分かること/);
  rejects(() => run(MD, META, { ...OPTS, section: 'nai' }), /知らない区画/);
});

test('取り込みの拒否: 公開の門(制度の解説に出典・時点がない、未完成の商品)', () => {
  rejects(() => run(MD, { ...META, sources: [] }), /sources/);
  const { system, ...noSystem } = META;
  rejects(() => run(MD, noSystem), /system/);
  rejects(() => run(MD, { ...META, sources: [{ ...META.sources[0], checkedOn: undefined }] }), /checkedOn/);
  rejects(() => run(MD, { ...META, relatedProducts: [{ ...META.relatedProducts[0], href: 'manager-starter/pack/index.html' }] }, { ...OPTS, exists: () => true }), /販売中の商品/);
  rejects(() => run(MD, { ...META, relatedProducts: [{ ...META.relatedProducts[0], event: 'medops-to-rehaboard' }] }), /「a901-to-」で始める/);
});

test('公開の門: 管理番号のない既存の形の記事は対象外。持つ記事は承認・公開日・筆者が要る', () => {
  const old = { id: 'x', slug: 'x', status: 'published', publishedAt: '2026-07-18', author: 'a', tags: ['t'] };
  assert.deepEqual(validateArticle(old), []);
  const errs = validateArticle({ id: 'y', slug: 'y', status: 'published', articleId: 'A902' });
  for (const k of ['approvalRef', 'publishedOn', 'author', 'kind']) assert.ok(errs.some((e) => e.includes(k)), k);
  assert.deepEqual(validateArticle({ id: 'y', slug: 'y', status: 'draft', articleId: 'A902' }), [], '下書きは門の対象外');
  const ok = { id: 'z', slug: 'z', status: 'published', articleId: 'A903', kind: 'jitsumu', approvalRef: 'D-TEST-001', publishedOn: '2026-12-15', author: 'a' };
  assert.deepEqual(validateArticle(ok), []);
  assert.ok(validateArticles([ok, { ...ok, id: 'w' }]).some((e) => e.includes('重なっている')));
  assert.ok(validateArticle({ ...ok, reviewedBy: [{ role: 'Claude によるレビュー', on: '2026-12-15' }] }).some((e) => e.includes('AI')));
  assert.ok(validateArticle({ ...ok, updatedOn: '2026-12-01' }).some((e) => e.includes('より前')));
});

test('公開の門: 関連する道具は 2 行まで。計測の名前は規約の形と頭', () => {
  const t = (event, href = 'rehaboard/index.html') => ({ label: 'x', href, event });
  assert.deepEqual(validateToolLinks('k', [t('medops-to-rehaboard')], [], { prefix: 'medops-to-' }), []);
  assert.ok(validateToolLinks('k', [t('medops-to-a'), t('medops-to-b'), t('medops-to-c')], [], { prefix: 'medops-to-' }).some((e) => e.includes('2 行まで')));
  assert.ok(validateToolLinks('k', [t('Medops_To')], [], {}).length > 0);
  assert.ok(validateToolLinks('k', [t('medops-to-x', 'https://example.com/')], [], {}).some((e) => e.includes('相対の道')));
  assert.ok(validateToolLinks('k', [t('medops-to-x', '../x.html')], [], {}).some((e) => e.includes('相対の道')));
  assert.equal(isEventName('medops-template-integration-first'), true);
  assert.equal(isEventName('medops-template-integration-first-checklist'), false, '40 字を超える名前は不可');
  assert.equal(isEventName('medops'), false);
});

test('front matter: 並びと引用符を読む', () => {
  const { fm, body } = parseFrontMatter('---\ntitle: "a: b"\nopen_questions:\n  - "一"\n  - 二\n---\n\n本文\n');
  assert.equal(fm.title, 'a: b');
  assert.deepEqual(fm.open_questions, ['一', '二']);
  assert.equal(body.trim(), '本文');
  assert.throws(() => parseFrontMatter('本文だけ'), ImportError);
});

test('一覧: 改定・種類・出典の有無で絞る', () => {
  const a = run().article;
  const old = { id: 'o', slug: 'o', title: '古い記事', status: 'published', updatedAt: '2026-07-18' };
  const draft = { ...a, id: 'd', slug: 'd', status: 'draft' };
  assert.deepEqual(selectArticles([a, old, draft], { revision: 'テスト改定' }).map((x) => x.id), ['test-article']);
  assert.deepEqual(selectArticles([a, old, draft], { revision: 'テスト改定', all: true }).map((x) => x.id), ['test-article', 'd']);
  assert.deepEqual(selectArticles([a, old], { noSources: true }).map((x) => x.id), ['o']);
  assert.deepEqual(selectArticles([a, old], { kind: 'seido' }).map((x) => x.id), ['test-article']);
  assert.ok(row(a).includes('A901 | test-article | seido | テスト用の制度(テスト改定) | 2026-12-15 | 2026-12-16 | 1 件(最も古い確認日 2026-12-15)'));
});

test('コマンド: 取り込みは貼れる文字を出し、拒否は終了コード 1。medops のいまのデータは門を通る', async () => {
  const dir = join(here, 'fixtures', 'articles');
  const cli = join(here, '..', 'articles', 'import.mjs');
  const out = execFileSync('node', [cli, '--src', join(dir, 'T001_test-article.md'), '--meta', join(dir, 'T001_meta.json')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.ok(out.startsWith('  {\n') && out.trimEnd().endsWith('},'));
  const bad = spawnSync('node', [cli, '--src', join(dir, 'T001_test-article.md'), '--meta', join(dir, 'T001_test-article.md')], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  const { ARTICLES } = await import('../../medops/data/articles.mjs');
  const { SITE } = await import('../../medops/data/site.mjs');
  assert.deepEqual(validateArticles(ARTICLES, { section: 'medops', sellable: SITE.sellableProducts }), []);
});
