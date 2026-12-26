# BRIDGE Worklog

> **このフォルダから `daily-app/` を作り直さないでください(2026-12-23 確認)**。公開中の Web 版は v1.1.0 で、元のソースはコミット `f8d4c4b5` の `mobile/` です(master には入っていません)。ここは 1.0.0 の古いソースで、作り直すと、週間レビュー・資産ライブラリ・ポートフォリオ・資産化分析の画面と、保存した記録の扱いが失われます。
>
> 公開版は、元の書き出しに直しを重ねて作ります。直しは `scripts/patch-web-build.mjs`(本体と画面の文)と `../daily-app/send-consent.js`(外へ送る前の関門)にあり、`node mobile/scripts/patch-web-build.mjs --write` で作り直します。記録の読み書き(`lib/storage.ts`・`store.ts`・`data.ts` など)と色(`lib/theme.ts`)のうち、台本の `FROM_SOURCE` にあるものは、このフォルダのソースがそのまま公開版に入ります。直したら作り直してください。2つのタブ・保存の失敗・取り込みで記録が消えないことは、`scripts/tests/daily-app-records.test.mjs` と `tests/public-egress.e2e.cjs` の「記録:」が、字の濃さと、書体を待たずに使えることは、`tests/public-look.e2e.cjs` が確かめます。
>
> 外部の AI は止めています(`send-consent.js` の `AI_OFF`)。共有の合言葉を公開ファイルに入れる作りでは、だれでも関数を呼べるためです。サーバーの側に、使う人の確認と回数の上限を足し、経営者が再開を決めたら、`AI_OFF` を `false` に戻して作り直します。送る前の確認の画面は残してあり、`tests/public-egress.e2e.cjs` と `tests/public-build.e2e.cjs` が確かめ続けています。

> **AI・API の方針（2026-12-15、経営者決定 D-2026-084）**: BRIDGE は Gemini API を原則使いません。この Gemini 連携は、経営者の承認（理由・代替手段・見込みの費用を示したうえでの個別承認）なしに、新しく有効化・配置しません。正本は非公開リポジトリ `bridge-hq` の `ops/ai-api-policy.md` です。すでに配置済みのものがある場合は、止める前に影響と移行の方法を整理します。

日々の**仕事ログ・メモ・タスク・気づき**を自然に蓄積し、その履歴が結果的に
**職務経歴書・自己PR・面接回答・1on1・昇給交渉・副業プロフィール**の材料になる、
スマホファーストの個人用アプリ（MVP）。

「職務経歴書を作るアプリ」ではなく、*日々の仕事ぶり・思考過程・改善プロセスが残ること*を重視します。
最初のターゲットは医療職（PT/OT・看護師・医療事務・事務長候補・PMI 等）ですが、設計は汎用です。

- **スタック**: Expo (SDK 56) + React Native + TypeScript + expo-router
- **保存**: 端末内 `AsyncStorage`（オフライン）。**Supabase 未設定でも起動・動作**します（差し替え点は `lib/storage.ts`）。
- **AI・課金は後付け前提**で分離済み（下記）。

## 起動方法

```bash
cd mobile
npm install
npx expo start          # QR を Expo Go で読む / npm run ios|android
```

環境変数は不要（ローカルで完結）。Gemini を使う場合のみ、アプリ内（設定→AI）で**自分のキー**を登録します。

> ⚠️ この環境ではネットワークポリシー上 `npx expo install` のバージョン解決APIに繋げないため、
> 依存追加は `node_modules/expo/bundledNativeModules.json` のバージョンを `npm install <pkg>@<ver>` で直接指定してください。

## 画面 / タブ

下部タブ：**ホーム / タイムライン / タスク / 振り返り / 設定**

