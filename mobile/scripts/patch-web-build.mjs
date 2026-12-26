#!/usr/bin/env node
// 公開中の daily-app/ を、元の書き出し(v1.1.0、コミット cfb5d5cf)と、下の差し替え、mobile/lib の保存の道具から作る。
//   node mobile/scripts/patch-web-build.mjs           いまの daily-app/ が、この台本どおりか確かめる(ちがえば終了コード 1)
//   node mobile/scripts/patch-web-build.mjs --write   作り直す
// 本体は 3MB の圧縮済みファイルで、差分を目で読めない。直した所は全部ここに、読める形で残す。
// 元のソースはコミット f8d4c4b5 の mobile/(master の mobile/ は 1.0.0 で、これより古い)。
// ソースに同じ直しが入り、書き出し直したものを公開するようになったら、この台本は消す。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'cfb5d5cf';
const JS_DIR = 'daily-app/_expo/static/js/web/';
const GATE = 'daily-app/send-consent.js';
// 公開したことのある本体の名前。端末に残った古いページがこの名前を呼ぶので、消さずに入口を置く
export const PUBLISHED = ['entry-97f148486a945cd57083872e61e32de8.js', 'entry-b7ac1fd86f607b0bbfe046aa658aa8ac.js'];

// 本体の動きの差し替え。from は元の書き出しに 1 回だけ出てくること
export const CODE = [
  { why: '共有の合言葉(x-app-token)の既定値を、公開するファイルに入れない。値はここにも書かない',
    from: /(appToken:\w+\(void 0\)\|\|)'[^']+'/g, to: "$1''" },
  { why: '送る前に、必ず関門(send-consent.js)を通す',
    from: "f=await fetch(u,{method:'POST'", to: "f=await globalThis.__sendWithConsent(u,{method:'POST'" },
  { why: '送らなかった・受け取れなかった理由を、そのまま伝える(通信の失敗と決めつけない)',
    from: "}catch{throw new t('ネットワークに接続できませんでした。')}if(!f.ok)", to: "}catch(e){throw new t(e&&e.notice||'ネットワークに接続できませんでした。')}if(!f.ok)" },
  { why: '資産化分析: 送らない・受け取れないときに、前の分析を簡易分析で上書きしない',
    from: "e=i??{},s='ai'}catch{e=k(t)}else e=k(t)", to: "e=i??{},s='ai'}catch{const p=A(t.id);if(p&&(globalThis.__consentDeclined||'ai'===p.source))return p;e=k(t)}else e=k(t)" },
  { why: '学習カード: 失敗を成功として扱わず、コインを戻す側へ渡す',
    from: 'vocab:Array.isArray(o.vocab)?o.vocab:r(n,c)}}catch{return o(n,c)}}', to: 'vocab:Array.isArray(o.vocab)?o.vocab:r(n,c)}}catch(e){throw e}}' },
  { why: '知らせと確認(Alert)が、Web では何もしなかった。関門のファイルが読めないときは、ブラウザの知らせで出す',
    from: 'class{static alert(){}}', to: "class{static alert(t,m,b){globalThis.__appAlert?globalThis.__appAlert(t,m,b):globalThis.alert&&globalThis.alert([t,m].filter(Boolean).join('\\n\\n'))}}" },
  { why: '共有の機能が無いブラウザでは、書き出しと共有が黙って失敗していた',
    from: "Promise.reject(new Error('Share is not supported in this browser'))", to: "globalThis.__shareFallback?globalThis.__shareFallback(e):Promise.reject(new Error('Share is not supported in this browser'))" },
  { why: '「全データを削除」で、プロフィール(分析の文を含む)と AI の提案が残っていた',
    from: 'onPress:()=>{(0,T.clearAll)()}', to: 'onPress:()=>{globalThis.__wipe(T.clearAll)}' },
  { why: '知らせが動くようになると、デモ購入でコインが無料で増える。Web 版では買えないと伝える',
    from: "n.default.alert('コインを購入（デモ）',`${t}コイン（${l}）を購入しますか？`,[{text:'キャンセル',style:'cancel'},{text:'購入（デモ）',onPress:()=>{x.credits.add(t)}}])",
    to: "n.default.alert('Web 版では購入できません','コインは、記録を続けると増えます。')" },
  { why: 'バックアップは、いまの件数と並べて見せて、選ばれたときだけ入れ替える',
    from: "onPress:async function(){try{await(0,T.importBundle)(Y),G(!1),L(''),n.default.alert('取り込み完了','バックアップを読み込みました。')}catch(e){n.default.alert('取り込み失敗',e instanceof Error?e.message:'不明なエラー')}}",
    to: "onPress:function(){(0,T.confirmImport)(Y,()=>{G(!1),L('')})}" },
  { why: '保存できなかった知らせに、どの棚の記録かを出す',
    from: "new t.Collection('mod_'+l)", to: "new t.Collection('mod_'+l,e.moduleByKey(l)?.title)" },
  { why: 'ログの編集: 読み込み直すと欄が空のまま開き、保存したときに前の内容を消していた。記録を読み終えてから開く',
    from: 'function L(){const e=(0,f.useSafeAreaInsets)(),u=(0,S.useColors)(),{id:L,seed:M,memoId:W}=',
    to: 'function L(){return(0,l.useSyncExternalStore)(C.workLogs.subscribe,()=>C.workLogs.isLoaded(),()=>!1)?(0,I.jsx)(LogEdit,{}):null}function LogEdit(){const e=(0,f.useSafeAreaInsets)(),u=(0,S.useColors)(),{id:L,seed:M,memoId:W}=' },
  { why: '「戻る」: 前の画面がないとき(読み込み直したあとなど)、保存しても画面が変わらず、押し直して二重に保存していた。ホームへ行く',
    from: 'replace:w,back:()=>k(),canGoBack:R', to: "replace:w,back:()=>R()?k():w('/'),canGoBack:R" },
  { why: '明朝の書体 3 本(25MB)を、どの画面でも使わないのに、最初に読み込ませていた。HTML のほうは dropFonts で外す',
    from: ['400Regular', '600SemiBold', '800ExtraBold'].map((w) => `ShipporiMincho_${w}:o.ShipporiMincho_${w},`).join(''), to: '' },
  { why: '丸ゴシックの細い 1 本(3.7MB)も、どの画面でも使っていない',
    from: 'ZenMaruGothic_400Regular:t.ZenMaruGothic_400Regular,', to: '' },
  { why: '書体が全部届くまで画面を出さない作りだった。Firefox では何も出ない時間があり、12 秒で届かないと出ないままになる',
    from: '[e]),e?(0,E.jsx)(f.ErrorBoundary,', to: '[e]),!0?(0,E.jsx)(f.ErrorBoundary,' },
  { why: 'Firefox だけ、絵の記号が出るのが遅れ、12 秒で届かないと出ないままになる。宣言した書体の名前を引用符つきで返すので、「まだ読めていない」と受け取っていた。ほかのブラウザと同じに数える',
    from: 'n.style.fontFamily!==e||', to: "n.style.fontFamily.replace(/[\"']/g,'')!==e||" },
];

