import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readData } from '../products-static.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const F = createRequire(import.meta.url)(join(ROOT, 'products', 'find.js'));
const INSIDE = createRequire(import.meta.url)(join(ROOT, 'products', 'inside.js'));
const PAGE = readFileSync(join(ROOT, 'products', 'index.html'), 'utf8');
const { PRODUCTS, USES } = readData(PAGE);
const find = (q) => F.searchAll(PRODUCTS, USES, INSIDE, q);   // 画面と同じ(道具 + 道具の中の書式・記事)
const ids = (q) => find(q).ids;

test('探す: PRODUCTS と META の顔ぶれが同じで、関連と職種の指す先がある', () => {
  assert.equal(Object.keys(F.META).sort().join(), Array.from(PRODUCTS, (p) => p.id).sort().join());
  for (const [id, m] of Object.entries(F.META)) {
    assert.ok(m.make, id + ' の make');
    assert.ok(m.rel.length >= 1 && m.rel.length <= 3, id + ' の rel');
    for (const r of m.rel) assert.ok(F.META[r] && r !== id, `${id} → ${r}`);
    for (const w of m.who) assert.ok(F.WHO.some((x) => x.id === w), `${id} の who ${w}`);
  }
});

test('探す: 第三者レビュー(2026-12-22)で出なかった語', () => {
  for (const q of ['休診', '臨時休診', '臨時休診のお知らせ', 'お休み']) assert.equal(ids(q)[0], 'keiji', q);
  for (const q of ['リハビリ', 'リハ', 'リハビリテーション', 'りはびり', '運動器', '理学療法士']) {
    assert.ok(ids(q).includes('rehaboard'), q);
    assert.ok(ids(q).includes('reha-checklist'), q);
  }
  for (const q of ['リハビリ', 'リハ', '運動器']) assert.equal(Array.from(ids(q)).slice(0, 2).sort().join(), 'reha-checklist,rehaboard', q);
  assert.ok(ids('待ち時間').includes('consult-simulator'));
  assert.ok(ids('承継').includes('pmi-quest') && ids('承継').includes('medops'));
});

test('探す: 仕事の言葉・言いかえ・全角と半角で当たる', () => {
  const first = { 面接: 'interview-kit', 採用: 'interview-kit', 履歴書: 'tanaoroshi', 診療情報管理士: 'him-quiz', ＦＡＸ: 'nidodema', 'KPI': 'rehaboard', rehaboard: 'rehaboard', 英語: 'english-trainer' };
  for (const [q, id] of Object.entries(first)) assert.equal(ids(q)[0], id, q);
  assert.ok(ids('分院').includes('round-note'));
  assert.ok(ids('テンプレ').includes('medops'));
  assert.ok(ids('クレームの返信').includes('yawagaeshi'));
  assert.ok(ids('PT').includes('rehaboard'));
});

test('探す: 複数の語は全部に当たるものだけ。なければ一部に当たるものを、そうと分かる形で返す', () => {
  assert.equal(ids('リハ 報告')[0], 'rehaboard');
  assert.equal(find('リハ 報告').partial, false);
  const r = find('休診 英語');
  assert.equal(r.partial, true);
  assert.ok(r.ids.includes('keiji') && r.ids.includes('english-trainer'));
});

test('探す: 長い貼り付けは、先頭の 100 字だけを照合に使う', () => {
  assert.equal(ids('掲示 ' + 'あ'.repeat(96) + ' 英語').join(), ids('掲示 ' + 'あ'.repeat(96)).join());
});

test('探す: 集患・書類作成の語から、当たる道具へ行ける', () => {
  for (const q of ['集患', '集客']) assert.ok(ids(q).includes('medboard'), q);
  for (const q of ['書類作成', '書類の作成']) assert.ok(ids(q).includes('keiji') && ids(q).includes('medops'), q);
});

test('探す: 関係のない語は0件、空なら全件が元の並び', () => {
  for (const q of ['放射線治療計画', 'zzz', 'option', '<script>']) assert.equal(ids(q).length, 0, q + ' → ' + ids(q).join());
  assert.equal(ids('  　').join(), PRODUCTS.map((p) => p.id).join());
});

