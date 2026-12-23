/* 道具の中の書式・記事の索引。scripts/products-inside.mjs が作る(手で編集しない)。1件は [名前, 置き場所, 探すときの語] */
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.BRIDGE_INSIDE = data;
})(typeof self !== 'undefined' ? self : this, function () {
  return [
    { id: "medops", kind: "書式", dir: "medops/templates", items: [
      ["クリニック統合の初動チェックリスト","integration-first-checklist","PMI 合併 初動 保健所 厚生局"],
      ["現場ヒアリングシート","site-hearing-sheet","PMI 統合 承継 属人化 面談 聞き取り 業務改善"],
      ["管理医師変更の工程表","kanri-ishi-change-contacts","管理者の要件 院長交代 管理者変更 保健所 厚生局 麻薬 理事 承継 施設基準 届出"],
      ["医療安全研修記録テンプレート","safety-training-record","感染対策 医薬品 医療機器 出席簿 議事録"],
      ["面接確認事項シート","interview-check-sheet","求人 選考 看護師 医療事務 採用基準 人事"],
      ["新任事務長の最初の30日チェックリスト","new-director-first-30days","引き継ぎ 着任 鍵 口座 契約 就業規則 施設基準"],
      ["業務分担整理シート","role-assignment-sheet","看護師 事務 役割 属人化 タスクシフト 業務改善"],
      ["行政・ベンダー問い合わせ文テンプレート","inquiry-letter-templates","メール 文例 保健所 厚生局 ベンダー 解約 データ移行 電話"],
      ["診療所開業の工程表","opening-schedule","開業届 青色申告 新規開業 開設届 保険医療機関 指定申請 外来医師過多区域 保健所 厚生局 内覧会 施設基準 届出"],
      ["承継・開設者変更の工程表","succession-schedule","事業承継 譲渡 M&A 法人化 個人から法人 遡及指定 予定届出書 廃止 新規 施設基準 届出 閉院"],
      ["引き継いだ後の100日シート","pmi-100days","PMI 買収後 統合後 承継 M&A 着任 面談 離職"],
      ["拠点統合の工程表","merger-schedule","合併 分院 集約 移転 機能移転 予定届出書 電子カルテ 施設基準 届出 閉院 PMI"],
      ["閉院の工程表","closing-schedule","廃業届 廃院 廃止届 休止 カルテ保存 診療録 麻薬 解雇 離職票 エックス線 保健所 厚生局 統合"],
      ["採用から入職後3か月の手続き表","hiring-onboarding","求人票 内定 労働条件通知書 雇用契約 健康診断 社会保険 雇用保険 資格取得 オンボーディング 人事 労務"],
      ["退職と引き継ぎの手続き表","leaving-handover","離職 辞める 有給 資格喪失 離職票 後任 属人化 労務 人事 施設基準 届出"],
      ["月次の経営会議シート","monthly-management","経営会議 KPI 収支 患者数 人件費 資金繰り 返戻 議事録 事務長"],
      ["4週間の業務改善シート","kaizen-4weeks","カイゼン PDCA 残業 効率化 ムダ 手順"],
      ["医療安全の体制点検表","safety-system-check","立入検査 指針 感染対策 医薬品 医療機器 放射線 委員会 インシデント ヒヤリハット 麻薬"],
      ["訪問診療の運用点検表","homecare-operation-check","往診 オンコール 当番 看取り 麻薬 人工呼吸器 在宅酸素 停電 災害 BCP"],
      ["リハ部門の毎月の点検表","rehab-monthly-check","理学療法士 作業療法士 専従 専任 計画書 単位 施設基準 届出 疾患別"],
      ["医療管理職向け1on1シート","oneonone-sheet","面談 部下 人事 評価 定着"],
    ] },
    { id: "medops", kind: "記事", dir: "medops/articles", items: [
      ["クリニック統合で最初に整理すべき10項目","clinic-integration-first-10","クリニック統合 PMI 初動 WBS"],
      ["管理医師変更時のタスク一覧","kanri-ishi-change-tasks","管理医師変更 行政届出 保健所 厚生局"],
      ["電子カルテ移行で移せる情報と移せない情報","ehr-migration-data","電子カルテ データ移行 ORCA ベンダー確認"],
      ["新任事務長が最初の30日で確認すること","new-jimucho-first-30days","新任事務長 引き継ぎ マネジメント"],
      ["行政へ確認するときの質問文の作り方","gyosei-question-writing","行政確認 問い合わせ文 保健所 文例"],
      ["医療職出身管理職が最初に覚えるバックオフィス業務","backoffice-for-clinicians","新任管理職 バックオフィス マネジメント"],
      ["看護師と事務の業務分担を整理する方法","nurse-clerk-role-split","業務分担 看護師 医療事務"],
      ["AIで医療管理業務を効率化するときの注意点","ai-for-medical-admin","AI活用 情報管理 文書作成"],
    ] },
    { id: "manager-starter", kind: "書式", dir: "manager-starter/templates", items: [
      ["新任管理職の最初の7日チェックリスト","first-7days-checklist",""],
      ["初めての1on1質問シート","first-oneonone-questions",""],
      ["チーム課題整理シート","team-issue-sheet",""],
      ["上司報告の基本フォーマット","boss-report-format",""],
      ["管理職業務セルフチェック","manager-selfcheck",""],
      ["会議改善チェックリスト","meeting-improvement-checklist",""],
      ["メンバー情報整理シート(簡易版)","member-info-sheet",""],
      ["チーム業務の書き出しシート(15分版)","team-task-writeout",""],
      ["医療管理職のAI利用ルール(1枚版)","ai-rules-for-managers",""],
      ["管理職就任前に確認したい10項目","pre-promotion-checklist",""],
    ] },
    { id: "manager-starter", kind: "記事", dir: "manager-starter/articles", items: [
      ["医療専門職が管理職になって最初の30日で確認すること","first-30days-manager","新任管理職 最初の30日 就任"],
      ["初めての1on1で何を聞けばよいか","first-oneonone","1on1 面談 メンバー対応"],
      ["上司への報告で押さえる4項目","boss-report-4items","上司報告 報告フォーマット ホウレンソウ"],
      ["チーム課題を一覧化する方法","team-issues-list","課題管理 チーム運営"],
      ["「自分でやった方が早い」から抜け出す方法","delegation-escape","業務分担 任せ方 抱え込み"],
      ["医療現場の会議が長くなる理由と改善方法","meetings-too-long","会議 アジェンダ 会議改善"],
      ["医療管理職が最初に見るべき数字","first-numbers","KPI 数字 実績管理"],
      ["年上の部下へ仕事を依頼するときの考え方","older-subordinates","年上の部下 依頼 チーム運営"],
      ["新任管理職が抱え込みすぎているサイン","overload-signs","抱え込み 自己管理 セルフチェック"],
      ["部下から退職相談を受けたとき最初にすること","resignation-consult","退職相談 メンバー対応 面談"],
    ] },
  ];
});
