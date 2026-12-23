/* ================================================================
   現在地チェック(セルフチェック) — 唯一の情報源
   医学的・心理学的な診断ではない。管理職業務の整理を目的とした
   セルフチェックであり、結果は端末内で完結し保存しない。
   結果は「タイプの断定」ではなく「いま整えると効きやすい領域」の
   提示に留める(第9条2号: 正解を与えるのではなく選択肢を増やす)。
   ================================================================ */

export const DIAG = {
  title: '新任管理職の現在地チェック',
  lead: '12問・約3分。いまのチーム運営を4つの領域で振り返り、最初に整えると効きやすいところを確認します。',
  notice: 'これは医学的・心理学的な診断ではなく、管理職業務を整理するためのセルフチェックです。回答と結果はこの端末上で完結し、保存も送信もされません。',
  options: [
    { value: 2, label: 'できている' },
    { value: 1, label: '一部できている' },
    { value: 0, label: 'まだできていない' },
  ],
  /* 4領域。resultの優先順位もこの並び(土台から順に) */
  areas: [
    { id: 'grasp', name: '現状把握' },
    { id: 'dialogue', name: 'メンバーとの対話' },
    { id: 'system', name: 'チーム運営の仕組み' },
    { id: 'numbers', name: '数字と改善' },
  ],
  questions: [
    { id: 'q1', area: 'grasp', q: 'メンバーごとの担当業務を把握していますか', act: 'メンバー情報整理シートに、分かる範囲で全員分を書く(空欄はそのまま残す)', tpl: 'member-info-sheet' },
    { id: 'q2', area: 'grasp', q: '前任者が管理していた項目(会議・数字・行事など)を把握していますか', act: '前任者か上司に「引き継がれていない管理項目はないか」を聞く', tpl: 'first-7days' },
    { id: 'q3', area: 'grasp', q: 'チームの実績や残業などの数字が、どこを見れば分かるか知っていますか', act: 'チームの実績と残業の数字を、どこで見るか、誰に聞くかだけ書き留める', tpl: 'first-7days' },
    { id: 'q4', area: 'dialogue', q: 'メンバーと1対1で定期的に話す時間がありますか', act: 'まだ1対1で話していない人を1人選び、15分の予定を入れる', tpl: 'first-oneonone-questions' },
    { id: 'q5', area: 'dialogue', q: '面談で話した内容や決めたことを記録に残していますか', act: '面談のあとに「話された事実」「本人の希望」「自分の宿題」を3行で書く', tpl: 'first-oneonone-questions' },
    { id: 'q6', area: 'dialogue', q: 'メンバーの困りごとを、問題が大きくなる前に把握できていますか', act: '次の面談で「前から気になっていること、やりにくいこと」を1つ聞く', tpl: 'first-oneonone-questions' },
    { id: 'q7', area: 'system', q: 'チームの課題を一覧にして管理していますか', act: 'チーム課題整理シートに、いま頭にある課題を10個書き出す', tpl: 'team-issue-sheet' },
    { id: 'q8', area: 'system', q: '会議の決定事項と担当者を記録していますか', act: '次の会議で「決定事項・担当・期限」だけを、その場で書いて残す', tpl: 'meeting-improvement' },
    { id: 'q9', area: 'system', q: '自分以外でも対応できる業務が増えていますか', act: '自分しかできない業務を1つ選び、手順をメモにする', tpl: 'task-writeout' },
    { id: 'q10', area: 'numbers', q: '毎月確認する数字が決まっていますか', act: '毎月見る数字を3つまで決める(稼働・残業・実績など)', tpl: 'boss-report-format' },
    { id: 'q11', area: 'numbers', q: '上司へ報告する項目が決まっていますか', act: '上司報告の基本フォーマットで、今週の報告を1枚にまとめる', tpl: 'boss-report-format' },
    { id: 'q12', area: 'numbers', q: 'チームの改善テーマを決めて取り組んでいますか', act: '課題の一覧から1つだけ選び、取り組むことを上司と決める', tpl: 'team-issue-sheet' },
  ],
  /* 最も点が低い領域(同点は先頭優先)に対応する結果を表示する */
  results: [
    {
      areaId: 'grasp',
      title: 'いまは「現状把握」から整えると進みやすい段階のようです',
      description: 'チームの実態が見えないうちは、どの打ち手も空振りしやすくなります。まず「誰が・何を・どう回しているか」を書き出すところから始めると、次の一手が決めやすくなります。これは新任期には自然な状態で、焦る必要はありません。',
      recommendedArticleIds: ['first-30days-manager'],
    },
    {
      areaId: 'dialogue',
      title: 'いまは「メンバーとの対話」を整えると効きやすい段階のようです',
      description: 'メンバーと定期的に話す場か、その記録に、まだ手を付けていない所があるようです。場と記録がないと、困りごとは問題が大きくなってから届きます。うまく話そうとするより、聞く項目と記録の型を先に用意するのが近道です。',
      recommendedArticleIds: ['first-oneonone'],
    },
    {
      areaId: 'system',
      title: 'いまは「チーム運営の仕組み」を整えると効きやすい段階のようです',
      description: '課題・会議・業務のどこかが、口頭と記憶で回っているようです。仕組みといっても大げさなものではなく、課題の一覧表と会議の決定記録、この2枚から始まります。',
      recommendedArticleIds: ['team-issues-list', 'delegation-escape'],
    },
    {
      areaId: 'numbers',
      title: 'いまは「数字と改善」へ進める段階のようです',
      description: '毎月見る数字と上司への報告の型を決めると、チームの状態を自分の言葉と数字で説明できるようになります。改善テーマは一度に1つで十分です。',
      recommendedArticleIds: ['boss-report-4items'],
    },
  ],
};

/* 12問とも「できている」のとき。整える所が無いのに「現状把握から」と返さない */
export const ALL_DONE = {
  title: '12問とも「できている」という答えでした',
  description: '急いで整える所は、この12問には見当たりません。続けるうちに抱え込みが戻っていないかを、月に1回だけ確かめてください。',
  week: ['管理職業務セルフチェックを印刷し、今月の列に印を付ける', '「最初の90日」の「続ける」の項目から、残っているものを1つ選ぶ'],
  tpl: ['manager-selfcheck'],
};

/* 答え(0・1・2 の並び)から結果を決める。
   「今週やること」は、「まだ」「一部」と答えた問いからだけ選ぶ(できていると答えたことを、やることとして返さない) */
export function resultOf(answers) {
  const scores = DIAG.areas.map((area) => {
    const own = DIAG.questions.map((q, i) => ({ q, v: answers[i] || 0 })).filter((x) => x.q.area === area.id);
    return { area, got: own.reduce((n, x) => n + x.v, 0), max: own.length * 2 };
  });
  const least = Math.min(...scores.map((s) => s.got));
  const lowest = scores.find((s) => s.got === least);
  if (scores.every((s) => s.got === s.max)) return { scores, lowest: null, ...ALL_DONE, articles: [] };
  const order = (q) => (q.area === lowest.area.id ? 0 : 1);
  const week = DIAG.questions.map((q, i) => ({ q, v: answers[i] || 0, i }))
    .filter((x) => x.v < 2)
    .sort((a, b) => order(a.q) - order(b.q) || a.v - b.v || a.i - b.i)
    .slice(0, 3).map((x) => x.q);
  const text = DIAG.results.find((r) => r.areaId === lowest.area.id);
  return {
    scores, lowest: lowest.area.id, title: text.title, description: text.description,
    week: week.map((q) => q.act), tpl: [...new Set(week.map((q) => q.tpl))], articles: text.recommendedArticleIds || [],
  };
}
