/* ============================================================
 * CxO Roadmap Log — 保存層 (localStorage)
 *
 * UI から見える API は collection(all/get/upsert/remove) に統一。
 * 将来 Supabase に差し替えるときは、この collection() の中身だけを
 * 非同期実装に置き換えれば UI 側の呼び出しは概ねそのまま使える。
 *
 * シードに入れる実績は「ユーザーが実際に行った リハ単位数改善」のみ。
 * 架空の成果は入れない。金額換算は未済なので空欄(=未計算)で保存する。
 * ============================================================ */
window.CXO = window.CXO || {};
CXO.store = (function () {
  'use strict';
  const NS = 'cxolog:v1:';
  const now = () => new Date().toISOString();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function read(key) {
    try { return JSON.parse(localStorage.getItem(NS + key)) || []; }
    catch (e) { return []; }
  }
  function write(key, arr) { localStorage.setItem(NS + key, JSON.stringify(arr)); }

  function collection(key) {
    return {
      all() { return read(key); },
      get(id) { return read(key).find(x => x.id === id) || null; },
      upsert(obj) {
        const arr = read(key);
        if (!obj.id) { obj.id = uid(); obj.createdAt = now(); }
        obj.updatedAt = now();
        const i = arr.findIndex(x => x.id === obj.id);
        if (i >= 0) arr[i] = obj; else arr.unshift(obj);
        write(key, arr);
        return obj;
      },
      remove(id) { write(key, read(key).filter(x => x.id !== id)); },
    };
  }

  const dailyLogs = collection('dailyLogs');
  const cases = collection('cases');
  const numbers = collection('numbers');
  const weekly = collection('weekly');
  const monthly = collection('monthly');
  const skills = collection('skills');
  // 「今日の3つ」— 型の「設計→実践」の入口。朝に自ら選んだ3件が、夜には日次ログ(再評価)の材料になる。
  // {id, date:'YYYY-MM-DD', text, done}。日付が変われば表示は空に戻る(過去分は保持・繰り越さない)。
  const focus3 = collection('focus3');

  // ---- バックアップ用: 全データ書き出し / 取り込み ----
  function exportAll() {
    return {
      _app: 'cxo-roadmap-log', _version: 1, exportedAt: now(),
      dailyLogs: dailyLogs.all(), cases: cases.all(), numbers: numbers.all(),
      weekly: weekly.all(), monthly: monthly.all(), skills: skills.all(),
      focus3: focus3.all(),
    };
  }
  function importAll(data) {
    ['dailyLogs', 'cases', 'numbers', 'weekly', 'monthly', 'skills', 'focus3'].forEach(k => {
      if (Array.isArray(data[k])) write(k, data[k]);
    });
  }
  function resetAll() {
    ['dailyLogs', 'cases', 'numbers', 'weekly', 'monthly', 'skills', 'focus3', 'seeded']
      .forEach(k => localStorage.removeItem(NS + k));
  }

  // ============================================================
  // 初回シード(架空のサンプル。数値・施策とも実在の組織に由来しない)
  // 2026-12-05 に差し替えた。構造(案件1件+数字1件・同じキー)は変えていない。
  // 既に seeded 済みの端末の中身は書き換わらない(設定の「初期化」で入れ替わる)。
  // ============================================================
  function seedCase() {
    return {
      title: '【サンプル】会議資料の作成時間の短縮(架空の例)',
      date: '2026-01-01',
      category: '業務フロー改善',
      state: '完了',
      importance: '中',
      stakeholders: ['サンプル部門のスタッフ', 'サンプル管理者'],
      rawMemo: '',
      aiCorrected: '',
      confirmed: '【サンプル】資料の作成時間を100分→50分へ短縮。ひな形の統一と作業手順の見直しに関与。',
      background: '【サンプル】毎月の会議資料を、担当者ごとに違う形式で一から作っていた。',
      current: '【サンプル】同じ数字を複数の資料へ手で転記しており、作成に時間がかかっていた。',
      issue: '【サンプル】担当者の頑張りに頼らず、誰が作っても同じ時間で終わる仕組みが必要だった。',
      bottleneck: '【サンプル】形式がそろっていないことと、転記の手作業。',
      fieldReaction: '【サンプル】ひな形ができてから、確認の差し戻しが減った。',
      targetMetrics: '資料の作成時間, 差し戻しの回数, 転記の箇所数',
      before: '100分(架空の値)',
      after: '50分(架空の値)',
      improvement: '-50分(架空の値)',
      monetary: '', // 未計算
      uncalculated: '人件費への換算(今後、金額換算する場合の例)',
      futureMetrics: '作成時間, 差し戻しの回数, 人件費換算',
      involvement: '【サンプル】ひな形の作成と作業手順の見直しに関与。',
      measures: '【サンプル】資料の形式を1つにそろえ、転記をやめて元の表を参照する形に変えた。',
      stakeholderEngagement: '【サンプル】担当者と一緒に、残す項目と削る項目を決めた。',
      opsChange: '【サンプル】資料の作成手順を、ひな形に数字を入れるだけの形に変更。',
      systematized: '【サンプル】現状の把握 → 詰まりの特定 → 手順の変更 → ひな形化 → 変化の確認、という改善の流れを型にした。',
      achieved: '【サンプル】作成時間を100分から50分へ短縮した(架空の値)。',
      validating: '【サンプル】人件費への寄与は、金額換算が未済のため検証中。',
      qualitative: '【サンプル】差し戻しが減り、担当者の負担感が下がった。',
      quantitative: '作成時間 -50分(100→50。架空の値)。',
      bizRevenue: '',
      bizProfit: '【サンプル】短縮した時間の利益への寄与は、今後の金額換算で検証する。',
      bizProductivity: '【サンプル】資料作成の生産性が上がった。',
      bizHiring: '',
      bizOrg: '【サンプル】ひな形と手順の組み合わせで、担当者が替わっても同じ品質で作れるようになった。',
      bizRisk: '',
      learning: '【サンプル】形式をそろえると、個人の工夫に頼らずに時間を減らせる。',
      horizontal: '【サンプル】ほかの定例資料にも、同じ流れで広げられそう。',
      template: '現状把握→詰まりの特定→手順の変更→ひな形化→効果確認、のテンプレート。',
      standardFlow: '【サンプル】定例資料の作成の標準手順として整備できる。',
      resume: '【サンプル】定例の会議資料について、ひな形の統一と作業手順の見直しに関与。作成時間を100分から50分へ短縮した(架空の値)。',
      linkedin: '【サンプル】定例資料の作成手順を見直し、ひな形の統一によって作成時間を100分から50分へ短縮しました(架空の値)。',
      promotion: '【サンプル】会議資料の作成について、課題の整理、手順の変更、ひな形の作成に関与しました。結果として作成時間が100分から50分に短縮しました(架空の値)。',
      oneLiner: '【サンプル】会議資料の作成時間を100→50分に短縮(架空の例)',
    };
  }

  function seedNumber(caseId) {
    return {
      name: '【サンプル】会議資料の作成時間の短縮',
      date: '2026-01-01',
      area: '業務フロー改善',
      relatedCaseId: caseId,
      before: '100',
      after: '50',
      improvement: '-50',
      unit: '分(架空の値)',
      monetary: '', // 未計算 → UI で「未計算」表示
      monetaryBasis: '',
      futureMetric: '人件費換算',
      involvement: '【サンプル】ひな形の作成と作業手順の見直しに関与。',
      measures: '形式の統一 → 転記の廃止 → ひな形化。',
      businessMeaning: '【サンプル】資料作成の生産性の向上(金額は未計算)。',
      reproducibility: '【サンプル】高(改善の流れを型にした)',
      horizontal: '【サンプル】ほかの定例資料へ展開できる',
      resume: '【サンプル】定例資料のひな形の統一と手順の見直しに関与し、作成時間を100→50分へ短縮(架空の値)。',
    };
  }

  function seed() {
    if (localStorage.getItem(NS + 'seeded')) return;
    const c = cases.upsert(seedCase());
    numbers.upsert(seedNumber(c.id));
    // スキルは名称だけ用意(レベルは空=ユーザーが埋める。架空の達成度は入れない)。
    // upsert は新しいものを先頭に積むため、定義順に並ぶよう逆順で投入する。
    CXO.schema.SKILL_CATEGORIES.slice().reverse().forEach(name => {
      skills.upsert({
        name, currentLevel: '', targetLevel: '', progress: '',
        missingExperience: '', thisYearExperience: '', provingAchievement: '',
        relatedCases: '', memo: '',
      });
    });
    localStorage.setItem(NS + 'seeded', '1');
  }

  return {
    dailyLogs, cases, numbers, weekly, monthly, skills, focus3,
    exportAll, importAll, resetAll, seed,
  };
})();
