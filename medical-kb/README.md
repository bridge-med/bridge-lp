# BRIDGE MEDICAL — 診療報酬 Knowledge Base

日本のクリニック経営シミュレーターの基盤となる、診療報酬の構造化Knowledge Base。
現在の対象は令和8年度改定(revision: r08、施行2026-06-01・一次資料照合済み)。
将来〔患者属性×診療科×診療行為×施設基準×人員配置×算定履歴×併算定ルール〕から
「何を算定できるか/何点か/なぜか」を判定するエンジンに発展させるための土台。

**最重要原則: 一次資料主義。** 点数・算定条件・併算定可否は、一次資料の実物と照合
(evidence付き)するまでKBに入れない。validate_kb.mjs が根拠なし点数を機械的に拒否し、
parse系は仕様書照合済みレイアウト(master-layout.json)以外では動かない。

## 現在の状態

固定の件数はここに書かない(便ごとに乖離するため)。正は次の2つ:

- 登録件数と検査結果: `node medical-kb/scripts/validate_kb.mjs --rev r08` の出力(items・施設基準・併算定ルール・疑義解釈・evidenceの件数と合格/不合格)
- 一次資料の台帳と取込状況(文書数・sha256・マスター・電子点数表): `docs/data-sources.md`
- 進捗と各便の判断: `../clinic-flow-3d/docs/roadmap.md` と `../cockpit-76a805/shiplog.jsonl`

## データ構造

- 正規データ(手動キュレーション): `data/kb/common/` + `data/kb/r08/` のJSON。
  points を持つレコードは evidence(資料ID・ページ・原文引用)が必須
- 機械可読一次データ: `data/sources/r08/masters/` の原典CSV(ZIP)から
  build_db.mjs が直接 `master_items` / `edt_*` テーブルへ取込む(JSONを介さない)。
  原典はリポジトリに置かず、手元に取得して使う(下の「出典と利用条件」)
- 派生DB: `data/db/kb.sqlite`(約63MB・全35万行。コミットせず数秒で再生成)
- スキーマ: `data/schema/schema.sql` / 詳細: `docs/architecture.md`・`docs/data-dictionary.md`

## 更新方法(要点。詳細は docs/update-guide.md)

```
node medical-kb/scripts/fetch_sources.mjs --rev r08   # 原典取得(新規疑義解釈の追加もここ)
node medical-kb/scripts/parse_masters.mjs --rev r08   # マスター読込の目視確認
node medical-kb/scripts/extract_qa.mjs --rev r08      # 疑義解釈の機械抽出
node medical-kb/scripts/validate_kb.mjs --rev r08     # 品質ゲート(不合格ならコミットしない)
node medical-kb/scripts/build_db.mjs --rev r08        # SQLite再生成(マスター・電子点数表込み)
```

ネットワーク要件: 実行環境の許可ドメインに mhlw.go.jp / *.mhlw.go.jp /
shinryohoshu.mhlw.go.jp / www.ssk.or.jp が必要(2026-08-28に環境設定へ追加済み)。
www.ssk.or.jp の電子点数表は www.hpdx.or.jp へ転送されるため、www.hpdx.or.jp も要る(2026-12-08 に到達を確認)。

## 商品からの使い方

複数の商品が共通に使う前提。正は `data/kb/` のJSONで、商品の側からKBを書き換えない。

1. 先に `validate_kb.mjs --rev r08` の合格を確かめる。不合格のデータは商品へ渡さない
2. 判定・集計・検索に使う(手元・サーバの処理)は DB: `build_db.mjs` で `data/db/kb.sqlite` を作って読む。マスター・電子点数表(`master_items`・`edt_*`)はDBにしか無い。出力の件数が validate_kb の件数と一致することを確かめる
3. 画面に同梱する(静的サイト・ゲーム)は JSON からの生成物: 例 `build_game_pack.mjs` → `clinic-flow-3d/data/kb-r08.js`。生成物は手で直さず、KBを直したら作り直して商品側のテストを通す
4. 共通: 点数は confidence=verified のものだけを使い、根拠として evidence の資料・page・quote を添える。疑義解釈は機械抽出のdraft(精度上の限界2)。改定年度(rev)を明示して読む

## 出典と利用条件

2026-12-08 に、原典の発行元ごとの利用条件を一次資料で確かめた(法的な助言ではなく、各サイトの規約の読み方の整理)。

