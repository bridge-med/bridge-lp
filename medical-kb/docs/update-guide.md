# 更新手順

## 0. 前提

- Node 22+(build_db.mjs は `node:sqlite` を使用。実行時のExperimental警告は無害)
- curl が使えること(ZIP の展開は Node だけで行う。unzip は要らない)
- **このリポジトリの通常の開発環境(リモート実行環境)は外向きHTTPSが制限されており、
  厚労省等へ到達できない場合がある。取得作業はネットワーク許可のある環境で行う**

## 1. 原典の取得

```
node medical-kb/scripts/fetch_sources.mjs --rev r08
```

- 直URLのある文書は取得され、`data/manifest/retrieval-log.json` に sha256 が記録される
- ポータル(fetch: crawl)はHTMLを保存し、`crawl-report.r08.json` にPDF/ZIPリンク候補を列挙する。
  **リンクの採否は人が判断**し、正式URLを `sources.r08.json` の `urls` に追記して再実行する
- 取得後、**各文書の実物を開き、表題・文書番号・日付をマニフェストと照合**して
  `verified: true` に更新する。ここまでやって初めて「一次資料がある」状態になる

## 2. マスター・電子点数表の取込

取込本体は build_db.mjs が行う(ZIPの展開→CSV読込→master_items/edt_*テーブルへ直接投入)。
事前の目視確認と、改定でレイアウトが変わったときの再照合には次を使う。

```
node medical-kb/scripts/parse_masters.mjs --rev r08                 # 件数・サンプルの目視確認
node medical-kb/scripts/parse_masters.mjs --inspect --file <CSVパス> # 列構成のダンプ(仕様書との突合用)
```

ZIP は `*_x` へ展開し、展開先の `.source.sha256` に元の ZIP の sha256 を残す。ZIP が差し替わると次の実行で展開し直す
(古い版の CSV を読み続けない)。ZIP の中の名前の符号は版によって違う(電子点数表は 7-31 版が UTF-8、12-01 版が cp932)ので、
lib/util.mjs の extractZip が ZIP の印(フラグ 0x800・Unicode Path 拡張)から決める。読めない名前は推測せず止まる。

同じ保存名の原典を新しい版に取り込むとき(例: 2026-12-08 の電子点数表 12-01 版):
1. 旧版を版の分かる名前へ退避する(例 `ssk_ika_denshitensuhyo_R08_0731.zip`)。retrieval-log の旧版の行の dest を退避先に直し、note を付ける。**リポジトリに置かない原典(masters/ の全件。DX審査支払機構と診療報酬情報提供サービスの分。README の「出典と利用条件」)はコミットしない**: `.gitignore` が外すので、退避した旧版は手元にだけ残る(同じ URL で差し替わるため、取り直せない)
2. マニフェストの title・urls・notes を新版に直し、`fetch_sources.mjs --only <id>` で取得する(retrieval-log に sha256 と取得日時が足される)
3. 掲載ページの版名・日付・Last-Modified と照合し、CSV の列数が master-layout.json と合うことを parse_masters で確かめてから validate_kb・build_db を回す
4. 保存名は変えない(早見表などの照合の台本が `masters/ssk_ika_denshitensuhyo_R08_x/...` の名前で引くため)

列マッピングは scripts/config/master-layout.json。改定でマスターの版が変わったら、
仕様説明書(spec_R08rec1相当)・活用の手引きの新版と照合し、verified_against を更新する。
安全装置: layout が `verified: false` の間は読込が例外で停止する。照合せずに外さないこと。

## 2の2. 疑義解釈の機械抽出

```
node medical-kb/scripts/extract_qa.mjs --rev r08
```

