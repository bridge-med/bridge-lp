# 訪問者計測の有効化手順

> 状態: **計測中**(訪問者数は 2026-08-09 から GoatCounter で。操作の計測は 2026-11-03 の便で4イベント、2026-11-23 に `rehaboard-purchase` を足して5。2026-12-10 に `manager-starter/`・`medops/` の訪問者数と `pack-inquiry` を足した。2026-12-15 に `rehaboard-demo-open`・`him-quiz-open` と、名前と utm の規約・機械検査を足した)。
> 端末内の利用ログ(`bridge-usage`)も稼働中。数字は管理画面にあり、読むのは社長(ログインが要る)。
> この文書は、計測の仕組みと読み方の唯一の記録である(憲法第15条「測ってから語る」の前段)。

## いま入っている仕組み

- `shared/bridge.js` — 端末内利用ログ(localStorage、外部送信なし)と、訪問者計測フック `ANALYTICS_ENDPOINT`(既定は空文字=無効)
- `shared/usage.js` — bridge.jsを読まないプロダクトページ用の利用ログ単機能版

## 手順A(推奨・約2分): GoatCounter

無料・クッキーなし・個人情報を集めない計測サービス。プライバシーポリシーの改定が
ほぼ不要で、BRIDGEの性格に合う。

**2026-08-09に有効化済み。** サイトコード `wataru`(社長開設)。`shared/bridge.js` と
`shared/usage.js` の `GOATCOUNTER_CODE` に設定済みで、`legal/privacy.html` には
「本サイト(BRIDGE)のアクセス解析」の節(日英)を追記済み(第32条)。2026-10-30 から、公式サイトのポリシー
`legal/site-privacy.html`(フッターの Privacy)にも計測の説明がある。計測を変えるときは両方を直す。
ダッシュボード: https://wataru.goatcounter.com/

サイトコードを変える日が来たら、上記2ファイルの `GOATCOUNTER_CODE` を同じ値で書き換える。
空文字に戻せば計測は止まる(何も読み込まれない)。

補足:
- cockpitはnoindexだが計測には載る。運営者の自分のアクセスは GoatCounter の設定で除外できる

## 操作の計測(イベント。2026-11-03 の計測の便)

ページを読まれた回数だけでは「どこまで体験し、次の行動に進んだか」が分からない。そこで、決まった操作だけを GoatCounter の**イベント**として名前で数える。新しいサービス・DB は増やさない。イベントで新たに加わるのは名前(path)と題(title)だけ。ブラウザの種類・画面の幅・参照元・IP アドレスなど、ページの計測と同じ情報は同じように届く(count.js の仕組み)。回答・職種・入力した文章・個人情報・リンク先のアドレスは送らない(data-goatcounter-click の参照元は空で送り、mailto のアドレスは path にも title にも入らない)。

