import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load(stored = {}) {
  const store = new Map(Object.entries(stored));
  const window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }, setTimeout };
  const ctx = vm.createContext({ window, setTimeout, fetch: () => { throw new Error('外へ送ってはいけない'); } });
  for (const f of ['store.js', 'replyService.js']) vm.runInContext(readFileSync(new URL('../app/' + f, import.meta.url), 'utf8'), ctx);
  window.Store.init();
  return { Store: window.Store, Service: window.ReplyService, store };
}
const mid = (intent, extra = {}) => load().Service._generateMockReplies({ userIntent: intent, channel: 'メール', tones: [], length: '普通', ...extra })[1].text;

test('初期の状態では外部へ送らず、記入例も足さない', () => {
  const { Store, Service } = load();
  assert.equal(Service.usingRemote, false);
  assert.equal(Store.history().length, 0);
});

test('旧データの履歴を読める', () => {
  const { Store } = load({ 'yawagaeshi:v1': JSON.stringify({ v: 1, history: [{ id: 'a', createdAt: '2026-01-01T00:00:00Z', relationship: '取引先', channel: 'メール', suggestions: [] }] }) });
  assert.equal(Store.getHistory('a').relationship, '取引先');
});

test('読めない履歴は控えを残す', () => {
  assert.equal(load({ 'yawagaeshi:v1': '{broken' }).store.get('yawagaeshi:v1:bak'), '{broken');
});

test('希望や否定の言い切りを、相手に向けた形にする', () => {
  assert.match(mid('今回は見送らせてほしいと丁寧に断りたい', { tones: ['断る'] }), /今回は見送らせていただきます。/);
  assert.match(mid('見積もりを出し直してほしい'), /出し直していただけますでしょうか。/);
  assert.match(mid('その日は参加できない', { tones: ['断る'] }), /参加できません。/);
  assert.match(mid('報告が遅れたことを謝りたい', { tones: ['謝る'] }), /報告が遅れました。/);
  assert.match(mid('時間をずらせるか確認したい'), /確認させてください。/);
});

test('患者・ご家族には社内向けのあいさつを使わない', () => {
  const text = load().Service._generateMockReplies({ userIntent: '予約は変更できます', relationship: '患者・ご家族', originalMessage: '予約は変えられますか', channel: 'LINE', tones: [], length: '丁寧に長め' })[0].text;
  assert.doesNotMatch(text, /おつかれさま|よろしく！/);
  assert.match(text, /ご連絡いただきありがとうございます。/);
});

test('「ました」「でした」で終わる文を二重に直さない', () => {
  for (const s of ['送りました', 'すみませんでした', '休診でした', '承りました', '確認しました', '失礼いたしました']) {
    const text = mid(s);
    assert.ok(text.includes(s + '。'), text);
    assert.doesNotMatch(text, /ましました|でしました/);
  }
});

test('「断りたい」は消さずに、断りの言葉に置き換える', () => {
  const say = (intent, relationship, channel) => mid(intent, { tones: ['断る'], relationship, channel });
  assert.match(say('その日は都合が悪いので断りたい', '同僚', 'Slack'), /その日は都合が悪いので、お断りさせてください。/);
  assert.match(say('今回の依頼はお断りしたい', '取引先', 'メール'), /今回の依頼はお断りいたします。/);
  assert.match(say('今回の依頼はお断りしたい', '患者・ご家族', 'メール'), /今回の依頼はお断りいたします。/);
  assert.match(say('来週の飲み会は断りたい', '友人', 'LINE'), /来週の飲み会は遠慮しておくね。/);
  assert.match(say('参加できないと丁寧に断りたい', '上司', 'メール'), /参加できません。/);
});

test('直せる言い切りは敬体にし、直せないものは知らせる', () => {
  const plain = (userIntent) => load().Service.plainEnding({ userIntent, relationship: '取引先', channel: 'メール', tones: [] });
  for (const [from, to] of [['診断書は2週間かかる', 'かかります。'], ['今日中の対応は無理', '無理です。'], ['間違っていた', '間違っていました。'], ['返信の遅れを謝りたい', '返信の遅れをお詫びいたします。'], ['待たせたことを謝りたい', '待たせたことをお詫びいたします。']]) {
    assert.ok(mid(from).includes(to), mid(from));
    assert.equal(plain(from), false, from);
  }
  // 敬体にできない文末は、そのままにして知らせる(壊した形にしない)
  for (const s of ['返事はまだ', '資料は読んだ', '作業を急いだ', 'お支払い', '会議に行った']) {
    assert.ok(mid(s).includes(s + '。'), mid(s));
    assert.equal(plain(s), true, s);
  }
});

test('ただの返事に「恐れ入りますが」を付けない', () => {
  const soft = (userIntent) => load().Service._generateMockReplies({ userIntent, channel: 'メール', tones: [], length: '普通' })[0].text;
  assert.doesNotMatch(soft('参加します'), /恐れ入りますが/);
  assert.match(soft('資料を送ってほしい'), /恐れ入りますが/);
});

