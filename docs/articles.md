# 専門記事の管理と公開

専門記事(制度の解説・実務・学習)を、週 2 本程度のペースで続けて出すための手順と、データの欄の定義。2026-12-15 の経営者の指示による。

- **正本の所在**: 管理台帳(記事の一覧・状態・承認の記録・公開の計画)と編集原本(Markdown)は、非公開の `bridge-hq` の `ops/articles/`(原本は `ops/articles/src/`)。この文書とこのリポジトリには、台帳の中身も原本も写さない
- **このリポジトリに置くのは、公開が承認された記事だけ**。未承認の下書き・「要確認」の残る原稿は置かない
- **新しい記事の公開は、経営者の承認が要る**(制度の解説は「医学的判断を伴うコンテンツの公開」に準じて扱う。CLAUDE.md の権限の表)。承認の記録の番号を `approvalRef` に書く。無ければ build が失敗する

## 記事の一生

1. **編集原本を書く**(bridge-hq)。既存の記事と重なるなら、新設せずに既存の記事を改訂する
2. **一次資料の照合**。出典ごとに資料名・発出元・発出日や番号・該当箇所・URL・確認日を台帳に書く。確かめられない箇所は `open_questions` に残す(残っている間は取り込めない)
3. **独立レビュー**。書いた者と別の目で読む。記事に出すのは役割と日付だけ(`reviewedBy`)
4. **経営者の承認**。記録の番号を台帳の `approvalRef` に書く
5. **取り込み**: `node scripts/articles/import.mjs --src <原本.md> --meta <台帳の1件.json> [--section medops]`。出力を `medops/data/articles.mjs` の `ARTICLES` に貼る
6. **生成**: `node scripts/medops/build.mjs`(公開の門を通らなければ、何も書き出さずに失敗する)→ `node scripts/check-site.mjs`
7. **出荷**: `ship` スキル。編集の照合(`editor`)と公開の判断は権限の表のとおり
8. **公開後の訂正・改訂**: 原本と台帳を直し、取り込み直して差し替える。`updatedOn` を上げ、`revisions` に 1 行足す。誤りを直したときは `type: 'correction'`(記事に「訂正」と出る)、制度の改定や書き足しは `'revision'`(「改訂」)。黙って直さない

## 原本の形(import が読める範囲)

- 先頭に front matter(`---` で囲んだ `key: value`)。使う欄は `title`・`meta_description`・`slug`・`readers`(必須)と、作業用の `main_keyword`・`status`・`checked_on`・`visual`・`open_questions`(出力しない)
- 本文は、題(`#` 1 つ)→「この記事で分かること」になる箇条書き → 前置きの段落(任意)→ `##` の節。使える記法は、見出し(`##`・`###`)、段落、箇条書き、番号付き、表、強調、リンク(`https://` だけ)、引用。画像・コード・HTML・入れ子の箇条書きなどはエラーになる
- 「出典」「関連する道具」の節は出力しない。台帳の `sources`・`relatedTools`・`relatedProducts` から描く
- 自分のサイトの URL(`https://bridge-med.jp/<x>/index.html`)は相対リンクに直る。リンク先のファイルが無ければエラー
- 見出しの句点と「!」はエラー(憲法第19条)

## データの欄(記事オブジェクト。どれも任意で、あれば描く)

| 欄 | 中身 | 出る所 |
|---|---|---|
| `articleId` | 管理番号(`A001`)。持つ記事が公開の門の対象 | 計測の名前の頭(`a001-to-…`) |
| `kind` | `seido` 制度の解説 / `jitsumu` 実務 / `gakushu` 学習 | 題の上の札。`seido` は免責事項へのリンクと確認先の一文が付く |
| `tags` | 文字列の配列 | 題の上の札・サイト内検索 |
| `sources` | `[{title, issuer, issued, locator, url, checkedOn}]` | 末尾の「出典」 |
| `system` | `{name, revision, effectiveFrom, asOf}`(例 revision: `令和8年度改定`) | 冒頭の「この記事は◯◯(改定、時点)の内容です」 |
| `author` | 表示名 | 「執筆」と JSON-LD |
| `reviewedBy` | `[{role, on}]`(例 一次資料の照合 / 独立レビュー / 監修) | 役割と日付だけ。AI や製品の名は書けない |
| `publishedOn`・`updatedOn` | `YYYY-MM-DD`。既存記事の `publishedAt`・`updatedAt` と同じ意味で、どちらの名でも読む | 表示・JSON-LD。`updatedOn` は sitemap の lastmod にもなる |
| `revisions` | `[{date, summary, type}]` | 末尾の「更新の記録」 |
| `relatedArticleIds`・`relatedTemplateIds` | 記事・テンプレートの id | 末尾のカード |
| `relatedTools`・`relatedProducts` | `[{label, href, event, note}]`。href はサイトの根からの道 | 本文の後の「関連する道具」(合わせて 2 行まで) |
| `approvalRef` | 経営者の承認の記録の番号 | 出さない(門の検査だけ) |
| `introHtml` | 最初の見出しの前の前置き(import が作る) | 本文の頭 |

## 公開の門(`scripts/articles/validate.mjs`。build と import が同じ検査を通す)

