/* ================================================================
   Products の「探す」。言葉の言いかえ・職種・できあがるもの・関連と、並べ替えの計算(画面には触れない)。
   名前・一行・誰向け・利用条件の正は products/index.html の PRODUCTS。ここは探すためだけに足す情報を持つ。
     k    : 使う人が打ちそうな語。実際の用途に合うものだけ(できないことを書かない)。最初の3つは、その道具がいちばん応えられる語(点が同じとき、先に出す)
     who  : 主にどなた向けか(WHO のキー。多くて3つ)。決まった職種向けでなければ空
     make : 使うと分かること・できるもの(比べる表の1列)
     rel  : あわせて使う道具(1〜3点)
   道具を足したら、ここにも1行足す。抜けは scripts/tests/products-find.test.mjs が落とす。
   道具の中の書式・記事は products/inside.js(元のデータから scripts/products-inside.mjs が作る)。ここには書かない。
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
    keiji: { who: ['office', 'chief'], make: 'A4の掲示と、ホームページ・SNS用の文', rel: ['yawagaeshi', 'nidodema'],
      k: ['休診', '臨時休診', '休診日', '年末年始', 'お盆', '休み', '診療時間', '時間変更', '担当医', '代診', '貼り紙', '張り紙', 'ポスター', '案内文', 'お知らせ', '掲示物', '印刷', 'sns', 'ホームページ', '受付', 'クリニック', '掲示板', '休業案内', '院内ポスター', '案内', 'マスク', '書類作成'] },
    nidodema: { who: ['office', 'manager'], make: '手作業の一覧と、減らす・残すの仕分け', rel: ['medops', 'keiji'],
      k: ['業務改善', '効率化', '転記', 'fax', 'ファックス', '二重入力', '手入力', '紙', 'dx', 'ムダ', '無駄', '残業', '時短', '業務の見直し', '棚卸し', '事務', 'ペーパーレス', '生産性', '人手不足', '業務量', '手作業'] },
    yawagaeshi: { who: ['office', 'manager'], make: '返信文の案を3つ', rel: ['keiji', 'iikae'],
      k: ['返信', 'メール', '返事', '断り方', 'お断り', '文例', '文章', '敬語', 'クレーム', '苦情', '言い方', 'チャット', 'やわがえし', 'お詫び', '謝罪', 'おことわり', '催促'] },
    rehaboard: { who: ['manager', 'rehab'], make: '月の進み具合、月次レビュー、院長への報告書', rel: ['reha-checklist', 'medops', 'round-note'],
      k: ['リハビリ', 'リハビリテーション', '運動器', '理学療法士', '作業療法士', '単位', '単位数', 'キャンセル', '目標管理', '月次報告', '院長報告', '朝礼', 'kpi', 'ダッシュボード', '整形外科', '算定日数', '算定期限', '報告', 'リハボード', '言語聴覚士', '予実', '予実管理', '達成率', '稼働率', '生産性', 'セラピスト', '150日', '起算日', '残日数'] },
    medboard: { who: ['chief'], make: '2施設の来院から処置までの比較', rel: ['round-note', 'consult-simulator'],
      k: ['外来', '患者数', '来院数', '売上', '分院', '2施設', '施設比較', '経営', '経営分析', 'kpi', 'ダッシュボード', 'クリニック', 'メドボード', '理事長', '医師', '2拠点'] },
    'interview-kit': { who: ['chief', 'manager'], make: '職種に合わせた質問と、面接の評価メモ', rel: ['manager-starter', 'medops'],
      k: ['応募者', '採用', '面接', '人事', '質問集', '評価', '人材', '中途', '看護師採用', '求人', '人手不足', '面接官', '逆質問'] },
    'consult-simulator': { who: ['chief'], make: '診察体制ごとの、枠と需要の過不足', rel: ['medboard', 'clinic-flow-3d'],
      k: ['待ち時間', '混雑', '診察室', '2診', '二診', '診察体制', '外来', 'シミュレーション', 'クリニック', 'コンサルトシム', '理事長', '医師'] },
    'round-note': { who: ['chief'], make: '施設ごとの宿題と、次の訪問の議題', rel: ['medboard', 'medops', 'pmi-quest'],
      k: ['巡回', '訪問記録', '多拠点', '分院', '拠点', '本部', '課題管理', '宿題', '議題', 'pmi', '統合', 'エリアマネージャー', 'ラウンド', 'ラウンドノート', '理事長', '議事録', '多店舗', '施設比較'] },
    'manager-starter': { who: ['manager', 'rehab', 'clinical'], make: '着任後に確かめることと、記入式のシート', rel: ['medops', 'interview-kit', 'rehaboard'],
      k: ['昇進', '新任', '主任', '科長', '師長', '看護師長', '看護部長', '係長', 'リーダー', 'マネジメント', '1on1', 'ワンオンワン', '面談', '部下', '人材育成', '教育', '会議', '引き継ぎ', '着任', '管理者', '新人', '退職相談', '離職', '部下の退職', '課題管理', '報告', 'ai', '何から', '議事録', 'マネージャー', '看護主任', '中間管理職', '残業', '抱え込み', '年上の部下'] },
    medops: { who: ['chief', 'manager'], make: '手順と、担当・期限を書き込む表', rel: ['round-note', 'manager-starter', 'pmi-quest'],
      k: ['開業', '承継', '事業承継', '継承', '統合', 'pmi', 'm&a', '拠点統合', '閉院', '休止', '管理医師', '院長交代', '届出', '変更届', '手続き', '手順書', '保健所', '厚生局', '採用', '人事', '労務', '業務改善', '書式', 'ひな形', 'テンプレート', 'チェックリスト', '事務長', 'クリニック', '医療安全', '感染対策', '研修記録', 'インシデント', '電子カルテ', 'レセプト', '施設基準', '業務分担', '問い合わせ', '1on1', 'ai', '何から', '求人', '入職', '返戻', '就業規則', '人手不足', '理事長', '書類作成'] },
    'reha-checklist': { who: ['manager', 'rehab', 'chief'], make: 'リハ部門の点検の結果、KPIを記録する PDF とスプレッドシート', rel: ['rehaboard', 'manager-starter'],
      k: ['リハビリ', 'リハビリテーション', '運動器', '理学療法士', '作業療法士', '稼働率', 'キャンセル', 'kpi', '点検', '業務改善', '整形外科', 'スプレッドシート', 'pdf', 'リハチェックリスト', '言語聴覚士', '生産性', 'セラピスト', '予約枠', '予約率', '空き枠', '処方'] },
    'clinic-flow-3d': { who: ['chief', 'manager'], make: '1日ごとの待ち時間と収支の結果', rel: ['turnaround12', 'consult-simulator'],
      k: ['経営', '診療報酬', '点数', '収支', '損益', '開業', 'シミュレーション', 'ゲーム', '待ち時間', 'クリニック', '勉強', '学ぶ', 'クリニックタウン'] },
    turnaround12: { who: ['chief', 'manager'], make: '資金・信頼・士気がどう動いたかの結果', rel: ['pmi-quest', 'clinic-flow-3d'],
      k: ['経営', '赤字', '再建', '経営改善', '黒字化', '資金繰り', '資金', '事務長', 'ゲーム', 'クリニック', '勉強', '学ぶ'] },
    'pmi-quest': { who: ['chief', 'manager'], make: '優先しやすい観点と、見落としやすい論点', rel: ['medops', 'round-note', 'turnaround12'],
      k: ['承継', '事業承継', '継承', '統合', 'm&a', '院長交代', '引き継ぎ', '事務長', '経営', '診断', 'ゲーム', '勉強', '学ぶ'] },
    compass: { who: ['clinical', 'rehab'], make: '経験の言いかえと、3つの方向', rel: ['tanaoroshi', 'iikae'],
      k: ['キャリア', '転職', '強み', '自己分析', '働き方', '看護師', '理学療法士', '作業療法士', '柔道整復師', '診断', '将来', '適職', '向いている', 'コンパス', '薬剤師', '技師', '言語聴覚士', '自己理解'] },
    tanaoroshi: { who: ['clinical', 'rehab', 'office'], make: '職務経歴書と面接に使う材料', rel: ['iikae', 'compass'],
      k: ['職務経歴書', '履歴書', '転職', '棚おろし', '面接対策', '自己pr', '志望動機', '実績', 'キャリア', '強み', '看護師', '理学療法士', '薬剤師', '技師', '作業療法士'] },
    iikae: { who: ['clinical', 'rehab', 'office'], make: '履歴書で通じる言い方と、使える条件', rel: ['tanaoroshi', 'compass'],
      k: ['職務経歴書', '履歴書', '転職', '言い換え', '言葉', '専門用語', '自己pr', 'キャリア', '看護師', '理学療法士'] },
    moyamoya: { who: ['clinical', 'rehab', 'office'], make: '引っかかりやすい場面の整理', rel: ['karte', 'compass'],
      k: ['人間関係', 'ストレス', '辞めたい', '退職', '悩み', 'しんどい', 'つらい', '疲れ', '相談', '看護師', '理学療法士', 'メンタル', 'モヤモヤ'] },
    karte: { who: ['clinical', 'rehab'], make: '架空のカルテの読みもの', rel: ['moyamoya', 'compass'],
      k: ['読み物', '若手', '調整役', '責任者', '人間関係', 'ストレス', '悩み', 'しんどい'] },
    'daily-app': { who: ['clinical', 'rehab', 'office'], make: '日々の仕事の記録', rel: ['tanaoroshi', 'growth-76a805'],
      k: ['日報', '日記', '振り返り', '1on1', '面談', '記録', 'キャリア', '実績', 'キャリアログ'] },
    'growth-76a805': { who: ['manager', 'rehab', 'clinical'], make: '仕事のメモと、企画のたね', rel: ['tanaoroshi', 'study-board'],
      k: ['企画', '発信', 'アイデア', '記事', 'note', '研修', '手順書', 'メモ', '記録'] },
    'him-quiz': { who: ['office', 'clinical'], make: '正誤と自信度から絞った復習', rel: ['study-board'],
      k: ['診療情報管理士', '試験', '資格', '問題集', '模試', '国際疾病分類', 'icd', 'コーディング', '勉強', '通信教育', 'icd10', 'icd11', 'dpc', '退院時要約', '退院時サマリー', '医学用語', '医療統計', '人口動態', 'がん登録', '疾病分類', '死因統計', 'ヒムクイズ'] },
    'study-board': { who: [], make: '科目ごとの学習時間の記録', rel: ['him-quiz', 'english-trainer'],
      k: ['勉強', '資格', '試験', '国家試験', '学習記録', '記録帳', '勉強時間', '習慣', '通信教育', '大学院', 'スタディボード', '続かない', '三日坊主'] },
    'english-trainer': { who: [], make: '英作文と単語の練習', rel: ['study-board'],
      k: ['英語', '英会話', '英単語', '英作文', '勉強', '通勤', 'デイリーイングリッシュ', '続かない'] },
    'gokigen-gacha': { who: [], make: '今日できそうな行動をひとつ', rel: ['ittan-horyu', 'madoakari'],
      k: ['疲れ', '休息', '気分転換', 'ストレス', 'セルフケア', '回復', '癒やし', 'メンタル', 'やる気'] },
    'ittan-horyu': { who: [], make: '見直す日を決めた買い物のメモ', rel: ['gokigen-gacha'],
      k: ['買い物', '衝動買い', '無駄遣い', 'むだづかい', '節約', '家計', 'お金'] },
    madoakari: { who: [], make: '眺める作品', rel: ['futatsume', 'clinic-flow-3d'], k: ['病院', '夜勤', '作品', '癒やし', '風景'] },
    futatsume: { who: [], make: '水面のパズル', rel: ['madoakari'], k: ['パズル', '息抜き', '暇つぶし', 'ゲーム'] },
  };

  /* 同じ意味で使われる語。1行の中のどれで探しても、残りの語でも当てる */
  const SAME = [
    ['リハ', 'リハビリ', 'リハビリテーション', 'リハ室', 'リハ科', '理学療法', '作業療法', '言語聴覚', '療法士', 'セラピスト', 'pt', 'ot', 'st'],
    ['休診', '休業', '休み', 'お休み', '診療時間'],
    ['閉院', '廃院', '廃業', '閉める', '休止'],
    ['医療安全', 'インシデント', 'ヒヤリハット', 'ヒアリハット', '事故報告'],
    ['届出', '届け出', '手続き'],
    ['マニュアル', '手順書', '手順'],
    ['スプレッドシート', 'エクセル', 'excel'],
    ['言いかえ', '言い換え', '言い替え'],
    ['算定期限', '算定日数', '算定日数上限'],
    ['離職', '退職', '辞める', '辞めたい', '定着'],
    ['掲示', '貼り紙', '張り紙', '貼紙', '張紙', 'ポスター', 'ポップ', 'お知らせ', '案内文'],
    ['承継', '継承', '事業承継', '事業継承', 'm&a', '買収', '譲渡', '院長交代'],
    ['統合', 'pmi', '合併'],
    ['訪問診療', '在宅医療', '在宅診療', '在宅', '往診'],
    ['引き継ぎ', '引継ぎ', '引継', '申し送り'],
    ['多拠点', '複数施設', '多店舗', '多施設', '分院', '拠点', '巡回'],
    ['採用', '人材確保', '求人'],
    ['棚卸し', '棚おろし'],
    ['入職', 'オリエンテーション'],
    ['レセプト', '返戻', '査定'],
    ['柔道整復師', '柔整師', '柔整'],
    ['癒やし', '癒し'],
    ['新任', '着任', 'マネージャー', '管理職', '管理者', '主任', '師長', '看護部長', '看護管理', '科長', 'リーダー', 'マネジメント', '役職者'],
    ['業務改善', '効率化', '省力化', 'ペーパーレス', '時短', 'ムダ', '無駄', '残業', 'dx'],
    ['書式', 'ひな形', 'ひな型', '雛形', '雛型', 'フォーマット', 'テンプレート', 'テンプレ', '様式'],
    ['待ち時間', '混雑', '待合'],
    ['売上', '収益', '収支', '損益', '利益', '黒字', '赤字', '経営改善'],
    ['患者数', '集患', '集客', '来院数'],
    ['転職', '職務経歴書', '職歴書', '履歴書', 'キャリア'],
    ['返信', '返事', 'メール', 'クレーム', '苦情'],
    ['勉強', '学習', '学ぶ', '学び'],
    ['資格', '試験', '模試', '受験', '検定', '国家試験', '資格試験', '試験勉強', '資格勉強', '受験勉強'],   // 学びの語と分ける(経営のゲームは「勉強」で当たるが、試験の道具ではない)
    ['看護師', '看護', '看護職', 'ナース'],
    ['医療事務', '受付', '事務'],
    ['事務長', '事務部長'],
    ['電子カルテ', '電カル'],
    ['ai', '生成ai', 'chatgpt'],
    ['自己pr', 'じこpr'],
    ['向いている', '向いてる', '適職', '天職'],
    ['しんどい', 'つらい', '辛い', '辞めたい', '疲れ', '疲れた', 'つかれ', 'つかれた', 'ストレス', '人間関係', '悩み', '上司'],
  ];

  /* 読み。変換の前や、かなのまま打たれたときに、漢字の語へ置きかえる(3字からは打ちかけでも当てる) */
  const READ = {
    きゅうしん: '休診', りんじきゅうしん: '臨時休診', おやすみ: '休み', ねんまつねんし: '年末年始', だいしん: '代診', しんりょうじかん: '診療時間',
    おぼん: 'お盆', けいじ: '掲示', けいじじたく: '掲示じたく', はりがみ: '貼り紙', あんない: '案内文', いんさつ: '印刷',
    てんき: '転記', にじゅうにゅうりょく: '二重入力', にどてま: '二度手間', ざんぎょう: '残業', ぎょうむかいぜん: '業務改善', こうりつか: '効率化', ひとでぶそく: '人手不足',
    へんしん: '返信', へんじ: '返事', ことわりかた: '断り方', くじょう: '苦情', けいご: '敬語',
    りがくりょうほう: '理学療法', さぎょうりょうほう: '作業療法', うんどうき: '運動器', たんいすう: '単位数', さんてい: '算定日数', もくひょう: '目標管理', ちょうれい: '朝礼', よじつ: '予実', かどうりつ: '稼働率', ほうこく: '報告',
    がいらい: '外来', かんじゃすう: '患者数', うりあげ: '売上', けいえい: '経営', まちじかん: '待ち時間', こんざつ: '混雑',
    めんせつ: '面接', さいよう: '採用', えむあんどえー: 'm&a', じんじ: '人事', しつもん: '質問集', きゅうじん: '求人',
    じゅんかい: '巡回', ぶんいん: '分院', きょてん: '拠点', ほんぶちょう: '本部長', かだい: '課題管理', ぎじろく: '議事録',
    しんにん: '新任', しゅにん: '主任', かんりしょく: '管理職', しちょう: '師長', めんだん: '面談', ぶか: '部下', ひきつぎ: '引き継ぎ', もうしおくり: '申し送り', かいぎ: '会議', りしょく: '離職', たいしょく: '退職', やめたい: '辞めたい',
    しょうけい: '承継', とうごう: '統合', へいいん: '閉院', かいぎょう: '開業', とどけで: '届出', てつづき: '手続き', ほけんじょ: '保健所', ろうむ: '労務', いりょうあんぜん: '医療安全', かんせん: '感染対策', けんしゅう: '研修記録', しせつきじゅん: '施設基準', ひながた: 'ひな形', しょしき: '書式', へんれい: '返戻', てじゅん: '手順書', じむちょう: '事務長', いんちょう: '院長', うけつけ: '受付', いりょうじむ: '医療事務',
    ほうもんしんりょう: '訪問診療', おうしん: '往診', ざいたく: '在宅', しんりょうほうしゅう: '診療報酬', あかじ: '赤字', てんしょく: '転職', りれきしょ: '履歴書', しょくむけいれき: '職務経歴書', じこぶんせき: '自己分析', つよみ: '強み', たなおろし: '棚卸し', いいかえ: '言いかえ', かんごし: '看護師',
    にんげんかんけい: '人間関係', なやみ: '悩み', にっぽう: '日報', しんりょうじょうほうかんりし: '診療情報管理士', しけん: '試験', しかく: '資格', まどあかり: '窓あかり', やわへん: 'やわ返', べんきょう: '勉強', えいご: '英語', えいたんご: '英単語', かいもの: '買い物', いやし: '癒やし',
  };

  /* これだけでは絞れない語。ほかの語があるときは使わない */
  const WEAK = ['くりにっく', '病院', '医療機関', '診療所', '仕事', '職場', '方法', '書き方', '作り方', 'やり方', '進め方', '自分'];
  /* どの道具にも当てはまる広い語。これだけなら絞らずに全部見せる */
  const BROAD = ['病院', '医療機関', '診療所', '仕事', '職場'];
  /* 人の立場を指す語。「誰向け」に書いてある道具を先に出す */
  const ROLE = ['院長', '理事長', '事務長', '本部長', '主任', '看護師', '受付', '管理職'];
  /* 用件と並べて打たれた立場の語(事務長 転職)。用件に当たる道具だけを出し、立場は並び順にだけ使う */
  const WHOM = [...ROLE, '医師', '師長', '看護師長', '看護部長', '科長', '事務部長', '分院長'];

  const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().trim();
  const kana = s => kata2hira(norm(s));   // 全角/半角・大文字/小文字・ひらがな/カタカナをそろえる(区切りは残す)
  const fold = s => kana(s).replace(/[\s・()/「」、。\-!?]/g, '');
  const isAscii = s => /^[a-z0-9&]+$/.test(s);
  const strip = f => { const t = WEAK.reduce((x, w) => x.split(w).join(''), f); return t.length >= 2 ? t : ''; };

  /* 打たれた文を語に分ける。漢字・カタカナ・英数字の後の助詞でも切る(院長に報告 → 院長/報告)。
     記号だけ・かなや英字の1字だけの語は、打ちかけなので数えない */
  function words(q) {
    // 長い貼り付けで画面が止まらないよう、照合に使うのは先頭の 100 字まで
    const list = norm(String(q || '').slice(0, 100)).replace(/1\s*on\s*1/g, '1on1').replace(/([一-龠々ァ-ヶーa-z0-9])[のがにをでへと](?=[^\s、。]{2})/g, '$1 ')
      .split(/[\s、。,・/]+/).filter(w => { const f = fold(w); return f.length > 1 ? !/^ー+$/.test(f) : /[一-龠]/.test(f); });
    // 送り仮名で終わる言い回し(減らしたい・長い・作る)も、知っている語を含まなければ、ほかの語があるときは使わない
    const strong = list.filter(w => { const f = fold(w); return !WEAK.includes(f) && !(/[一-龠][ぁ-ん]+$/.test(f) && !termsIn(f).length); });
    return strong.length ? strong : list;
  }

  /* 語が語に当たるか。英数字(pt・dx など)は、別の単語の一部では当てない(option の pt など) */
  const hasTerm = (text, term) => isAscii(term)
    ? new RegExp('(^|[^a-z0-9])' + term.replace(/&/g, '\\&') + (term.length < 4 ? '($|[^a-z0-9])' : '')).test(text)
    : text.includes(term);

  /* 送り仮名の違い(申送り・申し送り)と、長音の違い(マネジャー・マネージャー)をならす */
  const kanjiOnly = s => s.replace(/[ぁ-ん]/g, '');
  const noBar = s => s.replace(/ー/g, '');
  const alike = (word, t) => {
    const a = kanjiOnly(word), b = kanjiOnly(t);
    if (a.length >= 2 && a === b && (a !== word || b !== t) && /^[一-龠々]+$/.test(a)) return true;
    const c = noBar(t);
    return c !== t && c.length >= 4 && noBar(word).includes(c);
  };

  /* かなだけの語を、読みから漢字の語へ。ぴったり → 打ちかけ → 文の中に含まれるもの の順 */
  const READS = Object.keys(READ);
  function fromReading(word) {
    if (!/^[ぁ-んー]{2,}$/.test(word)) return [];
    const hit = [r => r === word, r => r.startsWith(word), r => r.length >= 4 && word.includes(r)].map(f => READS.filter(f)).find(l => l.length) || [];
    return hit.map(r => READ[r]);
  }

  const GROUPS = SAME.map(g => g.map(fold));
  const KNOWN = [...new Set(GROUPS.flat().concat(Object.values(META).flatMap(m => m.k.map(fold)), ROLE))].filter(t => t.length >= 2);
  /* 打たれた語の中にある知っている語。長い語に含まれる短い語は捨てる(ヒヤリハット の リハ、事務長 の 事務) */
  function termsIn(word) {
    // 訪問看護・看護助手 などの中の「看護」は、看護師向けの道具に当てない
    const hit = KNOWN.filter(t => t === word || (t !== '看護' && hasTerm(word, t)) || alike(word, t));
    return hit.filter(t => !hit.some(u => u !== t && u.includes(t)) && !splitsKana(word, t));
  }
  /* 2字のかなの語が、かなの続きの途中にあるときは別の語とみなす(ヒヤリハ… の リハ) */
  function splitsKana(word, t) {
    if (t.length > 2 || !/^[ぁ-んー]+$/.test(t)) return false;
    const i = word.indexOf(t);
    if (word[i + t.length] === 'ー') return true;   // リハーサル の リハ
    return i > 0 && /[ぁ-んー]/.test(word[i - 1]);
  }

  /* 1字だけ違う・抜けている・多いか(製品名の打ちまちがい用) */
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  }
  /* 何にも当たらなかった語が、製品名と1字違いか(かな4字・英字6字から) */
  function nearName(p, word) {
    if (word.length < (isAscii(word) ? 6 : 4) || !/^([a-z0-9]+|[ぁ-んー]+)$/.test(word)) return false;
    return [p.name, p.en, ...(META[p.id] || { k: [] }).k.filter(k => /^[ァ-ヶー]+$/.test(k))].filter(Boolean).map(fold)
      .some(n => n.length >= 4 && near(word, n));
  }

  function index(p, use) {
    const m = META[p.id] || { k: [], who: [] };
    return {
      name: [p.name, p.en].filter(Boolean).flatMap(n => [n, ...n.split(/\s+/)]).map(fold),
      keys: m.k.map(fold),
      who: norm(p.for),
      line: kana([p.t, p.for].join(' ')),
      make: kana(m.make),
      side: kana([use && use.t, use && use.s, (p.facts || []).join(' ')].join(' ')),
    };
  }

  function scoreWord(ix, raw) {
    const whole = fold(raw), w = strip(whole) || whole;
    const terms = termsIn(w), generic = terms.includes(w);
    let s = 0;
    for (const n of ix.name) {
      if (n === whole && !generic) s = Math.max(s, 100);
      else if (generic ? hasTerm(n, w) : hasTerm(n, w) || (isAscii(w) && n.startsWith(w))) s = Math.max(s, generic ? 58 : 80);
    }
    if (ROLE.includes(w)) {   // 「誰向け」に書いてある立場。最初に書いてあれば、少しだけ先に(事務長 → 「新任の事務長・医療管理職に」が「院長・事務長に」より先)
      const who = ix.who.split(w === '院長' ? '分院長' : '\n').join(''), at = who.indexOf(w);
      if (at >= 0) s = Math.max(s, ROLE.some(r => r !== w && who.includes(r) && who.indexOf(r) < at) ? 70 : 72);
    }
    if (ix.keys.includes(w)) s = Math.max(s, 60);
    else if (ix.keys.some(k => terms.includes(k) || (hasTerm(k, w) && !splitsKana(k, w)))) s = Math.max(s, ROLE.includes(w) ? 20 : 45);
    if (s < 40 && !ROLE.includes(w) && hasTerm(ix.line.replace(/事務長/g, w === '事務' ? '' : '事務長'), kana(raw))) s = 40;
    if (s < 35 && hasTerm(ix.make, kana(raw))) s = 35;
    if (s < 25 && GROUPS.some(g => g.some(t => terms.includes(t)) && g.some(t => ix.keys.includes(t)))) s = 25;
    if (!s && hasTerm(ix.side, kana(raw))) s = 10;
    return s;
  }

  /* 同じ点なら、仕事で使う道具を、学ぶ・楽しむ道具より先に */
  const LATER = { learn: 1, play: 1 };

  /* 探す。返すのは { ids, partial }。すべての語に当たるものがなければ、一部に当たるものを partial: true で返す。
     near(id) は、点が同じときに先に出す道具か */
  function search(products, uses, query, near) {
    const ws = words(query), f = ws.map(fold), all = { ids: products.map(p => p.id), partial: false };
    if (!ws.length || f.every(w => BROAD.includes(w))) return all;
    const reads = ws.map((w, i) => fromReading(f[i]));
    const need = f.map(w => !WHOM.includes(w)), subject = need.some(Boolean) ? need : f.map(() => true);
    const table = products.map(p => {
      const ix = index(p, uses.find(u => u.id === p.use));
      return ws.map((w, i) => Math.max(scoreWord(ix, w), ...reads[i].map(r => scoreWord(ix, r))));
    });
    f.forEach((w, i) => { if (table.every(t => !t[i])) products.forEach((p, k) => { if (nearName(p, w)) table[k][i] = 50; }); });
    const rows = products.map((p, i) => {
      const main = table[i].filter((v, k) => v && subject[k]);
      return { id: p.id, i, later: LATER[p.use] || 0, main: main.length, m: main.reduce((a, b) => a + b, 0), hit: table[i].filter(Boolean).length, s: table[i].reduce((a, b) => a + b, 0) };
    });
    const order = (a, b) => b.main - a.main || b.hit - a.hit || b.s - a.s || a.later - b.later || (near ? near(b.id) - near(a.id) : 0) || a.i - b.i;
    const total = subject.filter(Boolean).length, ids = list => list.sort(order).map(r => r.id);
    const full = rows.filter(r => r.main === total);
    if (full.length || total === 1) return { ids: ids(full), partial: false };
    return { ids: ids(rows.filter(r => r.main > 0 && r.m >= 25)), partial: true };
  }

  /* 道具の中の書式・記事(products/inside.js の groups)。用件の語が全部当たるものを、よく当たる順に返す。
     全部に当たるものがなければ、名前か探すときの語にじかに当たる語がいちばん多いものを part: true で返す(訪問診療の夜間対応 → 訪問診療の運用点検表)。
     かなの語は語の頭からだけ当てる(シフト を タスクシフト に当てない) */
  const onlyKana = w => /^[ぁ-んー]+$/.test(w);
  function inside(groups, query) {
    const ws = words(query), f = ws.map(fold);
    if (!ws.length || f.every(w => BROAD.includes(w))) return [];
    const need = f.map(w => !WHOM.includes(w)), subject = need.some(Boolean) ? need : f.map(() => true);
    const score = (x, word) => {
      const w = strip(word) || word, terms = termsIn(w);
      if (hasTerm(x.name, w) && !splitsKana(x.name, w)) return 60;
      if (WHOM.includes(w)) return 0;   // 立場の語は、名前にあるときだけ(院長 で「院長交代」の書式を出さない)
      if (x.keys.includes(w)) return 50;
      if (x.keys.some(k => onlyKana(w) ? k.startsWith(w) : hasTerm(k, w))) return 40;
      if (terms.some(t => (hasTerm(x.name, t) && !splitsKana(x.name, t)) || x.keys.includes(t))) return 35;
      return GROUPS.some(g => g.some(t => terms.includes(t)) && g.some(t => x.keys.includes(t) || hasTerm(x.name, t))) ? 20 : 0;
    };
    const out = [];
    (groups || []).forEach((g, gi) => g.items.forEach(([t, slug, k], i) => {
      const x = { name: fold(t), keys: String(k || '').split(' ').filter(Boolean).map(fold) };
      const v = f.map(w => Math.max(score(x, w), ...fromReading(w).map(r => score(x, fold(r)))));
      const main = v.filter((n, j) => subject[j]);
      out.push({ id: g.id, kind: g.kind, t, u: '../' + g.dir + '/' + slug + '/index.html', part: !main.every(Boolean), title: main.some(n => n >= 60) && !f.every(w => WEAK.includes(w)), hit: main.filter(n => n >= 35).length, min: Math.min(...main), s: v.reduce((a, b) => a + b, 0), n: gi * 1000 + i });
    }));
    const full = out.filter(h => !h.part), most = Math.max(...out.map(h => h.hit), 0);
    return (full.length ? full : out.filter(h => most && h.hit === most)).sort((a, b) => b.s - a.s || a.n - b.n);
  }

  /* 道具と、その中の書式・記事を合わせて探す。書式だけが当たる道具は、名前で当たった道具の後ろ(道具に全部は当たらないときは前)に置く。
     top は、書式への入口を行の上に出す道具。書式の題に語が入っている(会議 → 会議改善チェックリスト)か、書式だけが当たって並んでいる道具 */
  function searchAll(products, uses, groups, query) {
    const hits = inside(groups, query), by = {};
    hits.forEach(h => (by[h.id] = by[h.id] || []).push(h));
    const f = words(query).map(fold).flatMap(w => [w, ...fromReading(w).map(fold)]), titled = id => (by[id] || []).some(h => h.title);
    const named = id => { const p = products.find(x => x.id === id); return [p.name, p.en].filter(Boolean).some(n => f.some(w => hasTerm(fold(n), w))); };
    // 点が同じなら、書式の題に語が入っている道具と、その語にいちばん応えられる道具を先に
    const a = search(products, uses, query, id => titled(id) || (META[id] || { k: [] }).k.slice(0, 3).some(k => f.includes(fold(k))));
    const part = hits.length > 0 && hits[0].part, none = a.partial || !a.ids.length;   // none: 全部の語に当たる道具がない
    const own = [...new Set(hits.filter(h => part || !a.ids.length || h.min >= 35).map(h => h.id))], plus = [...a.ids, ...own.filter(id => !a.ids.includes(id))];
    const [ids, partial] = part ? (none ? [plus, true] : [a.ids, false]) : !none ? [plus, false] : own.length ? [own, false] : [a.ids, a.partial];
    const top = ids.filter(id => by[id] && (!a.ids.includes(id) || ((none || !part) && titled(id) && !named(id))));
    return { ids, partial, inside: by, top };
  }

  /* 費用の区分。表示は PRODUCTS の facts の語のまま使い、ここでは絞り込みのためだけに分ける。
     facts に費用が書かれていない道具は、どの区分にも入れない(無料と言い切らない) */
  const feeOf = p => {
    const f = (p.facts || []).join(' ');
    if (/¥/.test(f)) return 'paid';
    if (/デモは無料/.test(f)) return 'demo';
    if (/メールアドレス/.test(f)) return 'mail';
    return /無料/.test(f) ? 'free' : '';
  };

  return { WHO, WHOM, META, SAME, norm, words, search, searchAll, inside, feeOf };
});