test('費用の区分: 有料の本体があるもの・メール登録が要るものを、無料・登録なしに混ぜない', () => {
  const by = Object.fromEntries(PRODUCTS.map((p) => [p.id, F.feeOf(p)]));
  assert.equal(by.rehaboard, 'paid');
  assert.equal(by.medboard, 'demo');
  assert.equal(F.feeOf({ facts: ['登録不要', '入力の保存なし'] }), '', '費用の表示がないものは、無料と言い切らない');
  assert.equal(by.karte, 'free', '価格の表示も課金の経路もない読みもの(2026-12-23 に facts へ書いた)'); assert.equal(by['daily-app'], 'free', 'Web版では購入できない');
  assert.equal(by['reha-checklist'], 'mail');
  assert.equal(by.keiji, 'free');
});

test('探す: 長い語の途中の短い語・一般的すぎる語・打ちかけの1字では当てない', () => {
  for (const q of ['ヒヤリハット', 'ヒヤリハ']) assert.ok(!ids(q).includes('rehaboard') && !ids(q).includes('compass'), q);
  assert.equal(ids('受付').join(), 'keiji,nidodema');
  assert.ok(!ids('看護師長').includes('compass'));
  for (const q of ['開業', 'クリニック開業', 'クリニック 開業']) assert.equal(ids(q).join(), 'medops,clinic-flow-3d', q);
  assert.equal(ids('クリニックを閉める').join(), 'medops');
  for (const q of ['ー', '・', 'の', 'a']) assert.equal(ids(q).length, PRODUCTS.length, q);
});

test('探す: 立場の語は「誰向け」を先に。同じ点なら仕事の道具を先に。英語名は打ちかけでも当てる', () => {
  assert.equal(Array.from(ids('院長')).slice(0, 2).sort().join(), 'consult-simulator,medboard');
  assert.notEqual(ids('PMI')[0], 'pmi-quest');
  assert.equal(ids('経営')[0], 'medboard');
  for (const q of ['in', 'int', 'interview']) assert.equal(ids(q)[0], 'interview-kit', q);
  assert.equal(ids('院長に報告')[0], 'rehaboard');
});

test('探す: 医療管理実務ライブラリのテーマと書式は、どの語でも当たる', () => {
  for (const q of ['統合', '承継', '閉院', '採用', '人事', '労務', '業務改善', '医療安全', '感染対策', '研修記録', '電子カルテ', 'レセプト', '施設基準', '業務分担', '届け出', 'ひな型', 'AI']) assert.ok(ids(q).includes('medops'), q);
});

