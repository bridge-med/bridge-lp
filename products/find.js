/* ================================================================
   Products の「探す」。言葉の言いかえ・職種・できあがるもの・関連と、並べ替えの計算(画面には触れない)。
   名前・一行・誰向け・利用条件の正は products/index.html の PRODUCTS。ここは探すためだけに足す情報を持つ。
     k    : 使う人が打ちそうな語。実際の用途に合うものだけ(できないことを書かない)
     who  : 主にどなた向けか(WHO のキー)。決まった職種向けでなければ空
     make : 使い終わると手元に残るもの・分かること(比べる表の1列)
     rel  : あわせて使う道具(1〜3点)
   道具を足したら、ここにも1行足す。抜けは scripts/tests/products-find.test.mjs が落とす。
   ================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BRIDGE_FIND = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const WHO = [
    { id: 'chief', s: '院長・事務長・本部' },
    { id: 'manager', s: '管理職・部門の責任者' },
    { id: 'office', s: '受付・医療事務' },
    { id: 'rehab', s: 'リハビリ職' },
    { id: 'clinical', s: '看護師・その他の専門職' },
  ];

  const META = {
    keiji: { who: ['office', 'chief', 'manager'], make: 'A4の掲示と、ホームページ・SNS用の文', rel: ['yawagaeshi', 'nidodema'],
      k: ['休診', '臨時休診', '休診日', '年末年始', 'お盆', '休み', '診療時間', '時間変更', '担当医', '代診', '貼り紙', '張り紙', 'ポスター', '案内文', 'お知らせ', '掲示物', '印刷', 'sns', 'ホームページ', '受付', 'クリニック'] },
    nidodema: { who: ['office', 'manager', 'chief'], make: '手作業の一覧と、減らす・残すの仕分け', rel: ['medops', 'keiji'],
      k: ['業務改善', '効率化', '転記', 'fax', '二重入力', '手入力', '紙', 'dx', 'ムダ', '無駄', '残業', '時短', '業務の見直し', '棚卸し', '事務'] },
    yawagaeshi: { who: ['office', 'manager', 'clinical', 'rehab'], make: '返信文の案を3つ', rel: ['keiji', 'iikae'],
      k: ['返信', 'メール', '返事', '断り方', 'お断り', '文例', '文章', '敬語', 'クレーム', '苦情', '言い方', 'チャット'] },
    rehaboard: { who: ['manager', 'rehab', 'chief'], make: '月の進み具合、月次レビュー、院長への報告書', rel: ['reha-checklist', 'medops', 'round-note'],
      k: ['リハビリ', 'リハビリテーション', '運動器', '理学療法士', '作業療法士', '単位', '単位数', '稼働率', 'キャンセル', '生産性', '目標管理', '月次報告', '院長報告', '朝礼', 'kpi', 'ダッシュボード', '整形外科', '算定日数'] },
    medboard: { who: ['chief', 'manager'], make: '2施設の来院から処置までの比較', rel: ['round-note', 'consult-simulator'],
      k: ['外来', '患者数', '来院数', '売上', '分院', '多拠点', '複数施設', '施設比較', '経営分析', 'kpi', 'ダッシュボード', 'クリニック'] },
    'interview-kit': { who: ['chief', 'manager'], make: '職種に合わせた質問と、面接の評価メモ', rel: ['manager-starter', 'medops'],
      k: ['採用', '面接', '求人', '人事', '質問集', '評価', '評価表', '人材', '中途', '看護師採用'] },
    'consult-simulator': { who: ['chief', 'manager'], make: '診察体制ごとの待ち時間の比較', rel: ['medboard', 'clinic-flow-3d'],
      k: ['待ち時間', '混雑', '診察室', '2診', '二診', '予約枠', '医師の配置', '増員', '外来', 'シミュレーション', 'クリニック'] },
    'round-note': { who: ['chief', 'manager'], make: '施設ごとの宿題と、次の訪問の議題', rel: ['medboard', 'medops', 'pmi-quest'],
      k: ['巡回', '訪問記録', '多拠点', '分院', '拠点', '本部', '課題管理', '宿題', '議題', '会議', 'pmi', '統合', 'エリアマネージャー'] },
    'manager-starter': { who: ['manager', 'rehab', 'clinical'], make: '着任後に確かめることと、記入式のシート', rel: ['medops', 'interview-kit', 'rehaboard'],
      k: ['新任', '主任', '科長', '師長', '看護師長', '係長', 'リーダー', 'マネジメント', '1on1', '面談', '部下', '人材育成', '教育', '会議', '引き継ぎ', '着任', '管理者'] },
    medops: { who: ['chief', 'manager', 'office'], make: '手順と、担当・期限を書き込む表', rel: ['round-note', 'manager-starter', 'pmi-quest'],
      k: ['承継', '事業承継', '継承', '統合', 'pmi', 'm&a', '拠点統合', '管理医師', '院長交代', '届出', '手続き', '保健所', '厚生局', '採用', '人事', '労務', '業務改善', '書式', 'ひな形', 'テンプレート', 'チェックリスト', '事務長', 'クリニック'] },
    'reha-checklist': { who: ['manager', 'rehab', 'chief'], make: 'リハ部門で測る数字のチェックリスト', rel: ['rehaboard', 'manager-starter'],
      k: ['リハビリ', 'リハビリテーション', '運動器', '理学療法士', '作業療法士', '稼働率', 'キャンセル', 'kpi', '点検', '業務改善', '整形外科', 'スプレッドシート', 'pdf'] },
    'clinic-flow-3d': { who: ['chief', 'manager', 'rehab', 'clinical', 'office'], make: '1日ごとの待ち時間と収支の結果', rel: ['turnaround12', 'consult-simulator'],
      k: ['経営', '診療報酬', '点数', '収支', '損益', '開業', 'シミュレーション', 'ゲーム', '待ち時間', 'クリニック'] },
    turnaround12: { who: ['chief', 'manager'], make: '資金・信頼・士気がどう動いたかの結果', rel: ['pmi-quest', 'clinic-flow-3d'],
      k: ['経営', '赤字', '再建', '経営改善', '黒字化', '資金繰り', '資金', '事務長', 'ゲーム', 'クリニック'] },
    'pmi-quest': { who: ['chief', 'manager'], make: '優先しやすい観点と、見落としやすい論点', rel: ['medops', 'round-note', 'turnaround12'],
      k: ['承継', '事業承継', '継承', '統合', 'm&a', '院長交代', '引き継ぎ', '事務長', '経営', '診断', 'ゲーム'] },
    compass: { who: ['clinical', 'rehab'], make: '経験の言いかえと、3つの方向', rel: ['tanaoroshi', 'iikae'],
      k: ['キャリア', '転職', '強み', '自己分析', '適職', '働き方', '看護師', '理学療法士', '作業療法士', '柔道整復師', '診断', '将来'] },
    tanaoroshi: { who: ['clinical', 'rehab', 'office', 'manager'], make: '職務経歴書と面接に使う材料', rel: ['iikae', 'compass'],
      k: ['職務経歴書', '履歴書', '転職', '面接対策', '自己pr', '志望動機', '実績', 'キャリア', '強み', '看護師', '理学療法士'] },
    iikae: { who: ['clinical', 'rehab', 'office'], make: '履歴書で通じる言い方と、使える条件', rel: ['tanaoroshi', 'compass'],
      k: ['職務経歴書', '履歴書', '転職', '言い換え', '言葉', '専門用語', '自己pr', 'キャリア', '看護師', '理学療法士'] },
    moyamoya: { who: ['clinical', 'rehab', 'office', 'manager'], make: '引っかかりやすい場面の整理', rel: ['karte', 'compass'],
      k: ['人間関係', 'ストレス', '辞めたい', '退職', '悩み', 'しんどい', '疲れ', '相談', '看護師', '理学療法士'] },
    karte: { who: ['clinical', 'rehab', 'manager'], make: '架空のカルテの読みもの', rel: ['moyamoya', 'compass'],
      k: ['人間関係', 'ストレス', '悩み', 'しんどい', '若手', '調整役', '責任者', '読み物'] },
    'daily-app': { who: ['clinical', 'rehab', 'office'], make: '日々の仕事の記録', rel: ['tanaoroshi', 'growth-76a805'],
      k: ['日報', '日記', '振り返り', '1on1', '面談', '記録', 'キャリア', '実績'] },
    'growth-76a805': { who: ['manager', 'rehab', 'clinical'], make: '仕事のメモと、企画のたね', rel: ['tanaoroshi', 'study-board'],
      k: ['企画', '発信', 'アイデア', '記事', 'note', '研修', '手順書', 'メモ', '記録'] },
    'him-quiz': { who: ['office', 'clinical'], make: '正誤と自信度から絞った復習', rel: ['study-board'],
      k: ['診療情報管理士', '試験', '資格', '問題集', '模試', '国際疾病分類', 'icd', 'コーディング', '勉強', '通信教育'] },
    'study-board': { who: [], make: '科目ごとの学習時間の記録', rel: ['him-quiz', 'english-trainer'],
      k: ['勉強', '資格', '試験', '学習記録', '勉強時間', '習慣', '通信教育', '大学院'] },
    'english-trainer': { who: [], make: '英作文と単語の練習', rel: ['study-board'],
      k: ['英語', '英会話', '英単語', '英作文', '勉強', '通勤'] },
    'gokigen-gacha': { who: [], make: '今日できそうな行動をひとつ', rel: ['ittan-horyu', 'madoakari'],
      k: ['疲れ', '休息', '気分転換', 'ストレス', 'セルフケア', '回復'] },
    'ittan-horyu': { who: [], make: '見直す日を決めた買い物のメモ', rel: ['gokigen-gacha'],
      k: ['買い物', '衝動買い', '節約', '家計', 'お金'] },
    madoakari: { who: [], make: '眺める作品', rel: ['futatsume', 'clinic-flow-3d'], k: ['病院', '夜勤', '作品', '癒やし', '風景'] },
    futatsume: { who: [], make: '水面のパズル', rel: ['madoakari'], k: ['パズル', 'ゲーム', '息抜き', '暇つぶし'] },
  };

  /* 同じ意味で使われる語。1行の中のどれで探しても、残りの語でも当てる */
  const SAME = [
    ['リハ', 'リハビリ', 'リハビリテーション', 'リハ室', 'リハ科', '理学療法', '作業療法', '言語聴覚', '療法士', 'pt', 'ot', 'st'],
    ['休診', '休業', '休み', 'お休み', '閉院時間', '診療時間'],
    ['掲示', '貼り紙', '張り紙', 'ポスター', 'お知らせ', '案内文'],
    ['承継', '継承', '引き継ぎ', 'm&a', '買収', '譲渡', '院長交代'],
    ['統合', 'pmi', '合併'],
    ['多拠点', '複数施設', '分院', '拠点', '巡回'],
    ['採用', '求人', '人材確保'],
    ['新任', '着任', '管理職', '管理者', '主任', '師長', '科長', 'リーダー', 'マネジメント', '役職者'],
    ['業務改善', '効率化', '省力化', '時短', 'ムダ', '無駄', '残業', 'dx'],
    ['書式', 'ひな形', '雛形', 'フォーマット', 'テンプレート', 'テンプレ', '様式'],
    ['待ち時間', '混雑', '待合'],
    ['売上', '収益', '収支', '損益', '利益', '黒字', '赤字', '経営改善'],
    ['転職', '職務経歴書', '履歴書', 'キャリア'],
    ['返信', '返事', 'メール', 'クレーム', '苦情'],
    ['勉強', '学習', '資格', '試験', '模試'],
    ['看護師', '看護', 'ナース'],
    ['医療事務', '受付', '事務'],
    ['しんどい', '辞めたい', '疲れ', 'ストレス', '人間関係', '悩み'],
  ];

  const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().trim();
  const fold = s => kata2hira(norm(s)).replace(/[\s・()/「」、。\-]/g, '');
  const words = s => norm(s).split(/[\s、。,・/]+/).filter(Boolean);
  const isAscii = s => /^[a-z0-9&]+$/.test(s);

  /* 語が語に当たるか。英数字(pt・dx など)は、別の単語の一部では当てない(option の pt など) */
  const hasTerm = (text, term) => isAscii(term)
    ? new RegExp('(^|[^a-z0-9])' + term.replace(/&/g, '\\&') + (term.length < 4 ? '($|[^a-z0-9])' : '')).test(text)
    : text.includes(term);

  const GROUPS = SAME.map(g => g.map(fold));
  /* 打たれた語に含まれる言いかえの組。長い文(「臨時休診のお知らせを作りたい」)でも、中の語で当てる */
  const groupsOf = word => GROUPS.filter(g => g.some(t => t === word || (t.length >= 2 && hasTerm(word, t))));

  function index(p, use) {
    const m = META[p.id] || { k: [], who: [] };
    return {
      name: [p.name, p.en].filter(Boolean).map(fold),
      keys: m.k.map(fold),
      line: norm([p.t, p.for].join(' ')),
      make: norm(m.make),
      side: norm([use && use.t, use && use.s, (p.facts || []).join(' ')].join(' ')),
    };
  }

  function scoreWord(ix, raw) {
    const w = fold(raw);
    if (!w) return 0;
    let s = 0;
    for (const n of ix.name) if (n === w) s = Math.max(s, 100); else if (hasTerm(n, w)) s = Math.max(s, 80);
    for (const k of ix.keys) {
      if (k === w) s = Math.max(s, 60);
      else if (hasTerm(k, w) || (k.length >= 2 && hasTerm(w, k))) s = Math.max(s, 45);
    }
    if (hasTerm(ix.line, raw)) s = Math.max(s, 40);
    if (hasTerm(ix.make, raw)) s = Math.max(s, 35);
    if (s < 25 && groupsOf(w).some(g => g.some(t => ix.keys.includes(t) || ix.name.some(n => hasTerm(n, t)) || hasTerm(fold(ix.line), t)))) s = 25;
    if (!s && hasTerm(ix.side, raw)) s = 10;
    return s;
  }

  /* 探す。返すのは { ids, partial }。すべての語に当たるものがなければ、一部に当たるものを partial: true で返す */
  function search(products, uses, query) {
    const ws = words(query);
    if (!ws.length) return { ids: products.map(p => p.id), partial: false };
    const rows = products.map((p, i) => {
      const ix = index(p, uses.find(u => u.id === p.use));
      const each = ws.map(w => scoreWord(ix, w));
      return { id: p.id, i, hit: each.filter(Boolean).length, s: each.reduce((a, b) => a + b, 0) };
    });
    const order = (a, b) => b.hit - a.hit || b.s - a.s || a.i - b.i;
    const full = rows.filter(r => r.hit === ws.length).sort(order);
    if (full.length || ws.length === 1) return { ids: full.map(r => r.id), partial: false };
    return { ids: rows.filter(r => r.hit > 0 && r.s >= 25).sort(order).map(r => r.id), partial: true };
  }

  /* 費用の区分。表示は PRODUCTS の facts の語のまま使い、ここでは絞り込みのためだけに分ける */
  const feeOf = p => {
    const f = (p.facts || []).join(' ');
    if (/デモは無料/.test(f)) return 'demo';
    if (/メールアドレスの登録/.test(f)) return 'mail';
    return 'free';
  };

  return { WHO, META, SAME, norm, words, search, feeOf };
});