// 見た目。字の色は、使う地の上で 4.5:1 以上にする(docs/design-system.md §5)。もとの色は mobile/lib/theme.ts にあり、下の FROM_SOURCE で入る
export const LOOK = [
  { why: '画面の上の、小さい英字',
    from: "letterSpacing:3,color:'rgba(255,253,248,0.66)'", to: "letterSpacing:3,color:'rgba(255,253,248,0.9)'" },
  { why: 'コインの数の札(きせかえ)',
    from: "j.colors.bg},coinPill:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:'rgba(255,253,248,0.2)'", to: "j.colors.bg},coinPill:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:'rgba(59,48,38,0.25)'" },
  { why: 'コインの数の札(学習カード)',
    from: "L.colors.bg},coinPill:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:'rgba(255,253,248,0.2)'", to: "L.colors.bg},coinPill:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:'rgba(59,48,38,0.25)'" },
  { why: 'ログの題名の見本', from: 'placeholder:"今日の仕事を、ひとことで",placeholderTextColor:H.colors.line2', to: 'placeholder:"今日の仕事を、ひとことで",placeholderTextColor:H.colors.hint' },
  { why: 'ログのほかの欄の見本', from: "placeholder:n??'—',placeholderTextColor:H.colors.line2", to: "placeholder:n??'—',placeholderTextColor:H.colors.muted" },
  { why: 'ホームの「キャリアログ」。選んだ色の薄い地に、いつも杏の字を載せていた', from: 'style:v.wordmark,children:"キャリアログ"', to: 'style:[v.wordmark,{color:e.primary}],children:"キャリアログ"' },
  { why: 'ホームのコインの数', from: 'label:"コイン",tint:D.colors.gold}', to: 'label:"コイン",tint:D.colors.goldInk}' },
  { why: '資産候補の種類の名前(札の地にも使い、白い字を載せる)',
    from: "{x:'#5B83A6',note:'#6FA86A',template:'#E0A640',product:'#E8654E',career_story:'#9A6A86'}", to: "{x:'#446B8D',note:'#3F763B',template:'#8B6002',product:'#B63722',career_story:'#875874'}" },
  { why: 'リマインドのスイッチが、説明の文に接していた',
    from: "style:{flexDirection:'row',alignItems:'center'},children:[(0,I.jsxs)(h.default,{style:{flex:1},children:[(0,I.jsx)(x.default,{style:E.type.title,children:\"記録のリマインド\"",
    to: "style:{flexDirection:'row',alignItems:'center',gap:E.spacing.md},children:[(0,I.jsxs)(h.default,{style:{flex:1},children:[(0,I.jsx)(x.default,{style:E.type.title,children:\"記録のリマインド\"" },
  { why: 'ホームのあいさつの「！」(HTML は recolor の下で直す)', from: "さん`:'',\"！\"]", to: "さん`:'']" },
];