/* 探す人の言葉の表。上位3件に、期待する道具のどれかが入ること('' は0件が正しい)。道具を足したら、その道具を探す人の言葉もここへ */
const TABLE = {
  職種: {
    '院長': 'medboard', '事務長': 'medops', '理事長': 'medboard|round-note', '本部長': 'round-note', 'エリアマネージャー': 'round-note', '主任': 'rehaboard|manager-starter', '看護師長': 'manager-starter', '師長': 'manager-starter', '看護主任': 'manager-starter', '管理職': 'manager-starter', '中間管理職': 'manager-starter', '新人管理職': 'manager-starter', '受付': 'keiji', '医療事務': 'keiji|nidodema', '事務': 'nidodema|keiji', '事務職': 'nidodema|keiji', '看護師': 'compass|tanaoroshi', 'ナース': 'compass|tanaoroshi', '理学療法士': 'rehaboard|compass', '作業療法士': 'rehaboard|compass', '言語聴覚士': 'rehaboard|compass', 'PT': 'rehaboard', 'ＯＴ': 'rehaboard', 'セラピスト': 'rehaboard', '柔道整復師': 'compass', '柔整師': 'compass', '診療情報管理士': 'him-quiz', '医師': 'medboard|consult-simulator|medops', '開業医': 'clinic-flow-3d|medops|medboard', '人事担当': 'interview-kit|medops', '面接官': 'interview-kit', '医師事務作業補助者': 'nidodema|keiji', '放射線技師': 'compass', '薬剤師': 'compass', '経営者': 'medboard',
  },
  悩み: {
    '人が辞める': 'manager-starter|medops', '辞めたい': 'moyamoya', '仕事を辞めたい': 'moyamoya', 'しんどい': 'moyamoya', '疲れた': 'moyamoya|gokigen-gacha', '人間関係': 'moyamoya', '残業を減らしたい': 'nidodema', '残業が多い': 'nidodema', '人手不足': 'interview-kit|medops|nidodema', '待ち時間が長い': 'consult-simulator', '待ち時間を減らしたい': 'consult-simulator', '患者が減った': 'medboard', 'クレーム対応': 'yawagaeshi', '患者からの苦情': 'yawagaeshi', '赤字': 'turnaround12|medboard', '引き継ぎ': 'manager-starter|pmi-quest|medops', '引継': 'manager-starter|pmi-quest|medops', '何から始めればいい': 'manager-starter|medops', '部下との面談': 'manager-starter', '衝動買い': 'ittan-horyu', '続かない': 'study-board', '断り方': 'yawagaeshi', 'キャンセルが多い': 'rehaboard', '会議が長い': 'manager-starter|medops|round-note',
  },
  目的: {
    '掲示を作る': 'keiji', '休診のお知らせを作りたい': 'keiji', '貼り紙': 'keiji', '転職したい': 'tanaoroshi|compass|iikae', '職務経歴書の書き方': 'tanaoroshi', '面接の質問': 'interview-kit', '採用面接': 'interview-kit', '院長への報告': 'rehaboard', '院長に報告': 'rehaboard', 'クリニックを開業したい': 'medops', '開業': 'medops', '経営を学びたい': 'clinic-flow-3d|turnaround12', '経営の勉強': 'clinic-flow-3d|turnaround12', '英語を勉強したい': 'english-trainer', '資格の勉強': 'him-quiz|study-board', 'メールの返信': 'yawagaeshi', '自己分析': 'compass', '目標管理': 'rehaboard', 'ゲーム': 'clinic-flow-3d', '暇つぶし': 'futatsume', '無料': 'keiji',
  },
  実務: {
    '休診': 'keiji', '臨時休診': 'keiji', '代診': 'keiji', '年末年始': 'keiji', '届出': 'medops', '施設基準': 'medops', '診療報酬': 'medops|clinic-flow-3d', '算定日数': 'rehaboard', '標準的算定日数': 'rehaboard', '単位数': 'rehaboard', '稼働率': 'rehaboard|reha-checklist', '予実管理': 'rehaboard|medboard', 'KPI': 'rehaboard', 'ＫＰＩ': 'rehaboard', '事業承継': 'medops|pmi-quest', 'M&A': 'medops|pmi-quest', 'Ｍ＆Ａ': 'medops|pmi-quest', 'PMI': 'medops|pmi-quest', '閉院': 'medops', '廃院': 'medops', '医療安全': 'medops', 'ヒヤリハット': 'medops', '感染対策': 'medops', '就業規則': 'medops', '労務': 'medops', '退職手続き': 'medops', '入職': 'medops|manager-starter', 'オリエンテーション': 'medops|manager-starter', 'レセプト': 'medops', '返戻': 'medops', 'ICD-10': 'him-quiz', 'DPC': 'him-quiz', '二重入力': 'nidodema', '転記': 'nidodema', 'FAX': 'nidodema', '1on1': 'manager-starter', '巡回': 'round-note', 'ラウンド': 'round-note', '分院': 'round-note', '多店舗': 'round-note', '議事録': 'round-note|manager-starter|medops', '朝礼': 'rehaboard', '日報': 'daily-app',
  },
  独立レビュー: {
    '看護助手 面接': 'interview-kit', '看護助手の採用': 'interview-kit', '訪問看護 立ち上げ': '', '看護': 'compass|tanaoroshi|iikae|moyamoya', '看護師 転職': 'compass|tanaoroshi|iikae', 'おことわり': 'yawagaeshi', '謝罪文': 'yawagaeshi', '看護職': 'compass|tanaoroshi|iikae|moyamoya', '看護管理': 'manager-starter', '上司へのメール': 'yawagaeshi', '応募者を比べる': 'interview-kit', '昇進したばかり': 'manager-starter', '上司と合わない': 'moyamoya',
    '患者さんへの案内': 'keiji', 'マスク着用のお願い': 'keiji', 'おぼん': 'keiji', 'ふぁっくす': 'nidodema', 'へんれい': 'medops', 'つらい': 'moyamoya', '辛い': 'moyamoya', '夜勤 つらい': 'moyamoya', 'ヒアリハット': 'medops', '看護部長': 'manager-starter', '1 on 1': 'manager-starter', 'ワンオンワン': 'manager-starter', 'スタッフ 定着': 'manager-starter', 'エムアンドエー': 'medops', '事業承継 手続き': 'medops', '保健所 変更届': 'medops', '院長 変更': 'medops', '電カル': 'medops', 'ChatGPT': 'medops|manager-starter', 'じこPR': 'tanaoroshi', '自分に向いている仕事': 'compass', 'えいたんご': 'english-trainer', 'むだづかい': 'ittan-horyu', 'めん': 'interview-kit', '医師 採用': 'interview-kit', '事務長 採用': 'interview-kit', '事務長 転職': 'tanaoroshi', '看護師 採用 面接': 'interview-kit', 'レハボード': 'rehaboard', 'rehabord': 'rehaboard', 'コンパズ': 'compass',
  },
  ない道具: {
    // 中身に扱いがないものは、似た道具に当てずに0件のまま。0件の案内(例の語・全件・連絡)で受ける
    '適時調査': '', 'パワハラ': '', 'バーンアウト': '', 'プリセプター': '', 'TOEIC': '', '補助金': '', '勤務表': '', '給与計算': '', '事務長 天気': '',
    'シフト作成': '', '予約システム': '',
  },
  表記: {
    'きゅうしん': 'keiji', 'キュウシン': 'keiji', 'りはびり': 'rehaboard', 'ﾘﾊﾋﾞﾘ': 'rehaboard', 'りはぼーど': 'rehaboard', 'リハボード': 'rehaboard', 'めんせつ': 'interview-kit', 'さいよう': 'interview-kit', 'しょうけい': 'medops|pmi-quest', 'へいいん': 'medops', 'てんしょく': 'tanaoroshi|compass|iikae', 'まちじかん': 'consult-simulator', '待時間': 'consult-simulator', '届け出': 'medops', 'とどけで': 'medops', '貼紙': 'keiji', 'はりがみ': 'keiji', '張り紙': 'keiji', 'ひながた': 'medops', '雛形': 'medops', 'エリアマネージャ': 'round-note', 'エリアマネジャー': 'round-note', 'マネジャー': 'manager-starter', 'マネージャー': 'manager-starter', '申送り': 'manager-starter|medops|pmi-quest', '言替え': 'iikae', '棚卸': 'tanaoroshi', '棚おろし': 'tanaoroshi', 'クリニックタウン': 'clinic-flow-3d', 'コンパス': 'compass', 'メドボード': 'medboard', 'スタディボード': 'study-board', 'キャリアログ': 'daily-app', '１ｏｎ１': 'manager-starter', '休　診': 'keiji',
  },
  類義: {
    'お知らせ文': 'keiji', '休業案内': 'keiji', 'ポスター': 'keiji', 'マニュアル': 'medops', '様式': 'medops', 'テンプレート': 'medops', 'エクセル': 'medops|reha-checklist', 'ペーパーレス': 'nidodema', 'DX': 'nidodema', '生産性': 'nidodema|rehaboard|reha-checklist', '離職': 'manager-starter', '求人': 'interview-kit|medops', '混雑': 'consult-simulator', '外来': 'medboard|consult-simulator', '患者数': 'medboard', '売上': 'medboard', '教育': 'manager-starter', '研修': 'medops|manager-starter|growth-76a805', '癒し': 'madoakari|gokigen-gacha', 'メンタル': 'moyamoya|gokigen-gacha', '買収': 'medops|pmi-quest', '比較': 'round-note|medboard',
  },
  無関係: {
    '放射線治療計画': '', 'zzz': '', '不動産': '', '料理': '', '車検': '', 'ワクチン接種': '', '天気': '', 'りょうり': '', 'ふどうさん': '', 'リハーサル': '',
  },
  読み: {
    'きゅうしんのおしらせ': 'keiji', 'きゅうし': 'keiji', 'めんせ': 'interview-kit', 'にじゅうにゅうりょく': 'nidodema', 'いんちょう': 'medboard|consult-simulator', 'じむちょう': 'medops', 'ひきつぎ': 'manager-starter|medops|pmi-quest', 'べんきょう': 'him-quiz|study-board|english-trainer', 'サイヨウ': 'interview-kit', 'しんどい': 'moyamoya',
  },
};
test('探す: 職種・悩み・目的・実務の語・表記・類義語の表(' + Object.values(TABLE).flatMap(Object.keys).length + '語)', () => {
  const miss = [];
  for (const [kind, rows] of Object.entries(TABLE)) for (const [q, want] of Object.entries(rows)) {
    const got = Array.from(ids(q));
    if (want ? !want.split('|').some((id) => got.slice(0, 3).includes(id)) : got.length) miss.push(`${kind}「${q}」→ ${got.slice(0, 3).join() || '0件'}(期待 ${want || '0件'})`);
    if (q !== '無料' && got.length > 7) miss.push(`${kind}「${q}」→ ${got.length}件は多すぎる`);
  }
  assert.deepEqual(miss, []);
});