- `articleId` を持つ公開中の記事: `approvalRef`・`publishedOn`・`author`・`kind` が必須
- `kind: 'seido'`: `sources` が 1 件以上、各出典に `checkedOn`、`system` が必須
- 「関連する道具」: 2 行まで。`relatedProducts` に書けるのは `medops/data/site.mjs` の `sellableProducts`(販売中の商品の紹介ページ)だけ。未完成・決済準備中の商品は書けない。売り込みの文にしない
- 計測の名前(`event`): 英小文字・数字をハイフンでつないだ 2 語以上・40 字まで。管理番号のある記事は `<管理番号の小文字>-to-<行き先>`、ない記事とカテゴリーは `medops-to-<行き先>`。足す前に `docs/analytics.md` の規則とプライバシーポリシーを確かめる

## 制度が改定されたとき

1. 対象を洗い出す: `node scripts/articles/list.mjs --revision 令和8年度改定`(制度の解説だけなら `--kind seido`、出典のない記事は `--no-sources`)
2. 記事ごとに、原文で変わった箇所を確かめる。直すなら原本と台帳を直し(`system.revision`・`asOf`、出典の `checkedOn`)、取り込み直す。`revisions` に 1 行、`updatedOn` を上げる
3. 内容が古くなり、直さない記事は、公開をやめる(`status: 'draft'`。旧ページのディレクトリは手で消す)。古いまま置かない

## カテゴリーとタグ

- カテゴリー(`categoryId`)は `medops/data/categories.mjs` の 7 つから 1 つ。足すのは、同じテーマの記事が続けて出ると決まってから(空のカテゴリーのページは作られない)
- 種類(`kind`)は 3 つだけ。制度の条文・通知・点数に触れる記事は `seido`
- タグは 2〜4 個。読者が検索で使う語(制度名・書類名・場面)を、既存のタグの表記に合わせて書く。同じ意味の別表記を増やさない

## ブログ(/blog/)

検索から来る人に向けた実務記事。2026-12-31 の経営者の指示による。上の専門記事とは、原稿の形と生成の道具が違う(原稿は `scripts/blog/posts/<slug>.md` の 1 ファイルで完結する)。「正本と下書きは bridge-hq」「公開は経営者の承認」は同じで、`posts/` に置くのは、公開を承認された版だけ。

### 面の分担

| 面 | 載せるもの |
|---|---|
| `/blog/` | 一つの検索の問いに答える実務記事(医療経営・マネジメント・キャリア・資格) |
| `medops`・`manager-starter` の記事 | 書式とセットの実務。**制度の条文・通知・点数の解説は、出典と時点の検査がある `medops` に置く** |
| note | 読み物と告知 |

一つの問いに、正のページは一つ。既存の記事や note と重なるなら、新設せずに既存を直すか、問いを分けて相互にリンクする。

### 出し方

1. 原稿を受け取る(ごま → bridge-hq)。狙う検索の問い・読者・重なる既存の記事との違い・出典・広告の有無を添えてもらう
2. 読み合わせ。患者の個人情報と、勤務先が特定できる情報がないこと。体験として書いた箇所は経営者の体験であること(憲法第13条)。文章は `editor`
3. 経営者の承認。記録の番号を `approvalRef` に書く
4. `scripts/blog/posts/<slug>.md` に置く。形は `scripts/blog/posts/README.md`
5. `node scripts/blog/build.mjs` → `node scripts/check-site.mjs` → `ship` スキル。記事・一覧・sitemap・Insights の一覧がそろって変わる。push は手元の検査がすべて通ってから 1 回にまとめる

直すときは原稿を直して `updatedOn` を上げ、build し直す。やめるときは原稿を消して build する。原稿が 0 本なら、`/blog/` のページも Insights の行も出ない(憲法第14条)。

### 広告リンク

- **公開の条件**: 広告収入(成果報酬・AdSense)が勤務先の規定の可の範囲に入ると確かめ、`bridge-hq` に記録するまで、広告リンクのある記事も AdSense も公開しない。転職・求人の広告は、利益相反も確かめる。広告のない記事は、この条件の対象外
- `[文字](ad:https://…)` と書くと `rel="sponsored noopener"` が付き、題の下に「【PR】本記事には広告リンクが含まれます。」が出る。Amazon のリンクがあれば、アソシエイトの表示(運営規約 第5条の文言。2027-01-01 に確認)も出る
- A8・Amazon・楽天のホストは、`ad:` を付け忘れると失敗する。**ほかの ASP や広告主への直接のリンクは機械では分からない**ので、`ads` の申告と読み合わせで確かめる
- 「クリックして」「タップ」など、広告リンクを押すよう促す文言は失敗する
- A8 の表示計測の画像(1px)は入らない。プログラムが必須としているときは載せる前に相談する
- 最初の広告リンクより前に、`legal/site-privacy.html` にアフィリエイトの説明を足す(なければ失敗する)

### AdSense

枠は、記事上・記事中(節が 3 つ以上のとき)・記事下の 3 か所。コードは `scripts/blog/ads.mjs` の 1 か所に入れる。空の間は画面に出ず、外への通信もない。入れる便は別の Critical とし、先に次をそろえる。

- `legal/site-privacy.html` の改定(Cookie を使うこと、Google へ届くもの、止め方)。なければ build が失敗する
- 枠の高さを広告の寸法に合わせて `blog/blog.css` で確保し(後から本文が動かないように)、`designer` が実物で見る
- `scripts/quality/products.mjs` の `HOSTS` に広告の配信元を足す
- 医療・健康の効能をうたう広告の分類を、AdSense の管理画面で止める
