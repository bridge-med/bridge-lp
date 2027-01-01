/* ================================================================
   サイト設定 — 唯一の情報源
   サービス名は仮称のため、ここ以外にハードコードしない。
   名称変更の手順: name/shortName を書き換えて
   `node scripts/medops/build.mjs` を実行する(全ページ再生成)。

   ---- manager-starter との棲み分け(2026-07-18 PM承認) ----
   医療管理実務ライブラリ(本サイト) = 施設運営・行政・バックオフィス実務
   (統合・管理医師変更・施設基準・事務長業務)。
   医療管理職スターター(manager-starter/) = チーム運営・対人マネジメント
   (新任管理職・1on1・会議・業務分担・上司報告・採用教育)。
   同一役割の成果物を両サイトに複製しない。本サイトの1on1シートは
   「定例の型」、manager-starter側は「初回(顔合わせ)専用」。
   統合するかどうかの将来判断は台帳の未決事項として社長へ。
   ================================================================ */

export const SITE = {
  /* ブランド */
  name: '医療管理実務ライブラリ',
  shortName: '実務ライブラリ',
  slug: 'medops',
  tagline: '医療現場の曖昧な実務を、動ける形に',
  description: '診療所の開業・承継・統合・閉院、採用と退職、経営会議、医療安全、在宅医療、リハビリ。医療管理の用事ごとに、期限・担当・確認先まで画面で記入できる書式をまとめています。',

  /* URL(GitHub Pages) */
  baseUrl: 'https://bridge-med.github.io/bridge-lp/medops/',
  parent: {
    name: 'BRIDGE',
    href: '../index.html',
    contactHref: '../community/index.html',
    note: 'https://note.com/prime_duck4944',
    x: 'https://x.com/WataruPT1013',
  },
  /* 姉妹サイト(振り分けの軸は成果物名ではなく読者。biz 2026-10-11) */
  sibling: {
    name: '医療管理職スターター',
    href: '../manager-starter/index.html',
    scope: 'チーム運営・1on1・上司報告など、初めて管理職になった人の実務はこちら',
    lead: '初めて管理職になり、1on1・会議・上司報告から整えたい人',
    self: '事務長・法人本部など、施設の運営(行政手続き・統合)を担う人',
  },

  /* 運営者(BRIDGE本体と同一。詳細は about ページ) */
  operator: {
    label: 'BRIDGE(橋本渉)',
    background: '理学療法士。病院での臨床・部門マネジメントを経て、現在は医療機関の経営支援に携わる。',
  },

  /* 価格(すべて税込・仮設定。変更はここだけ) */
  pricing: {
    currency: 'JPY',
    flagship: { list: 29800, launch: 19800 },
    plans: [
      {
        id: 'free',
        name: '無料',
        price: 0,
        unit: '',
        features: ['記事を読む', '書式に記入し、印刷・CSV・文字で持ち出す'],
        note: '登録は不要です。',
        status: 'available',
      },
      /* 個人会員・法人会員の料金表は外した(2026-12-10 社長決定。決済のない価格を置かない)。
         需要を確かめてから戻す */
    ],
  },

  /* 「関連する道具」に商品として載せてよい紹介ページ(サイトの根からの道)。販売中の商品だけを書く。
     ここにない行き先を relatedProducts に書くと build が失敗する(未完成の商品を販売中として載せない)。
     外の販売ページは https:// の URL をそのまま書く。2027-01-01: RehaBoard の Web 版と、BOOTH の経営KPIパック。増やすのは販売開始の承認の後 */
  sellableProducts: ['rehaboard/index.html', 'https://bridge-tools.booth.pm/items/9601138'],

  /* 端末内の記録名(window._moEvents に積むだけで、外へは送らない)。
     外へ送っているのは、ページの閲覧と、HTML に data-goatcounter-click で書いた操作の名前
     (無料テンプレートの取得 medops-template-<id>、関連する道具 medops-to-<行き先>)だけ(docs/analytics.md) */
  events: {
    VIEW_HOME: 'view_home',
    VIEW_CATEGORY: 'view_category',
    VIEW_TEMPLATE: 'view_template',
    VIEW_ARTICLE: 'view_article',
    VIEW_PRICING: 'view_pricing',
    SEARCH: 'search',
    SEARCH_EMPTY: 'search_empty',
    FILTER: 'filter',
    SORT: 'sort',
    SAMPLE_OPEN: 'sample_open',
    FREE_COPY: 'free_template_copy',
    PURCHASE_CLICK: 'purchase_click',
    RELATED_CLICK: 'related_click',
    CONTACT_CLICK: 'contact_click',
  },
};

/* サブサイト内ナビ(料金ページは意図的に載せない。
   決済が動くまでの間、導線はテンプレート詳細と「初めての方へ」からのみ) */
export const NAV = [
  { id: 'templates', label: '書式', href: 'templates/index.html' },
  { id: 'articles', label: '記事', href: 'articles/index.html' },
  { id: 'guide', label: '使い方', href: 'guide/index.html' },
];

export const FOOTER_LINKS = {
  content: [
    { label: '書式の一覧', href: 'templates/index.html' },
    { label: '記事一覧', href: 'articles/index.html' },
    { label: '使い方', href: 'guide/index.html' },
    { label: 'よくある質問', href: 'faq/index.html' },
  ],
  about: [
    { label: '運営者について', href: 'about/index.html' },
    { label: 'BRIDGE(運営プロジェクト)', href: '../index.html' },
    { label: '医療管理職スターター(新任管理職向け)', href: '../manager-starter/index.html' },
    { label: 'お問い合わせ', href: '../community/index.html' },
  ],
  legal: [
    { label: '利用規約', href: 'legal/terms.html' },
    { label: 'プライバシーポリシー', href: 'legal/privacy.html' },
    { label: '免責事項', href: 'legal/disclaimer.html' },
  ],
};

/* 対象者(絞り込みの選択肢)と形式(検索の言葉) */
export const ROLES = [
  { id: 'jimucho', label: '事務長・事務長補佐' },
  { id: 'honbu', label: '医療法人本部・経営支援' },
  { id: 'kango', label: '看護管理者' },
  { id: 'reha', label: 'リハビリ管理職' },
  { id: 'saiyo', label: '採用担当' },
  { id: 'incho', label: '院長・管理者' },
];

export const FORMATS = [
  { id: 'excel', label: 'Excel' },
  { id: 'word', label: 'Word' },
  { id: 'checklist', label: 'チェックリスト' },
  { id: 'wbs', label: 'WBS' },
  { id: 'letter', label: '文例集' },
  { id: 'sheet', label: '記入シート' },
];

export const fmtPrice = (n) => n === 0 ? '無料' : n.toLocaleString('ja-JP') + '円';