qa_entries.json を全面再生成する(confidence=verifiedへ手動昇格済みのIDは維持される)。
抽出はdraft品質(issues #7)。引用に使う問は原典PDFの該当ページで目視照合し、
qa_entries.json の該当エントリの confidence を verified に上げる。

## 3. 告示・通知からの構造化(人手+照合)

1. 対象項目の告示本文(点数)と留意事項通知(算定条件)を原典PDFで確認する
2. `data/kb/r08/items.json` にレコードを追加。points を入れる場合は
   `evidence.json` に document_id・page・quote(原文抜粋)を必ず追加し、`confidence: "verified"` にする
3. 併算定・包括の記述を見つけたら `billing_rules.json` へ rule_type と根拠付きで登録する
4. 施設基準は `facility_standards.json` へ。項目との対応を `item_facility_standard.json` に張る
5. 4/2の訂正事務連絡(r08-teisei-20260402)と突き合わせ、訂正対象でないか確認する
6. quote(原文抜粋)は原典テキストの行を機械コピーする(手打ちしない・v55〜v57の教訓)。その際の手順:
   (a) 拾った行の直前にある区分番号の見出し行(例「Ｃ００２ 在宅時医学総合管理料」)を併記して、別区分の同名条文
   (例: C003の在宅医療情報連携加算)を取り込んでいないか確認する (b) 行末が句読点でも助詞でもない行(表・箇条)は
   1空白を入れて詰める。多段組の様式(届出用紙)は行順取り込みで列が混線するため機械コピーの対象外とし、
   様式の文言はrule.quoteに入れず evidence.json(field=condition・note)に置く
   (c) 行またぎで半角英数字に接する箇所(「様式\n42」)は1空白を入れて連結し、通知の「様式 42」の書式を保つ。号・行の見出し
   (ア イ (１) ① や表の行番号)の継ぎ目も1空白 (d) 引用は原典の一箇所から連続して取る。号(1)(2)…をまたいで抜粋しない=間の
   なお書きごと写すか、末尾を無標で切る(v61 便Z'の教訓: 「…」29本(一意28)のうち（中略）で済んだものは0本)。末尾で切るときは、
   柱書(「以下のいずれかを満たすこと。」等)を最後の一文にしない=示すと予告した列挙を1つも含まない切り方は採らない

**禁止**: 記憶・二次資料(まとめサイト等)からの点数転記。二次資料は所在の手がかりにのみ使う。

## 4. 疑義解釈の追加(改定後も随時)

1. 新しい事務連絡が出たら `sources.r08.json` の documents に追記(id: `r08-qa-YYYYMMDD`)して取得
2. 問答を `qa_entries.json` へ登録し、関連項目の related_items を張る
3. 算定可否に影響する問答は billing_rules / items の条件へ反映し、evidence を張る

## 5. 検証とDB構築

```
node medical-kb/scripts/validate_kb.mjs --rev r08   # 不合格ならコミットしない
node medical-kb/scripts/build_db.mjs --rev r08      # data/db/kb.sqlite を再生成
```

python3 で構築する場合(node:sqliteが使えない環境):
`python3 -c "import sqlite3;db=sqlite3.connect('data/db/kb.sqlite');db.executescript(open('data/schema/schema.sql').read())"`
のあと、build_db.mjs 相当の投入を行う(現状はNode経路を正とする)。

## 6. 人手レビュー(機械化できない品質チェック)

- 留意事項通知の「注」の取りこぼしがないか、対象区分の通知本文を通読して確認
- 解釈が分かれる記述は、items の conditions に事実のみを書き、解釈は notes へ分離。
  確認が必要な事項は issues.md へ起票
- 重大な矛盾(告示と通知の不一致等)も issues.md へ

## 7. 次回改定(令和10年度)の追加

1. `data/manifest/sources.r10.json` を新規作成(r08のものを雛形に)
2. `data/kb/r10/` を作成し、revision.json に施行日を記載
3. r08 の revision.json の `effective_to` を r10 施行日の前日で埋める
4. 以降は本手順の1〜6と同じ。r08のデータは削除せず併存させる(履歴として保持)
