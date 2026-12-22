/* 経験の棚卸し — 答えを文章の型に流し込む部分(純関数。DOMに触れない) */
'use strict';
(function (root) {
  // 語尾の重複を避けるため、末尾の句読点だけ落とす(中身の言葉は触らない)
  function clean(s) {
    return String(s || '').trim().replace(/[。、\s]+$/, '');
  }

  // 実文がある回答を、カテゴリ順・質問順に束ねる(下書き印だけのものは含めない)
  function grouped(answers, questions, categories) {
    const entries = [];
    questions.forEach((q, i) => {
      const a = answers[i];
      if (a && (a.scene || a.action || a.change)) entries.push({ q, a });
    });
    return categories
      .map((c) => ({ c, items: entries.filter((e) => e.q.cat === c.id) }))
      .filter((g) => g.items.length);
  }

  // {場面}、{やったこと}。{変化}。 空欄は飛ばし、「・。」のような形を作らない
  function sentence(a, lead) {
    const head = [clean(a.scene), clean(a.action)].filter(Boolean).join('、');
    const tail = clean(a.change);
    if (!head) return tail ? tail + '。' : '';
    return head + '。' + (tail ? (lead || '') + tail + '。' : '');
  }

  /* A. 職務経歴書のたね */
  function formatResume(answers, questions, categories) {
    const parts = [];
    grouped(answers, questions, categories).forEach(({ c, items }) => {
      parts.push('【' + c.name + '】');
      items.forEach((e) => parts.push('・' + sentence(e.a)));
      parts.push('');
    });
    return parts.join('\n').trim();
  }

  /* B. 面接の想定問答:カテゴリの固定質問+同じ組み立て+話し方のヒント */
  function formatInterview(answers, questions, categories, interview) {
    const parts = [];
    grouped(answers, questions, categories).forEach(({ c, items }) => {
      const iv = interview[c.id];
      parts.push('■ 想定質問(' + c.name + ')', iv.q, '');
      items.forEach((e, k) => {
        parts.push((items.length > 1 ? '回答例' + (k + 1) : '回答例') + ':');
        parts.push(sentence(e.a, 'その結果、'), '');
      });
      parts.push('話し方のヒント:');
      parts.push('最初に「' + iv.opener + '」と置き、最後は「この経験を次の職場でも活かしたいです」のように自分の言葉で結ぶと締まります。');
      parts.push('', '');
    });
    return parts.join('\n').trim();
  }

  const api = { clean, formatResume, formatInterview };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TANAOROSHI_FORMAT = api;
})(typeof window !== 'undefined' ? window : this);
