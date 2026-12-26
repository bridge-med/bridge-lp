/* ================================================================
   用事の一覧 — トップと一覧の入口の唯一の情報源
   13 の領域ごとに「いまの状況 → 使う書式・記事」を並べる。
   公開中のものが1件もない領域は、生成のときに落ちる(憲法第14条)。
   say は、使う人がいま言いそうな言葉で書く。同じ書式を複数の領域から指してよい。
   tpl はテンプレートの id、art は記事の id。
   ================================================================ */
export const DOMAINS = [
  { id: 'opening', label: '開業', rows: [
    { say: '診療所を新しく開く', tpl: 'opening-schedule' },
  ] },
  { id: 'succession', label: '事業承継', rows: [
    { say: '開設者が替わる、個人から法人へ切り替える', tpl: 'succession-schedule' },
    { say: '院長(管理者)だけが替わる', tpl: 'kanri-ishi-contacts' },
  ] },
  { id: 'pmi', label: '引き継いだ後(PMI)', rows: [
    { say: '引き継いだ診療所の最初の100日を進める', tpl: 'pmi-100days' },
    { say: '現場の人に、いまのやり方を聞く', tpl: 'site-hearing-sheet' },
  ] },
  { id: 'merger', label: '拠点統合', rows: [
    { say: '統合を任されたばかり', tpl: 'integration-first-checklist' },
    { say: '統合日が決まり、工程を組む', tpl: 'merger-schedule' },
  ] },
  { id: 'closing', label: '閉院', rows: [
    { say: '診療所を閉じる', tpl: 'closing-schedule' },
  ] },
  { id: 'recruiting', label: '採用', rows: [
    { say: '面接で聞くことをそろえる', tpl: 'interview-check-sheet' },
    { say: '採用が決まり、入職を迎える', tpl: 'hiring-onboarding' },
  ] },
  { id: 'people', label: '人事', rows: [
    { say: '毎月の1on1を始める', tpl: 'oneonone-sheet' },
  ] },
  { id: 'labor', label: '労務', rows: [
    { say: '退職の申し出を受けた', tpl: 'leaving-handover' },
  ] },
  { id: 'management', label: '経営管理', rows: [
    { say: '事務長に着任した', tpl: 'new-director-30days' },
    { say: '毎月の数字を見て、決める', tpl: 'monthly-management' },
  ] },
  { id: 'kaizen', label: '業務改善', rows: [
    { say: '困りごとを1つ、4週間で試す', tpl: 'kaizen-4weeks' },
    { say: '看護師と事務の分担を見直す', tpl: 'role-assignment-sheet' },
  ] },
  { id: 'safety', label: '医療安全', rows: [
    { say: '必要な体制がそろっているか確かめる', tpl: 'safety-system-check' },
    { say: '研修の記録を残す', tpl: 'safety-training-record' },
  ] },
  { id: 'homecare', label: '在宅医療', rows: [
    { say: '夜間・急変・災害の備えを点検する', tpl: 'homecare-operation-check' },
  ] },
  { id: 'rehab', label: 'リハビリテーション', rows: [
    { say: '人の配置と記録を毎月確かめる', tpl: 'rehab-monthly-check' },
  ] },
  { id: 'contact', label: '問い合わせの文', rows: [
    { say: '保健所やベンダーに質問を送る', tpl: 'inquiry-letters' },
  ] },
];
export const domainsOf = (tplId) => DOMAINS.filter((d) => d.rows.some((r) => r.tpl === tplId));