test('すべて消すと、控えも消える', () => {
  const store = new Map([['yawagaeshi:v1', '{broken']]);
  const window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, setTimeout };
  vm.runInContext(readFileSync(new URL('../app/store.js', import.meta.url), 'utf8'), vm.createContext({ window }));
  window.Store.init();
  assert.ok(store.has('yawagaeshi:v1:bak'));
  window.Store.clearAll();
  assert.equal(store.has('yawagaeshi:v1:bak'), false);
});

test('「〜を伝えたい」を、名詞だけにしない', () => {
  assert.match(mid('先日のお礼を伝えたい'), /先日のお礼を申し上げます。/);
  assert.match(mid('お礼を伝えたい', { relationship: '友人', channel: 'LINE' }), /お礼を言わせてください。/);
  assert.match(mid('日程の変更を伝えたい'), /日程の変更をお伝えします。/);
  assert.match(mid('資料を送ったことを伝えたい'), /資料を送りました。/);
  assert.doesNotMatch(mid('参加できないと伝えたい'), /伝え/);
});

test('文が2つ以上あっても、言い切りと「です・ます」を混ぜない', () => {
  const req = (userIntent, relationship = '上司') => ({ userIntent, relationship, channel: 'メール', tones: [] });
  const text = mid('実績表は明日の昼までに出せる。今日は外来が混んでいて手が離せない', { relationship: '上司' });
  assert.ok(text.includes('実績表は明日の昼までに出せます。今日は外来が混んでいて手が離せません。'), text);
  assert.ok(mid('30分お待たせした。次からは先に声をかける', { tones: ['謝る'] }).includes('30分お待たせしました。次からは先に声をかけます。'));
  assert.ok(mid('見積もりがまだ届いていない\n金曜までに送ってほしい', { tones: ['催促'] }).includes('見積もりがまだ届いていません。金曜までに送っていただけますでしょうか。'));
  assert.ok(mid('来週は都合がつかない。再来週はどうですか？ 午後なら空いている').includes('来週は都合がつきません。再来週はどうですか？午後なら空いています。'));
  // 直せなかった文があれば、最後の文でなくても知らせる
  const { Service } = load();
  assert.deepEqual([...Service.plainSentences(req('会議に行った。資料は明日送る'))], ['会議に行った。']);
  assert.equal(Service.plainEnding(req('資料は明日送る。よろしくお願いします')), false);
  assert.ok(mid('「行けない。また今度」と言われた').includes('「行けない。また今度」と言われました。'));
});

test('決まった形の言い切りだけを直し、形容詞や名詞を動詞のように壊さない', () => {
  const pairs = [['9時に行く', '9時に行きます'], ['資料は明日送る', '資料は明日送ります'], ['少し遅れる', '少し遅れます'], ['会議に出る', '会議に出ます'], ['確認して返す', '確認して返します'], ['もう一度頼む', 'もう一度頼みます'], ['先方の返事を待つ', '先方の返事を待ちます'], ['難しいと思う', '難しいと思います'], ['後で見てみる', '後で見てみます'], ['資料を直してくる', '資料を直してきます'], ['新しい表をつくる', '新しい表をつくります'],
    ['時間がない', '時間がありません'], ['待つしかない', '待つしかありません'], ['問題ない', '問題ありません'], ['間に合わない', '間に合いません'], ['担当者がいない', '担当者がいません'], ['その話は知らない', 'その話は知りません'], ['良くない', '良くありません'], ['急がない', '急ぎません'], ['人手が足りない', '人手が足りません'], ['枠が少ない', '枠が少ないです'], ['捨てるのはもったいない', '捨てるのはもったいないです'],
    ['返事が来なかった', '返事が来ませんでした'], ['席が少なかった', '席が少なかったです'], ['準備が終わった', '準備が終わりました'], ['書類を受け取った', '書類を受け取りました'], ['伺うのが遅くなった', '伺うのが遅くなりました'], ['書類が届いた', '書類が届きました'], ['手伝ってもらった', '手伝ってもらいました'], ['とても助かった', 'とても助かりました'], ['対応が難しかった', '対応が難しかったです'], ['その日で大丈夫', 'その日で大丈夫です'], ['代わりを頼んである', '代わりを頼んであります'], ['書類を忘れてきた', '書類を忘れてきました'], ['書類を出したことを謝りたい', '書類を出したことをお詫びいたします']];
  for (const [from, to] of pairs) assert.ok(mid(from).includes('\n' + to + '。') || mid(from).startsWith(to + '。'), `${from} → ${mid(from)}`);
  for (const s of ['締め切りはあした', '残りは二つ', '開始は早く', '金曜まで', '来週のお知らせ', '参加は三人']) assert.ok(mid(s).includes(s + '。'), mid(s));
});

test('送信前チェックは、読んでいない文章に「送れる」と言わない', () => {
  const { Service } = load();
  const say = (userIntent) => Service.assessRisk({ userIntent, relationship: '上司', channel: 'メール', tones: ['やわらかく', '丁寧に'], length: '普通' }).comment;
  assert.doesNotMatch(say('何度言えば分かるんですか'), /そのまま送れ|整っています/);
  assert.match(say('何度言えば分かるんですか'), /読み返して/);
  assert.match(say('会議に行った。資料は明日送ります'), /言い切りのまま残した文/);
});
