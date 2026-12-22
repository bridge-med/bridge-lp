// 公開している製品の一覧。横断検査(run.mjs)と、手で確かめるときの入口に使う。
// repo: 本体の置き場所 / path: このリポジトリの中の本体 / live: 公開先 / intro: 紹介ページ
// saves: 端末に記録を残すか / backup: 記録を書き出して戻せるか / frozen: 別の担当が統合中(表示の検査だけ)
// known: いま直せない問題と、その理由(結果には必ず出る。直したら消す)
// 紹介と実際の食い違いは claims(紹介に書いてある語 → 本体にもあるはずの語)で見る。
const own = (id, name, o = {}) => ({ id, name, repo: 'bridge-lp', path: `/${o.dir || id}/`, live: `https://bridge-med.jp/${o.dir || id}/`, saves: true, backup: false, ...o });
const ext = (id, name, repo, o = {}) => ({ id, name, repo, path: null, live: `https://bridge-med.github.io/${repo}/`, intro: `/${id}/`, saves: true, backup: false, ...o });

export const PRODUCTS = [
  own('keiji', '掲示じたく'),
  own('nidodema', '二度手間さがし'),
  own('yawagaeshi', 'やわ返'),
  own('round-note', '本部長の巡回手帖', { backup: true }),
  own('manager-starter', '医療管理職スターター', { backup: true }),
  own('medops', '医療管理実務ライブラリ', { backup: true }),
  own('turnaround12', 'ターンアラウンド12'),
  own('pmi-quest', 'クリニックPMIクエスト'),
  own('compass', 'BRIDGE Compass'),
  own('tanaoroshi', '経験の棚卸し'),
  own('iikae', '現場のことば 言いかえ帳'),
  own('moyamoya', '職場モヤモヤ診断'),
  own('karte', '現場のカルテ', { saves: false }),
  own('daily-app', 'キャリアログ', {
    ownTests: 'mobile/',
    known: {
      why: '更新を休止中。公開版はビルド済みで、作り直しの可否は経営者の判断待ち',
      items: [
        { suite: 'weight', has: /./ }, { suite: 'a11y', has: /^color-contrast/ },
        { suite: 'load', has: /React error #418/ }, { suite: 'fault', has: /React error #418|エラー: (QuotaExceededError: )?quota|エラー: (SecurityError: )?denied/ },
      ],
    },
  }),
  own('growth-76a805', 'Growth OS', { backup: true }),
  own('gokigen-gacha', 'ごきげん回復ガチャ'),
  own('ittan-horyu', 'いったん保留'),
  own('madoakari', '窓あかり', { webgl: true }),
  own('futatsume', 'ふたつめの波', { webgl: true }),
  own('clinic-flow-3d', 'クリニックタウン3D', { frozen: true, webgl: true }),
  ext('rehaboard', 'RehaBoard', 'rehaboard-demo', { backup: true, claims: [['¥1,980', '1,980'], ['朝礼', '朝礼'], ['月次レビュー', '月次レビュー'], ['JSON', 'JSON']] }),
  ext('interview-kit', '面接官の手帖', 'interview-kit', { backup: true, claims: [['面接', '面接']] }),
  ext('him-quiz', 'HIM Quiz', 'him-quiz', { backup: true, claims: [['模擬試験', '模擬試験'], ['ブックマーク', 'ブックマーク']] }),
  ext('study-board', 'StudyBoard', 'study-board', { backup: true, claims: [['記録', '記録']] }),
  ext('english-trainer', 'Daily English', 'english-trainer'),
  ext('reha-checklist', 'Reha Checklist', 'reha-checklist-lp', { intro: '/products/guide/reha-checklist/' }),
  ext('consult-simulator', 'ConsultSim', 'consult-simulator', { frozen: true }),
  ext('medboard', 'MedBoard', 'med-kpi', { frozen: true }),
];

// 公式サイトの面(トップと下層、紹介ページ)
export const PAGES = ['/', '/products/', '/philosophy/', '/projects/', '/insights/', '/journal/', '/stories/', '/research/', '/about/', '/community/', '/starter-kits/',
  ...PRODUCTS.filter((p) => p.intro).map((p) => p.intro)];

// 読み込んでよい外部の送り先。増えたら検査が落ちるので、理由を確かめてから足す。
export const HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'gc.zgo.at', 'bridgemed.goatcounter.com', 'bridge-med.github.io', 'bridge-med.jp', 'assets.st-note.com'];   // st-note は Journal の記事の画像