test('探す: 言い回しだけの語に引かれて、関係のない道具を混ぜない', () => {
  assert.ok(!ids('残業を減らしたい').includes('ittan-horyu'));
  assert.ok(!ids('仕事を辞めたい').includes('madoakari'));
  assert.equal(find('待ち時間を減らしたい').partial, false);
  assert.equal(ids('りんじきゅうしん').join(), 'keiji');
});

test('探す: 用件と並べた立場の語は並び順にだけ使い、用件に当たらない道具を出さない', () => {
  for (const q of ['事務長 転職', '院長 転職', '看護部長 転職']) for (const id of ['medboard', 'consult-simulator', 'medops', 'manager-starter']) assert.ok(!ids(q).includes(id), q + ' に ' + id);
  assert.deepEqual(Array.from(ids('事業承継')).sort(), Array.from(ids('承継')).sort());
  assert.equal(ids('むだづかい').join(), 'ittan-horyu');
});

test('探す: 広い語だけなら全部を見せる(病院 で作品1点だけ、にしない)', () => {
  for (const q of ['病院', '仕事', '職場']) assert.equal(ids(q).length, PRODUCTS.length, q);
});

/* ---- 道具の中の書式・記事(2026-12-23)。「訪問診療」で探した事務長に「道具はありません」と返していた。ライブラリには運用点検表がある ---- */
const { readInside, render } = await import('../products-inside.mjs').catch(() => ({}));

