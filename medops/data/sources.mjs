/* ================================================================
   出典の台帳 — 書式(sheets.mjs)と記事の「根拠」が指す一次資料
   法令・届出・期限の記載は、ここにある資料で確かめたものだけを書く。
   checkedOn は、その日の条文・通知で内容を確かめた日。直したら日付を上げる。
   short は、行の「根拠」に出す短い呼び名(無ければ title)。
   使い方: 行の src に [台帳の id, '第9条第1項'] の形で書く。
   ================================================================ */
const law = (id, title, short = title) => ({ short, issuer: 'e-Gov 法令検索', title, url: `https://laws.e-gov.go.jp/law/${id}`, checkedOn: '2026-12-22' });

export const SOURCES = {
  iryoho: law('323AC0000000205', '医療法'),
  iryorei: law('323CO0000000326', '医療法施行令'),
  iryokisoku: law('323M40000100050', '医療法施行規則'),
  ishiho: law('323AC0000000201', '医師法'),
  kenpo: law('211AC0000000070', '健康保険法'),
  kenpokisoku: law('215M10000008036', '健康保険法施行規則'),
  shitei: law('332M50000100013', '保険医療機関及び保険薬局の指定並びに保険医及び保険薬剤師の登録に関する省令', '指定・登録の省令'),
  ryotan: law('332M50000100015', '保険医療機関及び保険医療養担当規則', '療養担当規則'),
  mayaku: law('328AC0000000014', '麻薬及び向精神薬取締法'),
  seiho: law('325AC0000000144', '生活保護法'),
  kaigo: law('409AC0000000123', '介護保険法'),
  roukiho: law('322AC0000000049', '労働基準法'),
  roukikisoku: law('322M40000100023', '労働基準法施行規則'),
  roukeiho: law('419AC0000000128', '労働契約法'),
  aneikisoku: law('347M50002000032', '労働安全衛生規則'),
  minpo: law('129AC0000000089', '民法'),
  koyokisoku: law('350M50002000003', '雇用保険法施行規則'),
  choshuho: law('344AC0000000084', '労働保険の保険料の徴収等に関する法律', '労働保険徴収法'),
  shokuankisoku: law('322M40002000012', '職業安定法施行規則'),
  shotokuzei: law('340AC0000000033', '所得税法'),
  kojinho: law('415AC0000000057', '個人情報の保護に関する法律', '個人情報保護法'),
  chihozei: law('325AC0000000226', '地方税法'),
  chihozeikisoku: law('329M50000002023', '地方税法施行規則'),
  anei: law('347AC0000000057', '労働安全衛生法'),
  kokuhokisoku: law('333M50000100053', '国民健康保険法施行規則'),
  mayakukisoku: law('328M50000100014', '麻薬及び向精神薬取締法施行規則', '麻薬取締法施行規則'),
  kanrisha2: {
    short: '管理者の要件の通知',
    issuer: '厚生労働省保険局医療課長ほか通知', issued: '令和8年3月19日 保医発0319第4号',
    title: '医療法等の一部を改正する法律の一部の施行等について(健康保険法関係)',
    url: 'https://www.mhlw.go.jp/content/12400000/001677842.pdf', checkedOn: '2026-12-22',
  },
  gigi: {
    short: '管理者の疑義解釈',
    issuer: '厚生労働省保険局医療課(上の通知の別添)', issued: '令和8年3月19日',
    title: '保険医療機関の管理者に関する疑義解釈及び事例集',
    url: 'https://www.mhlw.go.jp/content/12400000/001677843.pdf', checkedOn: '2026-12-22',
  },
  sokyu: {
    short: '遡及指定の通知',
    issuer: '厚生労働省保険局医療課長通知', issued: '令和8年6月5日 保医発0605第2号',
    title: '保険医療機関等の遡及指定及び機能移転の取扱いについて',
    url: 'https://www.mhlw.go.jp/content/12400000/001732372.pdf', checkedOn: '2026-12-22',
  },
  kanrisha: {
    short: '管理者の要件(厚労省)',
    issuer: '厚生労働省', title: '保険医療機関の管理者の要件・責務について',
    url: 'https://www.mhlw.go.jp/stf/newpage_70739.html', checkedOn: '2026-12-22',
  },
  kakuchi: {
    short: '候補区域の事務連絡',
    issuer: '厚生労働省医政局地域医療計画課 事務連絡', issued: '令和8年3月27日',
    title: '外来医師過多区域に係る候補区域の公表について',
    url: 'https://www.mhlw.go.jp/content/10800000/001681549.pdf', checkedOn: '2026-12-22',
  },
  kihon: {
    short: '基本診療料の届出通知',
    issuer: '厚生労働省保険局医療課長通知', issued: '令和8年3月5日 保医発0305第7号',
    title: '基本診療料の施設基準等及びその届出に関する手続きの取扱いについて',
    url: 'https://kouseikyoku.mhlw.go.jp/kyushu/000456074.pdf', checkedOn: '2026-12-22',
  },
  tokkei: {
    short: '特掲診療料の届出通知',
    issuer: '厚生労働省保険局医療課長通知', issued: '令和8年3月5日 保医発0305第8号',
    title: '特掲診療料の施設基準等及びその届出に関する手続きの取扱いについて',
    url: 'https://kouseikyoku.mhlw.go.jp/kyushu/000476242.pdf', checkedOn: '2026-12-24',
  },
  /* 医科の無床診療所の版。歯科の版(000494868.pdf)は、届出が要るものの例が違う */
  kyushu: {
    short: '九州厚生局の留意事項',
    issuer: '九州厚生局', title: '令和8年度 施設基準の届出状況等の報告(定例報告)の留意事項(無床診療所・医科)',
    url: 'https://kouseikyoku.mhlw.go.jp/kyushu/000494863.pdf', checkedOn: '2026-12-24',
  },
  shiharai: {
    short: '請求から支払までの流れ',
    issuer: '厚生労働省保険局', issued: '令和3年1月22日 資料4',
    title: '支払スケジュールの柔軟化等の現状と課題',
    url: 'https://www.mhlw.go.jp/content/12401000/000725058.pdf', checkedOn: '2026-12-24',
  },
  shiharaibi: {
    short: '支払予定日の表',
    issuer: '医療情報基盤・診療報酬審査支払機構', title: '診療報酬等の支払予定日',
    url: 'https://www.hpdx.or.jp/seikyushiharai/shiharai_r02.html', checkedOn: '2026-12-24',
  },
  kinki: {
    short: '近畿厚生局の案内',
    issuer: '近畿厚生局', title: '保険医療機関・保険薬局の指定等に関する申請・届出',
    url: 'https://kouseikyoku.mhlw.go.jp/kinki/shinsei/shido_kansa/hoken_shitei/index.html', checkedOn: '2026-12-22',
  },
  karte: {
    short: '医政局長通知',
    issuer: '厚生労働省医政局長通知(石川県の掲載)', issued: '令和7年8月15日 医政発0815第21号',
    title: '美容医療に関する取扱いについて',
    url: 'https://www.pref.ishikawa.lg.jp/iryou/tsuchi/documents/250815_tuuti.pdf', checkedOn: '2026-12-22',
  },
};