| 名前(path) | 何を数えるか | どこで・どう送るか | 二重送信の防ぎ方 |
|---|---|---|---|
| `compass-start` | Compass で質問を始めた(職種の画面に初めて着いた。導入から押した人も、町のパネルから直接来た人も同じ) | `compass/app/app.js` の `show()` → `BRIDGE.countEvent` | sessionStorage `bridge-compass-ev` に印。戻る・進む・再読み込みでは送らない |
| `compass-result` | Compass の結果に着いた | 同上 | 同上 |
| `starter-purchase` | (2026-12-08 廃止。Starter Kit は販売していないため、ボタンを外した)RehaBoard Starter Kit の「購入を申し込む」を押した | ― | ― |
| `rehaboard-purchase` | RehaBoard(Web版・¥1,980)の購入ボタンを押した(行き先は note の販売記事。押した数であって、買われた数ではない) | `rehaboard/index.html` の2か所と `starter-kits/index.html` の1か所の `data-goatcounter-click` 属性(2026-11-23 の便) | 防がない(3か所は同じ名前で1つに数える) |
| `rehaboard-demo-open` | RehaBoard の「デモを触る」「先にデモを触る」を押した(行き先は別リポジトリの `bridge-med.github.io/rehaboard-demo/`。押した数であって、デモを使った数ではない) | `rehaboard/index.html` の3か所と `starter-kits/index.html` の1か所の `data-goatcounter-click` 属性(2026-12-15) | 防がない(4か所は同じ名前で1つに数える) |
| `him-quiz-open` | HIM Quiz の「問題を解く」を押した(行き先は別リポジトリの `bridge-med.github.io/him-quiz/`。押した数であって、解いた数ではない) | `him-quiz/index.html` の3か所の `data-goatcounter-click` 属性(2026-12-15) | 防がない(3か所は同じ名前で1つに数える) |
| `services-consult` | (2026-12-09 に廃止。仕事の依頼の受付を止め、ボタンを外した)仕事のご依頼の「相談メールを書く」(上下2か所)を押した | `services/index.html` の `data-goatcounter-click` 属性 | 同上(2か所は同じ名前で1つに数える) |
| `pack-inquiry` | 医療管理職スターターパックの「購入を問い合わせる」「購入方法を問い合わせる」を押した(開くのは「決済は準備中」の案内。問い合わせた数ではない) | `manager-starter/assets/ms.js` の `track()` が、`SEND` に挙げた操作だけを `goatcounter.count` で送る(2026-12-10。社長の承認 N5)。販売を始めると購入ボタンに替わり、名前は `manager-pack-purchase` になる(切り替えは `manager-starter/data/product.mjs` の `purchaseUrl`。`pack-inquiry` は、押されなくなった月を記録してから外す) | 防がない(2 か所は同じ名前で1つに数える) |
| `manager-pack-purchase` | (販売に切り替えた後だけ)医療管理職スターターパックの購入ボタンを押した。行き先は note の販売記事。押した数であって、買われた数ではない | パックの紹介・料金などの購入ボタンの `data-goatcounter-click`(`scripts/manager-starter/build.mjs`)。2026-12-15 の時点では未切替で、送っていない | 防がない |
| `manager-template-<id>`(10 種) | 医療管理職スターターの無料テンプレートの「この内容をテキストでコピー」を押し、コピーできた。`<id>` はテンプレートの id(固定の一覧) | `manager-starter/assets/ms.js` の `SEND_TEMPLATE` → `track()` → `goatcounter.count`(2026-12-15)。一覧に無い公開テンプレートがあると build が止まる | sessionStorage `ms-ev` の印で、1 回の訪問で 1 テンプレート 1 回 |
| `manager-check-start` / `manager-check-complete` | 現在地チェックを始めた/結果に着いた。回答・点数・結果の種類は送らない | `manager-starter/assets/ms.js` の `SEND`(`/manager-starter/check/`。2026-12-15) | 同上(やり直し・再読み込みでは送らない) |
| `manager-to-pack` | 無料の面(テンプレートの詳細・一覧、現在地チェックの結果)から、パックの紹介ページへのリンクを押した | `data-track="to_pack_click"` を付けたリンク → `ms.js` の `SEND`(2026-12-15) | 防がない |
| `medops-template-<名前>`(9 種) | 医療管理実務ライブラリの無料テンプレートの、コピーのボタンを押した(押した数。コピーの成否は分からない)。名前はテンプレートの id、40 字を超えるものは `eventKey` の短い名 | 生成した HTML の `data-goatcounter-click`(`scripts/medops/build.mjs`・`html.mjs` の `gcClick`。2026-12-15) | 防がない |
| `medops-to-rehaboard` / `medops-to-manager-starter` | medops の「関連する道具」から、RehaBoard の紹介ページ/医療管理職スターターの無料テンプレート一覧へ進むリンクを押した | 記事 `backoffice-for-clinicians` とカテゴリー `management` の末尾の `data-goatcounter-click`(2026-12-15) | 防がない |
| `rehab-kit-purchase` | 新任リハビリ管理職「最初の90日」キット(¥3,980)の BOOTH の販売ページを開くリンクを押した(押した数であって、買われた数ではない。販売件数は BOOTH の管理画面) | `rehaboard/index.html` の「ほかのページ」と `manager-starter/90days/index.html` の末尾の `data-goatcounter-click`(2027-01-01) | 防がない(2か所は同じ名前で1つに数える) |
| `kpi-pack-purchase` / `medops-to-kpi-pack` | クリニック経営KPI＋施設基準管理パック(¥4,980)の BOOTH の販売ページを開くリンクを押した。前者は MedBoard、後者は medops から | `medboard/index.html` の「ほかのページ」/medops のカテゴリー `management`・`admin` の「関連する道具」(2027-01-01) | 防がない |
| `<記事ID>-to-<行き先>`(例 `a001-to-rehaboard`) | 管理番号のある専門記事の「関連する道具」から、行き先へ進むリンクを押した。**2026-12-15 の時点では 0 件**(管理番号のある記事が未公開) | 記事の末尾の `data-goatcounter-click`。名前の形は `scripts/articles/validate.mjs` が検査(手順は `docs/articles.md`) | 防がない |