// 書いた画面を閉じる・「できました」と出すのは、保存できたときだけにする。できなければ、知らせが出て、文は画面に残る
export const AFTER_SAVE = [
  // 仕事ログの保存、削除
  ['memo:le.trim(),tags:ie,category:se});_||', 'memo:le.trim(),tags:ie,category:se}).catch(()=>{});if(!t)return;_||'],
  ['C.workLogs.remove(_.id),o.router.back()}', 'C.workLogs.remove(_.id).then(()=>o.router.back(),()=>{})}'],
  // メモの保存、「タスクにする」、「ログにする」、削除
  ["A.trim()?(x.quickMemos.upsert({id:c?.id,content:A.trim(),tags:q,category:L,convertedToLogId:c?.convertedToLogId??null}),c||j.progress.recordActivity('memo'),v.wordbank.collectFrom(A),M()):M()",
    "A.trim()?x.quickMemos.upsert({id:c?.id,content:A.trim(),tags:q,category:L,convertedToLogId:c?.convertedToLogId??null}).then(()=>{c||j.progress.recordActivity('memo'),v.wordbank.collectFrom(A),M()},()=>{}):M()"],
  ["relatedLogId:null,doneAt:null}),j.progress.recordActivity('task'),M(),s.default.alert('タスクにしました','「タスク」タブで期限などを設定できます。')}",
    "relatedLogId:null,doneAt:null}).then(()=>{j.progress.recordActivity('task'),M(),s.default.alert('タスクにしました','「タスク」タブで期限などを設定できます。')},()=>{})}"],
  ['onPress:()=>{W()},style:[_.route', 'onPress:()=>{W().catch(()=>{})},style:[_.route'],
  ['c&&x.quickMemos.remove(c.id),M()}', 'c?x.quickMemos.remove(c.id).then(M,()=>{}):M()}'],
  // タスクの追加と保存、削除、一覧の「削除しました」と「完了にしました」
  ["w.trim()&&(o.tasks.upsert({", "w.trim()&&o.tasks.upsert({"],
  ["doneAt:'done'===P?u?.doneAt??(new Date).toISOString():null}),d.wordbank.collectFrom(w+' '+O),C())}",
    "doneAt:'done'===P?u?.doneAt??(new Date).toISOString():null}).then(()=>{d.wordbank.collectFrom(w+' '+O),C()},()=>{})}"],
  ['u&&o.tasks.remove(u.id),C()}', 'u?o.tasks.remove(u.id).then(C,()=>{}):C()}'],
  ["j.tasks.remove(e.id),Q('削除しました',()=>{j.tasks.upsert(e)})}", "j.tasks.remove(e.id).then(()=>Q('削除しました',()=>{j.tasks.upsert(e)}),()=>{})}"],
  ["doneAt:t?(new Date).toISOString():null}),t&&Q('完了にしました',()=>{j.tasks.upsert({id:e.id,status:e.status,doneAt:e.doneAt})})}",
    "doneAt:t?(new Date).toISOString():null}).then(()=>t&&Q('完了にしました',()=>{j.tasks.upsert({id:e.id,status:e.status,doneAt:e.doneAt})}),()=>{})}"],
  // 強み・目標などの保存、削除
  ['r.upsert({id:t?.id??s,...o}),i()}', 'r.upsert({id:t?.id??s,...o}).then(i,()=>{})}'],
  ['t&&r.remove(t.id),i()}', 't?r.remove(t.id).then(i,()=>{}):i()}'],
  // 相棒の名前、分類の名前
  ['w.prefs.set({buddyName:M.trim().slice(0,12)}),B(!1)}', 'w.prefs.set({buddyName:M.trim().slice(0,12)}).then(()=>B(!1),()=>{})}'],
  ['slice(0,10))}),l()}', 'slice(0,10))}).then(l,()=>{})}'],
];

