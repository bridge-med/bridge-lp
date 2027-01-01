// 公開している製品の一覧。横断検査(run.mjs)と、手で確かめるときの入口に使う。
// repo: 本体の置き場所 / path: このリポジトリの中の本体 / live: 公開先 / intro: 紹介ページ
// saves: 端末に記録を残すか / backup: 記録を書き出して戻せるか / frozen: 別の担当が統合中(表示の検査だけ)
// known: いま直せない問題と、その理由(結果には必ず出る。直したら消す)
// egress の検査で使うもの — pages: 目印を入れて回る画面(書かなければ本体の *.html から選ぶ)/ steps: [画面, 押すボタンの文字]。順に押すだけでは届かない操作 / seed: 先に端末へ置く設定 / typed: false は、文や数を書き込む欄がない製品(書いていない製品で欄に届かないと、検査が効いていないとして落ちる)
// 紹介と実際の食い違いは claims(紹介に書いてある語 → 本体にもあるはずの語)で見る。
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const own = (id, name, o = {}) => ({ id, name, repo: 'bridge-lp', path: `/${o.dir || id}/`, live: `https://bridge-med.jp/${o.dir || id}/`, saves: true, backup: false, ...o });
const ext = (id, name, repo, o = {}) => ({ id, name, repo, path: null, live: `https://bridge-med.github.io/${repo}/`, intro: `/${id}/`, saves: true, backup: false, ...o });

export const PRODUCTS = [
  own('keiji', '掲示じたく'),
  own('nidodema', '二度手間さがし'),
  own('yawagaeshi', 'やわ返'),
  own('round-note', '本部長の巡回手帖', { backup: true }),
  own('manager-starter', '医療管理職スターター', { backup: true }),
  own('medops', '医療管理実務ライブラリ', { backup: true }),
  own('turnaround12', 'ターンアラウンド12', { typed: false }),
  own('pmi-quest', 'クリニックPMIクエスト', { typed: false }),
  own('compass', 'BRIDGE Compass'),
  own('tanaoroshi', '経験の棚卸し'),
  own('iikae', '現場のことば 言いかえ帳', { typed: false }),
  own('moyamoya', '職場モヤモヤ診断', { typed: false }),
  own('karte', '現場のカルテ', { saves: false, typed: false }),
  own('daily-app', 'キャリアログ', {
    ownTests: 'mobile/',
    seed: { 'bridge-daily:prefs': '{"onboardingDone":true}' },
    pages: ['', 'log-edit', 'tasks', 'reflection', 'career', 'workstyle', 'lang', 'weekly', 'settings'],
    steps: [['log-edit', '保存する']],
    known: {
      why: '日本語の書体を丸ごと 6 本(圧縮して約 11MB)読み込む。前の版の 10 本から減らした。減らすには、使う字だけの書体に作り直す(mobile/README.md「わかっている限界」)',
      items: [{ suite: 'weight', has: /^最初の読み込みが/ }],
    },
  }),
  own('growth-76a805', 'Growth OS', { backup: true }),
  own('gokigen-gacha', 'ごきげん回復ガチャ', { typed: false }),
  own('ittan-horyu', 'いったん保留'),
  own('madoakari', '窓あかり', { webgl: true, typed: false }),
  own('futatsume', 'ふたつめの波', { webgl: true, typed: false }),
  own('clinic-flow-3d', 'クリニックタウン3D', { frozen: true, webgl: true }),
  ext('rehaboard', 'RehaBoard', 'rehaboard-demo', { backup: true, claims: [['¥1,980', '1,980'], ['朝礼', '朝礼'], ['月次レビュー', '月次レビュー'], ['JSON', 'JSON']] }),
  ext('interview-kit', '面接官の手帖', 'interview-kit', { backup: true, claims: [['面接', '面接']] }),
  ext('him-quiz', 'HIM Quiz', 'him-quiz', { backup: true, typed: false, claims: [['模擬試験', '模擬試験'], ['ブックマーク', 'ブックマーク']] }),
  ext('study-board', 'StudyBoard', 'study-board', { backup: true, claims: [['記録', '記録']] }),
  ext('english-trainer', 'Daily English', 'english-trainer'),
  ext('reha-checklist', 'Reha Checklist', 'reha-checklist-lp', { typed: false, intro: '/products/guide/reha-checklist/' }),
  ext('consult-simulator', 'ConsultSim', 'consult-simulator', { frozen: true }),
  ext('medboard', 'MedBoard', 'med-kpi', { frozen: true }),
];

// ブログ(scripts/blog/build.mjs)は、記事が 1 本もないうちはページが無い。あるときだけ、一覧とすべての記事を開く
const blogDir = fileURLToPath(new URL('../../blog/', import.meta.url));
const BLOG = existsSync(blogDir + 'index.html')
  ? ['/blog/', ...readdirSync(blogDir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(`${blogDir}${d.name}/index.html`)).map((d) => `/blog/${d.name}/`)] : [];

// 公式サイトの面(トップと下層、紹介ページ)
export const PAGES = ['/', '/products/', '/philosophy/', '/projects/', '/insights/', '/journal/', '/stories/', '/research/', '/about/', '/community/', '/starter-kits/',
  ...BLOG,
  ...PRODUCTS.filter((p) => p.intro).map((p) => p.intro)];

// 読み込んでよい外部の送り先。増えたら検査が落ちるので、理由を確かめてから足す。
export const HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'gc.zgo.at', 'bridgemed.goatcounter.com', 'bridge-med.github.io', 'bridge-med.jp', 'assets.st-note.com'];   // st-note は Journal の記事の画像