- 仕組み: `shared/bridge.js` の `BRIDGE.countEvent(path, title)`。count.js は非同期に読むので、まだ無いときは 250ms おきに最大 10 秒待ってから送り、読めなければ捨てる。GoatCounter が止まっていても、ボタンや画面の動きは変わらない
- 増やすときの規則: 名前は `面-操作` の形(面は道具かページ。先頭に `/` を付けない=イベントと見分ける)で、この表と `legal/site-privacy.html`・`legal/privacy.html` の計測の説明を同じコミットで直す(第32条)。数えるのは「次の行動」に当たる操作だけで、画面の中の細かな操作(選択肢を選んだ・テーマを替えた)は数えない。2026-11-03 の初回は社長の依頼の4つに限った。次の候補は `starter-consult`(Starter Kit の「先に相談する」。購入意思だけでは相談意思を取り落とす)と services の X DM。足すのは30日の読みで必要になったとき
- 管理画面(https://wataru.goatcounter.com/)での見方: ページの一覧に、イベントは `compass-start` のような先頭に `/` の無い名前で並ぶ。期間を選び、`compass` で絞ると開始と結果到達が並ぶ。割り算はすべて「訪問者」(unique)の数でそろえる(閲覧数は再読み込みや押し直しで増える)。読み方は5つ
  1. **Compass の到達率** = `compass-result` ÷ `compass-start`。開始が少なければ入口(トップ・町・FOOTER)の問題、到達が少なければ質問の途中で離れている
  2. **Compass の入口の広さ** = `compass-start` ÷ `/compass/` の訪問者。開いただけで始めない人の割合。町のパネルから来た人は導入を飛ばすので開始=訪問になり、2つの入口が混ざった値。入口を分けたくなったら参照元で切る(今は増やさない)
  3. (2026-12-08 廃止。`starter-purchase` を外したため。それ以前の値は、問い合わせページへ向かう「購入を申し込む」を押した数として残る)
  4. **相談の意思** = `services-consult` ÷ `/services/` の訪問者。参照元(note.com)と並べると、発信から相談への線が見える
  5. **RehaBoard の購入意思** = `rehaboard-purchase` ÷ (`/rehaboard/` と `/starter-kits/` の訪問者)。実際の購入数は note の管理画面にしか無い(読むのは社長)。押した数と買われた数の差が、note の販売記事の側で離れた人
  6. **紹介ページから道具へ**(2026-12-15) = `rehaboard-demo-open` ÷ `/rehaboard/` の訪問者、`him-quiz-open` ÷ `/him-quiz/` の訪問者。別リポジトリのアプリの側の訪問者数は、アプリが GoatCounter を読むかどうかをこのリポジトリからは確かめられない(未取得)
- 決め方(第15条): 数字は最低 30 日分を溜めてから読む。1件の増減で判断しない。ゼロは「使われていない」の最初の事実として台帳(ledger.json)の note に日付つきで書く

## イベント名と utm の規約(2026-12-15)

機械検査は `scripts/check-measurement.mjs`(`node scripts/check-site.mjs` の 13)。棚卸しは `node scripts/audit-measurement.mjs`(配信対象の全 HTML の、計測の読み込み・操作の名前・canonical・noindex・題と説明・JSON-LD・sitemap の表。読むだけ)。

- **名前の形**: `<面>-<操作>`、または `<出どころ>-to-<行き先>`。英小文字・数字・ハイフンだけ、2 語以上、40 字以内(`^[a-z0-9]+(-[a-z0-9]+)+$`)。先頭に `/` を付けない
- **値**: HTML に書いた固定の文字列だけ(`data-goatcounter-click="…"`)。入力・回答・点数・検索語・メール・施設名・職種・日時を名前に入れない。入れてよい番号は、サイトが決めた記事の ID とテンプレートの番号だけ
- **既存の名前は変えない**(過去の月と比べられなくなる)。使わなくなった名前は、上の表に廃止の日付つきで残す
- **数えるのは「次の行動」だけ**。ページを開いたことは訪問者数で分かるので、サイト内のページへ送るだけのリンク(Products の一覧から紹介ページへ、など)には足さない。足すのは、行き先が計測の外(別リポジトリのアプリ・note・mailto)か、同じページに複数の行き先があって訪問者数では分けられないとき
- **足すときは同じ変更で**、上の表・`legal/site-privacy.html`・`legal/privacy.html`(日英)と、その面に自前のポリシーがあればそれ(`manager-starter/legal/privacy.html`・`medops/legal/privacy.html`。生成元は各 `build.mjs`)を直す(第32条)
- **名前の形の一覧**(ここに無い形を足すときは、先にこの一覧へ足す)

| 用途 | 形 | いまある名前・予定の形 |
|---|---|---|
| 購入リンクを押した | `<商品>-purchase` | `rehaboard-purchase` |
| 購入の問い合わせ | `<商品>-inquiry` | `pack-inquiry` |
| 道具・デモを開く | `<道具>-open` | `rehaboard-demo-open`、`him-quiz-open` |
| 無料ツールの開始・完了 | `<道具>-start` / `-result` / `-complete` | `compass-start`、`compass-result`。manager-starter の区画: `manager-check-start`、`manager-check-complete` |
| 無料テンプレートの取得 | `<場所>-template-<番号>` | medops・manager-starter の区画: `medops-template-<id>`、`manager-template-<id>` |
| 記事・帯から紹介ページへ | `<記事ID>-to-<行き先>`、`<場所>-to-<行き先>` | medops・manager-starter の区画: `<記事ID>-to-<行き先>`、`medops-to-rehaboard`、`manager-to-pack` |

「区画」と書いた名前は、2026-12-15 の便で上の表に載せた。記事の名前(`<記事ID>-to-<行き先>`)は、面の位置に記事の管理番号(小文字)を置く。`ms.js` の名前は HTML の属性ではなく `SEND`・`SEND_TEMPLATE` の固定の一覧に在り、check-site の 13 は HTML の属性だけを見る(`ms.js` の一覧は build が検査する)。

utm の扱い: `manager-starter/` と `medops/` は、ページの冒頭のスクリプトが URL の `?` 以降を消してから計測に渡す。2026-12-15 から、`utm_source`・`utm_medium`・`utm_campaign`(英数字と `_ . -`、64 字まで)だけを残す(それまでは utm も消えていて、記録されていなかった)。検索語・絞り込みは従来どおり送らない。ブランドの面(`shared/bridge.js` が計測を読むページ)は、画面が URL を読むことがあるので URL は消さず、`shared/bridge.js` が送る間だけ URL を同じ 3 つに絞り、すぐ元に戻す(2026-12-15。自動の送信を止めて、読み込みの後に自分で送る。`data-goatcounter-click` のイベントも同じ絞り込みを通る)。`shared/usage.js`(bridge.js を読まないプロダクトのページ)も同じ。参照元は「?」「#」より前だけを送る(サイト内の前のページの URL に付いていた文字列を送らないため)。URL を絞れなかったときは送らない(区画の冒頭のスクリプトも、消せなかったときは計測を止める)。

- **utm**: 付け方(媒体ごとの `utm_source`・`utm_medium`・`utm_campaign`)の正本は、非公開の `bridge-hq` の `ops/marketing/utm.md`。ここに写さない。このリポジトリで守るのは次の 2 点
  1. **サイト内リンクに utm を付けない**(`bridge-med.jp`・`bridge-med.github.io` へのリンクと相対の道)。付けると、外から来たときの印が上書きされる。機械検査が止める
  2. **新しいページは必ず canonical を持つ**。canonical のあるページでは、送られる path に問い合わせ文字列が付かず、utm は別に記録される。canonical のないページは path に utm が付き、同じページが別の行に割れる
- **区別して読む 4 つの数**: 公式サイト全体の訪問者(GoatCounter の合計)/ 商品紹介ページごとの訪問者(ページ別)/ 購入リンクを押した数(`*-purchase`・`*-inquiry`)/ 販売件数(note の管理画面。GoatCounter には無い)。足したり割り替えたりしない。取れていない数は「未取得」と書き、推測で埋めない

## 計測が入っていない面(2026-12-15 に機械で棚卸し。前回は 2026-12-10)

`node scripts/audit-measurement.mjs` の結果(配信対象の HTML 185 枚。文字列で読んだもので、送信の実物は変更したページだけブラウザで確かめた)。

- GoatCounter を読むのは 115 枚(`bridge.js` 26、`usage.js` 89。`keiji/` を足した後)。読まないのは 70 枚で、うち 66 枚は noindex(`daily-app/` の入口のほかの 29 画面、`proto/` 23、`showreel/` 5、`my-ai-partner/` 2、`worklog/` 2、`clinic-ops-motion/`・`concept/`・`film/`・`life-os/`・`morning/` 各 1)
- **検索に載せているのに計測のなかったページは 2 枚**: `keiji/`(掲示じたく)と `daily-app/`(Expo の書き出し。原稿に手を入れられない)。`keiji/` は 2026-12-15 に `shared/usage.js` を足した(ほかの道具と同じ訪問者数だけ。入力は送らない)。それより前の `keiji/` と、`daily-app/` の訪問者数は未取得
- アプリの文書 3 枚(`legal/privacy.html`・`legal/focus-privacy.html`・`legal/support.html`)は計測なし。アプリのストアから開かれる文書で、数えない
- 別リポジトリのアプリ(`rehaboard-demo/`・`him-quiz/`・`consult-simulator/`・`english-trainer/`・`interview-kit/`・`med-kpi/`・`study-board/`・`reha-checklist-lp/`)が GoatCounter を読むかは、このリポジトリからは分からない(未取得)。開くリンクを数えているのは `rehaboard-demo-open`・`him-quiz-open` の 2 つだけ。ほかの紹介 LP 5 枚(consult-simulator・english-trainer・interview-kit・medboard・study-board)の「開く」リンクと、問い合わせの `mailto:` は数えていない。足すときは上の規約による

以下は 2026-12-10 の確認(ローカル配信と Playwright で、紹介ページ 20 枚の GoatCounter への送信を確かめた。記録は `bridge-hq` の `ops/phase9/monetization/`)。

- `manager-starter/` と `medops/` は、2026-12-10 から `shared/usage.js` を読み、訪問者数を数える(それまでは数えていなかった)。それぞれの `legal/privacy.html`(生成元は `scripts/manager-starter/build.mjs`・`scripts/medops/build.mjs`)に計測の説明がある。計測を変えるときは、この 2 つも同じコミットで直す(第32条)
- `ms.js`・`medops.js` の `track()` は `window._msEvents`・`window._moEvents` に積むだけで、外へ送らない(検索語・絞り込み・セルフチェックの回答を含むため)。例外は `ms.js` の `SEND`・`SEND_TEMPLATE` に挙げた固定の名前だけ(上の表の `pack-inquiry`・`manager-template-<id>`・`manager-check-start`/`-complete`・`manager-to-pack`)。`medops.js` の `track()` から外へ送る操作はなく、medops の操作の計測は HTML の `data-goatcounter-click` だけで行う
- utm つきの URL で開くと、GoatCounter への送信の `q` に `utm_source`・`utm_medium`・`utm_campaign` だけが入る(utm 以外の問い合わせ文字列と、形の合わない utm の値は送らない。2026-12-15 に about・products・rehaboard・compass で送信を傍受して確認)。canonical のないページでは、送信の path にも問い合わせ文字列が付く。GoatCounter の側で path から utm を外して数えているかは未確認

## 手順B: 自前エンドポイント

`shared/bridge.js` の `ANALYTICS_ENDPOINT` にURLを入れると、ページ表示ごとに
`navigator.sendBeacon` で次のJSONがPOSTされる。

```json
{ "p": "/bridge-lp/products/index.html", "r": "https://参照元" }
```

受け口(Cloudflare Workers等)は自作が必要。手順Aより重いので、独自の集計要件が
出てきたときの選択肢として残す。

## タイミングの注意

独自ドメイン移行(憲法・未決事項#5)の**前**に有効化すると、移行前後の比較データが取れる。
移行後に入れると基準値を失う。