test('中の書式・記事: 索引が元のデータと同じ(ずれたら node scripts/products-inside.mjs)', async () => {
  assert.equal(readFileSync(join(ROOT, 'products', 'inside.js'), 'utf8'), render(await readInside()));
});

test('中の書式・記事: 公開中のどれも、名前と、データにある探すときの語の全部から行ける', () => {
  const miss = [];
  for (const g of INSIDE) for (const [t, slug, k] of g.items) for (const q of [t, ...k.split(' ').filter(Boolean)]) {
    if (F.WHOM.includes(q)) continue;   // 立場の語(看護師・事務長)は、名前にあるときだけ出す
    if (!(find(q).inside[g.id] || []).some((h) => h.u.includes('/' + slug + '/'))) miss.push(`${t} ← ${q}`);
  }
  assert.deepEqual(miss, []);
});

test('中の書式・記事: 訪問診療・在宅の言葉から、運用点検表へ直接行ける', () => {
  for (const q of ['訪問診療', '在宅医療', '在宅', '往診', '訪問診療 事務長', '訪問診療の夜間対応', '看取り', 'オンコール', 'BCP', 'おうしん', 'ほうもんしんりょう']) {
    const r = find(q);
    assert.equal(r.ids[0], 'medops', q);
    assert.ok(r.inside.medops.some((h) => h.u === '../medops/templates/homecare-operation-check/index.html'), q);
  }
});

test('中の書式・記事: 書式だけが当たる道具は、名前で当たった道具より前に出さない', () => {
  assert.equal(ids('運動器').join(), 'rehaboard,reha-checklist');
  assert.equal(Array.from(ids('リハ')).slice(0, 2).sort().join(), 'reha-checklist,rehaboard');
  assert.equal(ids('面接')[0], 'interview-kit');
  assert.ok(ids('会議').length >= 2);
});

test('中の書式・記事: 題がその語に当たる道具を先頭にし、書式への入口を行の上に出す', () => {
  const top = (q) => find(q).top;
  for (const [q, id] of [['会議', 'manager-starter'], ['会議の進め方', 'manager-starter'], ['かいぎ', 'manager-starter'], ['訪問診療', 'medops']]) { assert.equal(ids(q)[0], id, q); assert.ok(top(q).includes(id), q + ' は書式が先'); }
  assert.ok(find('会議').inside['manager-starter'][0].t.includes('会議'), '題に当たったものが先');
  // 道具の名前に当たるときは、道具が先。その中の書式は行の下
  assert.equal(ids('面接')[0], 'interview-kit'); assert.equal(ids('管理職')[0], 'manager-starter'); assert.ok(!top('管理職').includes('manager-starter'));
  assert.ok(!top('保健所').includes('medops'), '探すときの語に当たっただけなら、行の下');
  assert.equal(ids('').length, PRODUCTS.length);
});

