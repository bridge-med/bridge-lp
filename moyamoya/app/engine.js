/* 職場モヤモヤ診断 — 集計と途中保存の読み取り(純関数。DOMに触れない) */
'use strict';
(function (root) {
  // 各回答で該当タイプに1点加算し、最高点タイプを返す。
  // 同点時は「最後に選んだタイプ」を優先。
  // 3タイプ以上が同点の場合は複合モヤモヤ型(上位2タイプの組み合わせ)と判定する。
  function computeResult(answers, order) {
    const scores = {};
    order.forEach((id) => { scores[id] = 0; });
    answers.forEach((t) => { scores[t] += 1; });

    const max = Math.max(...Object.values(scores));
    const tied = order.filter((id) => scores[id] === max);
    // 最後に選んだものほど優先(最高点タイプは必ず1回以上選ばれている)
    tied.sort((a, b) => answers.lastIndexOf(b) - answers.lastIndexOf(a));

    return {
      primaryId: tied[0],
      secondaryId: tied.length >= 3 ? tied[1] : null,
      isComposite: tied.length >= 3,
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

  const api = { computeResult, parseAnswers };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MOYA_ENGINE = api;
})(typeof window !== 'undefined' ? window : this);
