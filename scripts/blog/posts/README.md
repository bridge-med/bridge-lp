# ブログの原稿

ここに置くのは、**経営者が公開を承認した原稿だけ**。公開リポジトリなので、置いた時点で誰でも読める。下書き・相談中の原稿・メモは `bridge-hq` に置く。役割の分担と出し方は `docs/articles.md` の「ブログ」。

ファイル名がそのまま URL になる(`clinic-kpi-3metrics.md` → `/blog/clinic-kpi-3metrics/`)。

```
---
title: 記事の題(句点と「!」を付けない)
description: 検索結果に出る説明。80〜120字
category: 医療経営 / マネジメント / キャリア / 資格 のどれか 1 つ
publishedOn: 2027-01-10
approvalRef: 承認の記録の番号
ads: なし(広告リンクがあるなら「あり」。本文と食い違うと失敗する)
summary: 一覧に出る短い一文(任意。なければ description)
keywords: 検索で使う別の言い方 よみ(任意。Insights の絞り込みで使う)
updatedOn: 直した日(任意)
image: images/ogp/xxx.jpg(任意。なければ共通の画像)
related:
  - ほかのブログ記事のファイル名(.md なし)
  - manager-starter/articles/first-numbers/index.html | ほかのページの題
---

前置きの段落(任意)。

## 見出し

本文。**強調**、[リンク](https://example.com/)、箇条書き、番号付き、表、引用、### の小見出しが使える。

広告リンクは [文字](ad:https://…) と書く。
```

- 自分のサイトへは `https://bridge-med.jp/…/` で書く(相対リンクに直り、無いページなら失敗する)
- 目次、PR 表記、Amazon の表示、著者、関連記事は自動で入る。本文に書かない
- 画像・HTML・バナー広告・入れ子の箇条書きは使えない