test('探す: 資格・試験の言葉に、経営のゲームを混ぜない', () => {
  const play = new Set(PRODUCTS.filter((p) => p.use === 'learn' || p.use === 'play').map((p) => p.id));
  for (const q of ['資格', '試験', '国家試験', '試験勉強', '資格試験', '受験', '受験勉強', '模試', 'しけん', '資格の勉強', '試験対策']) {
    const l = Array.from(ids(q)); assert.deepEqual(l.filter((id) => play.has(id)), [], q); assert.ok(l.includes('study-board'), q + ' → ' + l);
  }
  assert.equal(ids('国家試験')[0], 'study-board', '診療情報管理士は国家資格ではないので、科目を選ばない道具を先に');
  assert.ok(Array.from(ids('経営の勉強')).some((id) => play.has(id)), '経営を学ぶ言葉では、いままでどおり出す');
  assert.equal(ids('記録帳')[0], 'study-board');
});

test('中の書式・記事: 似た字の語や、立場の語だけでは当てない', () => {
  assert.equal(ids('シフト').length, 0, 'シフト を タスクシフト に当てない');
  assert.ok(!find('院長').inside.medops, '院長 で「院長交代」の書式を出さない');
  for (const q of ['病院', '仕事', '']) assert.deepEqual(Object.keys(find(q).inside), [], q);
});

test('探す: 6人の来訪者の言葉(運動器リハの主任・訪問診療の事務長・新任の管理職・受験者・転職を考える作業療法士・経営者)', () => {
  const T = { '単位が伸びない': 'rehaboard', '150日': 'rehaboard', '予約の空き': 'reha-checklist', '予約枠': 'reha-checklist', 'キャンセルが多い': 'rehaboard|reha-checklist', '医師の採用': 'interview-kit|medops', '委員会': 'medops', '人件費': 'medops', '主任になった': 'manager-starter', 'スタッフとの面談': 'manager-starter',
    'ICD-11': 'him-quiz', '医学用語': 'him-quiz', '退院時サマリー': 'him-quiz', '退院時要約': 'him-quiz', 'がん登録': 'him-quiz', 'OT 転職': 'compass|tanaoroshi|iikae', '企業に転職': 'compass|tanaoroshi|iikae', '分院展開': 'round-note|medboard', '資金ショート': 'turnaround12', '医療DX': 'nidodema|medops', '閉院': 'medops', '買収': 'medops|pmi-quest' };
  const miss = Object.entries(T).filter(([q, want]) => !want.split('|').some((id) => Array.from(ids(q)).slice(0, 3).includes(id))).map(([q]) => q + ' → ' + (Array.from(ids(q)).slice(0, 3).join() || '0件'));
  assert.deepEqual(miss, []);
  for (const q of ['年収', '副業', '勤務表', '紹介元']) assert.equal(ids(q).length, 0, q + ' は、扱っている道具がない');
});

test('画面: 用途の札は最初から HTML にあり、USES と同じ並び・同じ語', () => {
  const html = PAGE.match(/<div class="tag-row" id="useTags"[^>]*>([\s\S]*?)<\/div>/)[1];
  const got = [...html.matchAll(/data-use="([^"]+)"[^>]*>([^<]+)</g)].map((m) => m[1] + ':' + m[2]);
  assert.deepEqual(got, ['all:すべて', ...Array.from(USES, (u) => u.id + ':' + u.s)]);
});

test('探す: ひらがな・カタカナ・全角半角のどれで打っても、同じ道具が同じ順で出る', () => {
  const same = [['掲示', 'けいじ', 'ケイジ', 'ｹｲｼﾞ'], ['メール', 'めーる', 'ﾒｰﾙ'], ['リハビリ', 'りはびり', 'ﾘﾊﾋﾞﾘ'], ['キャリア', 'きゃりあ'], ['クリニック', 'くりにっく'], ['窓あかり', 'まどあかり', 'マドアカリ'], ['RehaBoard', 'ＲｅｈａＢｏａｒｄ', 'REHABOARD'], ['1on1', '１ｏｎ１', '1 on 1']];
  for (const [base, ...others] of same) for (const q of others) assert.deepEqual(Array.from(ids(q)), Array.from(ids(base)), `${q} と ${base}`);
});
