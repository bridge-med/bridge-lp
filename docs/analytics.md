# 訪問者計測の有効化手順

> 状態: **計測中**(訪問者数は 2026-08-09 から GoatCounter で。操作の計測は 2026-11-03 の便で4イベント、2026-11-23 に `rehaboard-purchase` を足して5。2026-12-10 に `manager-starter/`・`medops/` の訪問者数と `pack-inquiry` を足した)。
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
| `services-consult` | (2026-12-09 に廃止。仕事の依頼の受付を止め、ボタンを外した)仕事のご依頼の「相談メールを書く」(上下2か所)を押した | `services/index.html` の `data-goatcounter-click` 属性 | 同上(2か所は同じ名前で1つに数える) |
| `pack-inquiry` | 医療管理職スターターパックの「購入を問い合わせる」「購入方法を問い合わせる」を押した(開くのは「決済は準備中」の案内。問い合わせた数ではない) | `manager-starter/assets/ms.js` の `track()` が、`SEND` に挙げた操作だけを `goatcounter.count` で送る(2026-12-10。社長の承認 N5)。販売を始めて購入ボタンに替えるときは `pack-purchase` に改める | 防がない(2 か所は同じ名前で1つに数える) |

- 仕組み: `shared/bridge.js` の `BRIDGE.countEvent(path, title)`。count.js は非同期に読むので、まだ無いときは 250ms おきに最大 10 秒待ってから送り、読めなければ捨てる。GoatCounter が止まっていても、ボタンや画面の動きは変わらない
- 増やすときの規則: 名前は `面-操作` の形(面は道具かページ。先頭に `/` を付けない=イベントと見分ける)で、この表と `legal/site-privacy.html`・`legal/privacy.html` の計測の説明を同じコミットで直す(第32条)。数えるのは「次の行動」に当たる操作だけで、画面の中の細かな操作(選択肢を選んだ・テーマを替えた)は数えない。2026-11-03 の初回は社長の依頼の4つに限った。次の候補は `starter-consult`(Starter Kit の「先に相談する」。購入意思だけでは相談意思を取り落とす)と services の X DM。足すのは30日の読みで必要になったとき
- 管理画面(https://wataru.goatcounter.com/)での見方: ページの一覧に、イベントは `compass-start` のような先頭に `/` の無い名前で並ぶ。期間を選び、`compass` で絞ると開始と結果到達が並ぶ。割り算はすべて「訪問者」(unique)の数でそろえる(閲覧数は再読み込みや押し直しで増える)。読み方は5つ
  1. **Compass の到達率** = `compass-result` ÷ `compass-start`。開始が少なければ入口(トップ・町・FOOTER)の問題、到達が少なければ質問の途中で離れている
  2. **Compass の入口の広さ** = `compass-start` ÷ `/compass/` の訪問者。開いただけで始めない人の割合。町のパネルから来た人は導入を飛ばすので開始=訪問になり、2つの入口が混ざった値。入口を分けたくなったら参照元で切る(今は増やさない)
  3. (2026-12-08 廃止。`starter-purchase` を外したため。それ以前の値は、問い合わせページへ向かう「購入を申し込む」を押した数として残る)
  4. **相談の意思** = `services-consult` ÷ `/services/` の訪問者。参照元(note.com)と並べると、発信から相談への線が見える
  5. **RehaBoard の購入意思** = `rehaboard-purchase` ÷ (`/rehaboard/` と `/starter-kits/` の訪問者)。実際の購入数は note の管理画面にしか無い(読むのは社長)。押した数と買われた数の差が、note の販売記事の側で離れた人
- 決め方(第15条): 数字は最低 30 日分を溜めてから読む。1件の増減で判断しない。ゼロは「使われていない」の最初の事実として台帳(ledger.json)の note に日付つきで書く

## 計測が入っていない面(2026-12-10 に実物で確認)

ローカル配信と Playwright で、紹介ページ 20 枚の GoatCounter への送信を確かめた(記録は `bridge-hq` の `ops/phase9/monetization/`)。

- `manager-starter/` と `medops/` は、2026-12-10 から `shared/usage.js` を読み、訪問者数を数える(それまでは数えていなかった)。それぞれの `legal/privacy.html`(生成元は `scripts/manager-starter/build.mjs`・`scripts/medops/build.mjs`)に計測の説明がある。計測を変えるときは、この 2 つも同じコミットで直す(第32条)
- `keiji/`(掲示じたく)は、2026-12-12 から `shared/usage.js` を読み、訪問者数を数える(それまでは読んでいなかった)
- `ms.js`・`medops.js` の `track()` は `window._msEvents`・`window._moEvents` に積むだけで、外へ送らない(検索語・絞り込み・セルフチェックの回答を含むため)。例外は `ms.js` の `SEND` に挙げた `pack-inquiry` だけ。medops には、外へ送る操作がない
- デモ・アプリを開くリンク(`bridge-med.github.io/rehaboard-demo/`・`him-quiz/` など)と、問い合わせの `mailto:` は、押した数を数えていない。足すときは上の「増やすときの規則」による
- utm つきの URL で開くと、GoatCounter への送信の `q` に `utm_source`・`utm_medium`・`utm_campaign` がそのまま入る(4 ページで確認)。canonical のないページでは、送信の path にも問い合わせ文字列が付く。GoatCounter の側で path から utm を外して数えているかは未確認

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
