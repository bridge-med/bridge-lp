/* 職場モヤモヤ診断 — 集計と途中保存の読み取り(純関数。DOMに触れない) */
'use strict';
(function (root) {
  // 選択肢に出てくる回数は、タイプによって違う(10問のうち4回〜10回)。選んだ数だけで比べると、
  // 出てくる回数の少ないタイプはほとんど結果にならないため、選べた回数に対する割合で比べる。
  // 分子に1、分母に4(1問の選択肢の数)を足し、出てくる回数の少ないタイプが1回の差で動きすぎないようにする。
  const NEAR = 0.04; // これより小さい差は、並んでいるとみなす

  // 設問ごとの選択肢から、タイプごとの「選べた回数」を数える
  function countOffers(questions, order) {
    const offers = {};
    order.forEach((id) => { offers[id] = questions.filter((q) => q.choices.some((c) => c.type === id)).length; });
    return offers;
  }

  // 割合がいちばん高いタイプを返す。同じときは「最後に選んだタイプ」を優先。
  // 3タイプ以上が並んだときは複合モヤモヤ型、2タイプが並んだときは alsoId に もう1つを入れる。
  function computeResult(answers, order, offers) {
    const scores = {};
    order.forEach((id) => { scores[id] = 0; });
    answers.forEach((t) => { scores[t] += 1; });

    const rate = (id) => (offers ? (scores[id] + 1) / (offers[id] + 4) : scores[id]);
    const chosen = order.filter((id) => scores[id] > 0);
    const max = Math.max(...chosen.map(rate));
    const near = chosen.filter((id) => rate(id) >= max - (offers ? NEAR : 0));
    near.sort((a, b) => rate(b) - rate(a) || answers.lastIndexOf(b) - answers.lastIndexOf(a));

    return {
      primaryId: near[0],
      secondaryId: near.length >= 3 ? near[1] : null,
      alsoId: near.length === 2 ? near[1] : null,
      isComposite: near.length >= 3,
      scores
    };
  }

  // 保存文字列 {answers:[タイプID]} を読む。min〜max 問ぶんで、知っているIDだけのとき返す
  function parseAnswers(raw, types, min, max) {
    try {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.answers)) return null;
      const a = data.answers;
      if (a.length < min || a.length > max) return null;
      return a.every((t) => Object.prototype.hasOwnProperty.call(types, t)) ? a : null;
    } catch (e) {
      return null;
    }
  }

  const api = { computeResult, countOffers, parseAnswers };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MOYA_ENGINE = api;
})(typeof window !== 'undefined' ? window : this);