| 画面 | 役割 |
|---|---|
| Onboarding | 初回に職種・立場・目的を選択（プロフィール） |
| ホーム | 今日のクイックメモ／仕事ログ作成、未完了タスク数・今週のログ数、振り返り導線、最近のログ |
| 仕事ログ作成/詳細 | 11項目（やったこと/困った/工夫/判断/関わった人/結果/学び/次/メモ）＋タグ。空欄保存OK |
| クイックメモ | 1行から保存。AIで整える。**「タスクにする／ログにする」でワンタップ変換**（ログ化時は本文をプリフィル＋元メモにリンク） |
| タスク | 未着手/進行中/保留/完了で管理、期限、**繰り返し（毎日/毎週/毎月、完了で次回を自動生成）**、**緊急度×重要度のマトリクス表示（アイゼンハワー、リスト⇄マトリクス切替）**、ログ関連付け、AIでまとめて追加、スワイプ削除 |
| タイムライン | ログ・メモ・タスク完了・振り返りを時系列表示（種別フィルタ＋**全文検索**：本文・タグを横断） |
| 振り返り | 週次/月次をログから生成（AIキーありで Gemini、無しでモック） |
| キャリア変換 | 選択ログから職務経歴書/自己PR/面接/1on1/昇給/副業の文章を生成（AI or モック） |
| 設定 | プロフィール、テーマ、AIキー、広告を消す、バックアップ、全削除 |

## データモデル（Supabase テーブルに 1:1）

`lib/types.ts`：`work_logs` / `quick_memos` / `tasks` / `reflections` / `career_outputs`、
プロフィール（users 相当）は `lib/prefs.ts` に保持。フラットなレコードなので、
`lib/storage.ts` の AsyncStorage 実装を Supabase クライアントに差し替えれば移行できます。

## AI — マネージド（コイン消費）

- ユーザーはAPIキーを持たず、アプリ内で **コインを購入** → 生成ごとにコイン消費（軽1／重2／翻訳1）。
- **バックエンド実装済み**：`supabase/functions/ai/index.ts`（Supabase Edge Function）が開発者の
  Gemini キー（サーバ secret）で生成。クライアントは `lib/backend.ts` 経由で呼ぶ。鍵はアプリに入らない。
- **設定があれば本物のAI**（タスク化・メモ整理・ふり返り・キャリア変換・働き方分析・英/韓翻訳）、
  なければ `lib/ai.ts` / `lib/lang.ts` のオフライン・プレビューに自動フォールバック。
- 課金は `lib/iap.native.ts`（RevenueCat・消費型IAP）。web/プレビューはデモ購入。
- 登録特典として初回に無料コイン（`STARTER`）。BYOK・広告は廃止。

## 成長・相棒・語学（続けたくなる仕掛け）

- **相棒（育つ芽）** `components/BuddySprite.tsx`：レベルで7段階に姿が変化。着せ替え対応。
- **レベル制** `lib/leveling.ts`：Lv1–50、後半ほど必要EXP増。100日フル入力で≈Lv50。
- **進捗** `lib/progress.ts`：XP・連続記録・称号。記録すると加点、毎日でデイリー＋連続ボーナス。節目でコイン進呈。
- **ごほうび演出** `components/RewardModal.tsx`：レベルアップ／連続／称号で紙吹雪のお祝い。
- **きせかえ** `lib/cosmetics.ts` ＋ `app/closet.tsx`：コインで帽子・鉢・背景・アクセを購入＆装着（コインの出口）。
- **語学カード** `lib/lang.ts` ＋ `app/lang.tsx`：仕事ログを英語・韓国語の学習カード（訳＋単語帳）に変換（1回1コイン）。現状はグロッサリでプレビュー、本番はサーバ翻訳に差し替え。
- 「そだち」タブ＝成長ダッシュボード＋キャリア/自己理解モジュール。
- **毎日のリマインダー** `lib/notifications.ts`：設定でON＋時間を選ぶと、ローカル通知が毎日届く（連続記録の習慣化）。web は非対応で自動 no-op、実機（dev/本番ビルド）で有効。
- **語学コース（英語/韓国語）** `components/CourseScreen.tsx` ＋ `lib/courses.ts` / `lib/vocab*.ts` / `lib/vocabdeck.ts`：英語=中学〜高校・TOEIC約7,500語、韓国語=厳選コア（初級/中級、手キュレーションの検証済み訳＋ローマ字）。Leitner＋復習間隔のSRS（言語別に進捗を名前空間化）、発音TTS（`expo-speech`、en-US/ko-KR）、学習で相棒のXP獲得。韓国語データは `scripts/build-vocab-ko.mjs` で生成。
  - データは `scripts/build-vocab.mjs` が公開コーパス（CEFR-J / octanove / EJDict-hand / FrequencyWords）から `assets/vocab.json` を生成。出典・ライセンスは `assets/vocab.NOTICE.md`。再生成は `node scripts/build-vocab.mjs`（要ネットワーク）。

