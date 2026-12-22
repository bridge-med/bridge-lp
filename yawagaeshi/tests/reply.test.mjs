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
  for (const s of ['返事はまだ', '資料は読んだ', '作業を急いだ', 'お支払い', '9時に行く']) {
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
  assert.match(mid('資料を送ったことを伝えたい'), /資料を送った/);
  assert.doesNotMatch(mid('参加できないと伝えたい'), /伝え/);
});