// 保存の道具と色は、mobile/lib のソースをそのまま本体に入れる。アプリと Web 版で、記録を守る決まりと見た目を 1 つにする。
// 数字は、本体の中でのモジュールの番号
const FROM_SOURCE = { theme: 853, storage: 894, store: 892, data: 890, prefs: 847, credits: 878, cosmetics: 877, progress: 882, vocabdeck: 1039, wordbank: 895 };
const IMPORTS = { react: 39, '@react-native-async-storage/async-storage': 1150, './alert': 164, './date': 883, './dict': 896, './id': 893, './leveling': 881, './modules': 891 };

/** TypeScript のソースから型と注記を除き、本体のモジュールの形にする */
function compile(name) {
  const deps = [];
  const names = [];
  const code = stripTypeScriptTypes(readFileSync(join(ROOT, `mobile/lib/${name}.ts`), 'utf8'))
    .replace(/('(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*|\s+/g, (m, text) => text ?? (m.includes('\n') && !m.startsWith('/') ? '\n' : ' '))
    .replace(/^import (.+) from '(.+)';$/gm, (_, what, from) => {
      const id = IMPORTS[from] ?? FROM_SOURCE[from.slice(2)];
      if (!id) throw new Error(`${name}.ts が読む ${from} の番号が分からない`);
      deps.push(id);
      const list = from === './alert' ? '{ default: Alert }' : what.startsWith('{') ? what : `{ default: ${what} }`;
      return `const ${list} = r(d[${deps.length - 1}]);`;
    })
    .replace(/^export ((?:async )?(?:const|class|function) (\w+))/gm, (_, rest, id) => (names.push(id), rest));
  if (/^\s*(import|export)\b/m.test(code)) throw new Error(`${name}.ts に、移せない import / export がある`);
  const out = names.map((n) => `Object.defineProperty(e,'${n}',{enumerable:!0,get:()=>${n}});`).join('\n');
  return `__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0});\n${out}\n${code.trim()}\n},${FROM_SOURCE[name]},[${deps}]);`;
}

/** 本体の中で、番号 id のモジュールがある範囲 */
function moduleAt(js, id) {
  const ends = [...js.matchAll(new RegExp(`\\},${id},\\[[\\d,]*\\]\\);`, 'g'))];
  if (ends.length !== 1) throw new Error(`モジュール ${id} の終わりが ${ends.length} か所にある`);
  return [js.lastIndexOf('\n__d(function', ends[0].index) + 1, ends[0].index + ends[0][0].length];
}

/** 本体の中の、番号 id のモジュールを入れ替える */
function replaceModule(js, id, code) {
  const [start, end] = moduleAt(js, id);
  return js.slice(0, start) + code + js.slice(end);
}

/** ほかを読まないモジュールを動かして、中身を取り出す */
function run(code) {
  const out = {};
  vm.runInNewContext(code, { __d: (make) => make(null, null, null, null, null, out, []) });
  return out;
}

/** 先に表示される HTML の色を、本体の色(LOOK と theme.ts)に合わせる。相棒の絵(fill)は変えない */
const dropFonts = (html) => html.replace(/@font-face\{font-family:"(ShipporiMincho_|ZenMaruGothic_400)[^}]*\}/g, '').replace(/<link rel="preload"[^>]*(ShipporiMincho_|ZenMaruGothic_400)[^>]*>/g, '');

function recolor(html, was, now) {
  const rgba = (hex) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},1.00)`;
  html = html.replace(`--placeholderTextColor:${was.line2}`, `--placeholderTextColor:${now.hint}`); // 最初の1つが、ログの題名(大きい字)
  for (const k of Object.keys(was)) {
    html = html.replaceAll(rgba(was[k]), rgba(now[k])).replaceAll(`stroke="${was[k]}"`, `stroke="${now[k]}"`).replaceAll(`--placeholderTextColor:${was[k]}`, `--placeholderTextColor:${now[k === 'line2' ? 'muted' : k]}`);
  }
  return html.replaceAll('color:rgba(255,253,248,0.66)', 'color:rgba(255,253,248,0.90)').replaceAll('background-color:rgba(255,253,248,0.20)', 'background-color:rgba(59,48,38,0.25)')
    .replace(new RegExp(`color:${lit(rgba(now.gold))}">(?=\\d)`, 'g'), `color:${rgba(now.goldInk)}">`)
    .replace('おかえりなさい<!-- -->！', 'おかえりなさい');
}

// 画面の文。本体と、先に表示される HTML の両方で差し替える
export const TEXT = [
  ['アカウント不要 / 広告なし / 端末内保存。オフラインでも利用できます。AIはアプリ内で完結し、面倒な設定は不要です。',
    'アカウント不要 / 広告なし / 記録は端末内に保存。オフラインでも記録できます。AI の機能を使うときだけ、送る内容を見せ、選んだ場合に外部へ送ります。'],
  ['データは端末内だけに保存されます。機種変更の前に書き出して保管してください。',
    '記録は端末内に保存します。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。間が空くときや、機種変更の前に、書き出して保管してください。'],
  ['1on1の材料になる。データは端末内（オフライン）に保持します。', '1on1の材料になる。記録は端末内に保存します。'],
  ['バージョン 1.0.0', 'バージョン 1.1.2（2026-12-24）'],
  ['仕事ログ・メモ・タスク・振り返りをすべて削除します。取り消せません。',
    '仕事ログ・メモ・タスク・振り返りのほか、プロフィール、学習の進み、コインも、この端末からすべて消します。取り消せません。残したい記録は、先に書き出してください。'],
  ['仕事ログを書くと、AIが発信ネタ・テンプレ・\nプロダクトの種を自動で抽出します。', '仕事ログを書くと、発信ネタ・テンプレ・\nプロダクトの種の候補が、ここに並びます。'],
  ['をAIが抽出します。', 'を取り出します。AI に送る前に、内容を確かめられます。'],
  // 「！」を使わない(憲法 第19条)
  ['日連続！小さな', '日連続。小さな'],
  ['いいペースだね！', 'いいペースだね。'],
  ["'おつかれさま！'", "'おつかれさま'"],
  ['"おつかれさま！"', '"おつかれさま"'],
  ['」に！', '」になった'],
  ['} に！', '} になった'],
  ['日連続、達成！', '日連続、達成'],
  ['新しい称号を手に入れた！', '新しい称号を手に入れた'],
  ['やったね！', 'やったね'],
  ['※ プレビューではデモ購入です。製品版ではアプリ内課金に接続します。', '※ Web 版では購入できません。コインは、記録を続けると増えます。'],
];

// 外部の AI を止めている間(send-consent.js の AI_OFF が true)だけ重ねる文。止めていることが、押す前に分かるようにする。
// {} は、画面が入れる値(コインの数など)。使えない間は、コインの数を出さない
export const OFF = [
  ['"整える"', '"整える（停止中）"'],
  ['やること・予定を思いつくまま書いてください。自動でタスクに整理します。', 'やること・予定を、AI でタスクに分ける機能です。いまは止めています。タスクは、タスクの画面から1件ずつ追加できます。'],
  ['ログからタスク化', 'ログからタスク化（停止中）'],
  ['整理する（1コイン）', '整理する（停止中）'],
  ['今週（2コイン）', '今週（停止中）'],
  ['今月（2コイン）', '今月（停止中）'],
  ['実績候補までまとめます。1回2コイン・残り {} コイン。', '実績候補までまとめます。いまは AI の機能を止めています。'],
  ['上のボタンで、今週の振り返りをつくってみましょう。', 'AI の機能を再開したら、作れるようになります。'],
  ['生成する（2コイン）', '生成する（停止中）'],
  ['下書きを生成します。1回2コイン・残り {} コイン。', '下書きを生成します。いまは AI の機能を止めています。'],
  ['分析する（2コイン）', '分析する（停止中）'],
  ['分析し直す（2コイン）', '分析し直す（停止中）'],
  ['記録が増えるほど深まります。1回2コイン・残り {} コイン。', 'いまは AI の機能を止めています。'],
  ['ログを選んで変換する', 'ログを選んで変換する（停止中）'],
  ['仕事の言葉がそのまま教材になります（1回 {} コイン）。', 'いまは AI の機能を止めています。'],
  ['変換するログを選んでください（{}コイン）。', '変換するログを選んでください。いまは AI の機能を止めています。'],
  ['提案を生成（{}コイン・残{}）', '提案を生成（停止中）'],
  ['提案を作り直す（{}コイン）', '提案を作り直す（停止中）'],
  ['"再分析する"', '"再分析する（AI は停止中）"'],
  ['資産化ポイントを分析する', 'この端末の中で簡単に分析する'],
  ['を取り出します。AI に送る前に、内容を確かめられます。', 'を、この端末の中で簡単に取り出します。'],
  ['AIで職務経歴書に変換する', 'AIで職務経歴書に変換する（停止中）'],
  ['AIでの生成は内容により ', 'いまは AI の機能を止めています。コインは、きせかえに使えます。AI を再開したときの目安は '],
  ['まずは気になる機能を試してみてください。', 'きせかえに使えます。'],
  ['AIによる生成にコインを使います', 'きせかえに使えます。AI の機能は停止中'],
  ['AI の機能を使うときだけ、送る内容を見せ、選んだ場合に外部へ送ります。', 'AI の機能はいま止めていて、書いた内容を外部へ送りません。'],
];

// 止めている間だけの、見た目の差し替え。押せるときと同じ濃さのままだと、使えるように見える
export const OFF_CODE = [
  { why: '「（停止中）」で終わるボタンは、塗りを弱める(文字と塗りのコントラストは 5.4:1)。入力がないときの薄さも重ねない。幅が足りないときは「停止中」の途中で折らない',
    from: "style:({pressed:e})=>[h.btn,'primary'===n&&h.btnPrimary,'ghost'===n&&h.btnGhost,'danger'===n&&h.btnDanger,e&&h.pressed,o&&h.btnDisabled],children:(0,b.jsx)(s.default,{style:[h.btnLabel,'ghost'===n&&{color:f.colors.text2}",
    to: "style:({pressed:p})=>[h.btn,'primary'===n&&h.btnPrimary,'ghost'===n&&h.btnGhost,'danger'===n&&h.btnDanger,p&&h.pressed,o&&h.btnDisabled,/（停止中）$/.test(e)&&{backgroundColor:f.colors.surface2,borderWidth:0,opacity:p?.6:1}],children:(0,b.jsx)(s.default,{style:[h.btnLabel,('ghost'===n||/（停止中）$/.test(e))&&{color:f.colors.text2,wordBreak:'keep-all'}" },
  { why: 'メモの「整える」の印と文字',
    from: `{name:"feather",size:15,color:T.primary}),(0,I.jsx)(u.default,{style:[b.type.label,{color:T.primary}]`, to: `{name:"feather",size:15,color:T.text2}),(0,I.jsx)(u.default,{style:[b.type.label,{color:T.text2}]` },
  { why: 'タスクの画面の入口',
    from: `{borderColor:e.primary}],children:[(0,z.jsx)(t.Feather,{name:"zap",size:16,color:e.primary}),(0,z.jsxs)(c.default,{style:{flex:1},children:[(0,z.jsx)(a.default,{style:[R.aiBtnText,{color:e.primary}]`,
    to: `{borderColor:e.line2}],children:[(0,z.jsx)(t.Feather,{name:"zap",size:16,color:e.text2}),(0,z.jsxs)(c.default,{style:{flex:1},children:[(0,z.jsx)(a.default,{style:[R.aiBtnText,{color:e.text2}]` },
  { why: 'まとめて追加の「残り … コイン」',
    from: `(0,k.jsxs)(u.default,{style:[h.type.muted,{textAlign:'center'}],children:["残り ",v," コイン"]})`, to: 'null' },
];
// 先に表示される HTML のボタン。塗り(r-nzke2x)・白い文字(r-jwli3a)・薄さ(r-12c3ph5)の指定を外し、上と同じ色にする
const paleButtons = (html) => html.replace(/class="([^"]*)"><div dir="auto" class="([^"]*)"(?: style="[^"]*")?>([^<]*（停止中）)<\/div>/g, (_, box, label, text) =>
  `class="${box.replace(/ r-(nzke2x|12c3ph5)\b/g, '')}" style="background-color:#F3EBDD;border-width:0"><div dir="auto" class="${label.replace(/ r-jwli3a\b/, '')}" style="color:#6B5D4A;word-break:keep-all">${text}</div>`);

const md5 = (s) => createHash('md5').update(s).digest('hex');
// 本体の日本語は \uXXXX の形で入っている
const esc = (s) => s.replace(/[\u0080-\uffff]/g, (c) => (c < '\u0100' ? `\\x${c.charCodeAt(0).toString(16)}` : `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 27 });

function swap(source, from, to, name) {
  const n = from instanceof RegExp ? [...source.matchAll(from)].length : source.split(from).length - 1;
  if (n !== 1) throw new Error(`差し替えの相手が ${n} か所にある(1 か所のはず): ${name}`);
  return from instanceof RegExp ? source.replace(from, to) : source.replace(from, () => to);
}

// {} のある文の探し方。本体では「", 値 ,"」か「${値}」、HTML では <!-- --> にはさまれた値になっている
const lit = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const inJs = (s) => new RegExp(s.split('{}').map((x) => lit(esc(x))).join('(?:",[\\w.$]+,"|\\$\\{[\\w.$]+\\})'), 'g');
const inHtml = (s) => new RegExp(s.split('{}').map(lit).join('<!-- -->[^<]*<!-- -->'), 'g');

/** いま公開する版で、外部の AI を止めているか */
export const aiIsOff = () => /\bAI_OFF = true;/.test(readFileSync(join(ROOT, GATE), 'utf8'));

/** 公開する daily-app/ のうち、台本が作るファイル(パス → 中身)と、置いてはいけない古い本体の一覧 */
export function build(aiOff = aiIsOff()) {
  const texts = aiOff ? TEXT.concat(OFF) : TEXT;
  const files = git('ls-tree', '-r', '--name-only', BASE, '--', 'daily-app').trim().split('\n');
  let js = git('show', `${BASE}:${JS_DIR}${PUBLISHED[0]}`);
  const was = run(js.slice(...moduleAt(js, FROM_SOURCE.theme))).colors;
  const now = run(compile('theme')).colors;
  for (const p of CODE.concat(LOOK)) js = swap(js, p.from instanceof RegExp ? p.from : esc(p.from), esc(p.to), p.why);
  for (const [from, to] of AFTER_SAVE) js = swap(js, esc(from), esc(to), from);
  for (const name of Object.keys(FROM_SOURCE)) js = replaceModule(js, FROM_SOURCE[name], esc(compile(name)));
  for (const [from, to] of texts) js = swap(js, from.includes('{}') ? inJs(from) : esc(from).replace(/\n/g, '\\n'), esc(to).replace(/\n/g, '\\n'), from);
  if (aiOff) for (const p of OFF_CODE) js = swap(js, esc(p.from), esc(p.to), p.why);
  const entry = `entry-${md5(js)}.js`;
  const gate = `/bridge-lp/${GATE}?v=${md5(readFileSync(join(ROOT, GATE))).slice(0, 8)}`;
  const out = new Map([[JS_DIR + entry, js]]);
  for (const name of PUBLISHED) {
    out.set(JS_DIR + name, `/* 端末に残った古いページから呼ばれたときの入口。送る前の確認が入った、いまの版を読み込む。
   消すと、古いページを開いた人の画面が動かなくなる(mobile/scripts/patch-web-build.mjs が作る) */
globalThis.__EXPO_ROUTER_HYDRATE__ = false;
['${gate}', '/bridge-lp/${JS_DIR}${entry}'].forEach(function (src) {
  var s = document.createElement('script');
  s.src = src;
  s.async = false;
  document.head.appendChild(s);
});
`);
  }
  for (const path of files.filter((f) => f.endsWith('.html'))) {
    let html = git('show', `${BASE}:${path}`);
    // 書き出したときの日付のまま先に描かれた画面と食い違い、例外が出ていた。端末の側で描き直す
    html = swap(html, '<script type="module">globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>', '', path);
    html = swap(html, `<script src="/bridge-lp/${JS_DIR}${PUBLISHED[0]}" defer></script>`, `<script src="${gate}"></script>\n<script src="/bridge-lp/${JS_DIR}${entry}" defer></script>`, path);
    for (const [from, to] of texts) html = from.includes('{}') ? html.replace(inHtml(from), to) : html.split(from).join(to);
    if (aiOff) html = paleButtons(html);
    html = dropFonts(recolor(html, was, now));
    out.set(path, html);
  }
  // 既知の接続情報の登録は、行の指紋で縛ってある。本体の名前が変わったら、道だけ合わせる(指紋は変えない)
  const known = 'scripts/check-secrets.config.json';
  out.set(known, readFileSync(join(ROOT, known), 'utf8').replace(/entry-[0-9a-f]{32}\.js/g, entry));
  const stale = readdirSync(join(ROOT, JS_DIR)).filter((f) => !out.has(JS_DIR + f)).map((f) => JS_DIR + f);
  return { out, stale, entry };
}

/** いまの daily-app/ と台本の結果の食い違い */
export function differences({ out, stale } = build()) {
  const bad = [...out].filter(([p, s]) => !existsSync(join(ROOT, p)) || readFileSync(join(ROOT, p), 'utf8') !== s).map(([p]) => `中身が台本とちがう: ${p}`);
  return bad.concat(stale.map((p) => `台本にない本体が残っている: ${p}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const made = build();
  if (process.argv.includes('--write')) {
    for (const [p, s] of made.out) writeFileSync(join(ROOT, p), s);
    for (const p of made.stale) rmSync(join(ROOT, p));
  }
  const bad = differences(process.argv.includes('--write') ? undefined : made);
  console.log(bad.length ? bad.join('\n') : `daily-app/ は台本どおり(本体 ${made.entry}、${made.out.size} ファイル)`);
  process.exitCode = bad.length ? 1 : 0;
}