## アイコン / スプラッシュ

`scripts/gen-icons.mjs`（`@resvg/resvg-js`、dev-only）で生成。ブランドの上昇バー・マーク（青グラデ）。再生成は `node scripts/gen-icons.mjs`。

## マネタイズ（コインのみ・広告なし）

広告は無し。AI生成は **コイン消費型**（`lib/credits.ts`：`GEN_COST` / `COIN_PACKS` / `STARTER`）。
コイン画面（`app/coins.tsx`）でパック購入、各AI機能が1コインずつ消費。

- 課金本番化：RevenueCat `react-native-purchases`（消費型IAP）でコイン残高をクレジット。
- 生成本番化：サーバ（開発者キー）に接続し、`lib/ai.ts` のローカル整形を置き換え。

## アーキテクチャ

```
lib/
  constants.ts  職種/立場/目的/タグ/タスク状態/キャリア変換タイプのマスタ
  types.ts      型定義（Supabase テーブルに対応）
  storage.ts    永続化（AsyncStorage。Supabase へ差し替える単一点）
  store.ts      リアクティブ Collection（useSyncExternalStore）
  data.ts       コレクション実体 ＋ import/export
  prefs.ts      プロフィール・テーマ・オンボーディング状態
  credits.ts    コイン残高・パック・消費（マネージドAIの土台）
  ai.ts         AIヘルパー（現状ローカル整形／本番はサーバ生成）
  date.ts / tags.ts / haptics.ts / theme.ts
components/  ui, Sheet, Onboarding, TagPicker, TaskSheet, QuickMemoSheet,
             AiTaskSheet, SwipeRow, BlockHeader, ThemeProvider, ThemePicker
app/
  _layout.tsx          ルート（起動ロード / オンボーディング / stack 登録）
  (tabs)/              index(ホーム) / timeline / tasks / reflection / hub / settings
  log-edit.tsx         仕事ログ作成・編集
  log/[id].tsx         仕事ログ詳細
  career.tsx           キャリア変換
  coins.tsx            コイン購入
  workstyle.tsx        働き方タイプ分析
  m/[key].tsx          キャリア/自己理解モジュール
```

## わかっている限界と、次の改善の案

- 2 つのタブから間を置かずに同じ一覧へ書くと、あとから書いたほうだけが残ることがあります。別のタブの書き込みは、こちらのタブの手が空いたときに届き、Safari ではさらに少し遅れるためです。人がタブを替えて書くまでには届くので、ふつうに使う分には残ります。消えた変更を当て直す作りは、「知らずに上書きした」と「わざと消した」を推測で見分けることになり、外すと消した記録が戻るので、入れていません。
- 同じ記録を 2 つのタブで開いて直すと、あとに保存したほうの内容になります。
- 最初に開くとき、日本語の書体を丸ごと 6 本(圧縮して約 11MB)読み込みます。使う字だけの書体に作り直すと軽くなります。使わなくなった 4 本は、`daily-app/assets/` に残してあります。
- 本体が動くまでの数秒は、書き出した日(8月23日)の画面が出て、ボタンが効きません。
- 部品(expo-font)は、Firefox で書体が読めたかを数えそこねます。公開版は台本の `CODE` で直しています。ソースから書き出し直すときは、同じ直しを入れないと、絵の記号が 12 秒で出ないままになることがあります。
- 記録の詳細の画面を読み込み直すと、「見つかりません」の画面になります。
- AI を再開したとき、返事を待つ間にタブを閉じると、コインが戻らないことがあります。
- アプリ(iOS・Android)のソースには、送る前の確認はありますが、外部の AI をまとめて止める札(`AI_OFF`)がありません。配る前に足します。
- 字の濃さは測りましたが、記号と枠線の濃さ(3:1)は測っていません。
- 幅 320px の画面では、「今日の仕事ログを書く」の最後の 1 文字だけが次の行に回ります。
- 部品が作る画面の一覧(`daily-app/_sitemap`)も公開されます。

## 今後の実装予定

- Supabase 連携（認証・複数端末同期）— `lib/storage.ts` 差し替え
- RevenueCat 結線（消費型IAP→コイン）＋サーバ生成（開発者キー）
- AI 自動タグ付け、PDF / CSV エクスポート、Notion / カレンダー連携
- 採用企業向け共有URL、匿名ポートフォリオ共有