| 発行元 | 利用条件 | このリポジトリでの扱い |
|---|---|---|
| 厚生労働省(www.mhlw.go.jp)・関東信越厚生局 | 公共データ利用規約 第1.0版(PDL1.0。CC BY 4.0 と互換)に準拠。出典の記載と、加工したときはその旨の記載が条件。告示・通知は著作権法第13条の対象でもある | 原典を置く。出典は下の表示と、文書ごとの `data/manifest/sources.r08.json`(文書名・URL)・`retrieval-log.json`(取得日・sha256) |
| DX審査支払機構(旧 社会保険診療報酬支払基金。www.hpdx.or.jp・www.ssk.or.jp) | サイトのご利用にあたって(https://www.hpdx.or.jp/riyo.html)で「本ホームページ上の文書・画像等の無断使用・転載を禁止」 | **原典を置かない**(`.gitignore`)。`node medical-kb/scripts/fetch_sources.mjs --only <id>` で手元に取得し、sha256 で照合する。同じ URL のファイルが差し替わるため、旧版は取り直せない |
| 診療報酬情報提供サービス(shinryohoshu.mhlw.go.jp) | 注意書き(https://shinryohoshu.mhlw.go.jp/shinryohoshu/faq/)は著作権・編集著作物・無断改変の禁止を述べ、再配布の可否は明示していない(未確認)。PDL1.0 は採っていない | **原典を置かない**(`.gitignore`。2026-12-08。未確認を可として扱わない)。マスター(医科診療行為・医薬品・特定器材・コメント)・訪問看護療養費のテーブル 5 件・マスターファイル仕様説明書 R08rec1〜3(編集 社会保険診療報酬支払基金)・トップの写しの 13 件。`node medical-kb/scripts/fetch_sources.mjs --rev r08 --only <id>` で手元に取得し、sha256 で照合する。同じ URL のファイルが差し替わるため、旧版は取り直せない(医科診療行為マスターはすでに 12-01 版に替わっている。`issues.md` #12)。トップの写しは manifest に文書が無く、どのスクリプトも読まない |

masters/ の原典はどれもリポジトリに無い。原典の無い clone での振る舞い(手元に無い ZIP の表だけを飛ばし、取得の手順を出す。展開先 `*_x` だけが残っていても古い版を読まないよう、有無は ZIP で決める):

- `build_db`: 医科診療行為マスター(`master_items`)と電子点数表(`edt_*`)を、それぞれ ZIP が無ければ飛ばす。取得は `--only r08-master-ika-zip`・`--only r08-ssk-edt-ika`
- `validate_kb`: 医科診療行為・特定器材・医薬品マスターとの突合(E7)を、手元に無いマスターの分だけ飛ばし、警告に取得の手順を出す。ほかの検査はそのまま。取得は `--only r08-master-ika-zip`・`r08-master-kizai-zip`・`r08-master-iyakuhin-zip`
- `parse_masters`: 手元に無いマスター・電子点数表の表示を飛ばす。列マッピングを仕様説明書と照合し直すときは `--only r08-spec-rec1`(〜`rec3`)で取得する
- 読込の関数(`lib/edt.mjs` の `loadIkaMaster` など)は、ZIP が無ければ取得の手順を添えて止まる
- `fetch_sources` は取得のたびに `retrieval-log.json` に行を足す。手元の作業用に取り直しただけなら、その行はコミットしない(`git checkout medical-kb/data/manifest/retrieval-log.json`)。新しい版を取り込むときは `docs/update-guide.md` の手順による
- テスト(`clinic-flow-3d/tests/medical-kb-zip.test.mjs`)は、原典と同じ形の小さな ZIP で CI を回し、原典そのものは手元にあるときだけ確かめる(手元にあって sha256 が retrieval-log と違えば失敗)

出典の表示: 出典 厚生労働省ホームページ(各文書の URL は `data/manifest/sources.r08.json`)、関東信越厚生局ホームページ。`data/kb`・DB・ゲームパック(`clinic-flow-3d/data/kb-r08.js`)は、これらの資料をもとに BRIDGE が加工して作成したもので、国が作成したものではない。

## 精度上の限界(必読)

1. キュレーション済みitemsは重点5科のシナリオが要る範囲に限る(件数は validate_kb の出力を正とする)。網羅はこれから(電子点数表・マスターは全項目分DBにある)
2. 疑義解釈710問は機械抽出のdraft。引用時は原典ページで確認(issues #7)
3. ポータル掲載PDF(訂正反映後版。留意事項通知 別添1と基本・特掲の施設基準通知は1202訂正後版)を正とし、訂正の時系列差分は追っていない。訂正事務連絡は4/2〜12/2の7本を保存(issues #9)
4. マスターの日付系列(経過措置等)は項番対応未確定のため未使用(issues #6)
5. 背反・包括・算定回数テーブルは「レセプト審査の機械チェック水準」であり、
   通知の文章条件(留意事項)のすべてを表現しない。エンジン化では両者の併用が前提

## 今後の作業(優先順)

1. 在宅・眼科・透析・内科のシナリオ解決セットを同手順で登録(issues #8)
2. 重点5科に関わる疑義解釈の目視照合とverified昇格(issues #7)
3. 基本診療料の体制加算群(機能強化・医療DX等)と施設基準DBの拡充(告示70号・0305第7号)
4. 判定エンジンのプロトタイプ(items＋edt_haihan/hokatsu/santei_kaisuの併用判定)
5. Knowledge Pack残り4科の[確定]化、改定ポイント(概要版PDF)の反映
