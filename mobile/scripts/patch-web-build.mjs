#!/usr/bin/env node
// 公開中の daily-app/ を、元の書き出し(v1.1.0、コミット cfb5d5cf)と下の差し替えから作る。
//   node mobile/scripts/patch-web-build.mjs           いまの daily-app/ が、この台本どおりか確かめる(ちがえば終了コード 1)
//   node mobile/scripts/patch-web-build.mjs --write   作り直す
// 本体は 3MB の圧縮済みファイルで、差分を目で読めない。直した所は全部ここに、読める形で残す。
// 元のソースはコミット f8d4c4b5 の mobile/(master の mobile/ は 1.0.0 で、これより古い)。
// ソースに同じ直しが入り、書き出し直したものを公開するようになったら、この台本は消す。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'cfb5d5cf';
const JS_DIR = 'daily-app/_expo/static/js/web/';
const GATE = 'daily-app/send-consent.js';
// 公開したことのある本体の名前。端末に残った古いページがこの名前を呼ぶので、消さずに入口を置く
const PUBLISHED = ['entry-97f148486a945cd57083872e61e32de8.js'];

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
];

// 画面の文。本体と、先に表示される HTML の両方で差し替える
export const TEXT = [
  ['アカウント不要 / 広告なし / 端末内保存。オフラインでも利用できます。AIはアプリ内で完結し、面倒な設定は不要です。',
    'アカウント不要 / 広告なし / 記録は端末内に保存。オフラインでも記録できます。AI の機能を使うときだけ、送る内容を見せ、選んだ場合に外部へ送ります。'],
  ['データは端末内だけに保存されます。機種変更の前に書き出して保管してください。',
    '記録は端末内に保存します。機種変更や、ブラウザのデータを消す前に、書き出して保管してください。'],
  ['1on1の材料になる。データは端末内（オフライン）に保持します。', '1on1の材料になる。記録は端末内に保存します。'],
  ['バージョン 1.0.0', 'バージョン 1.1.1（2026-12-23）'],
  ['仕事ログ・メモ・タスク・振り返りをすべて削除します。取り消せません。',
    '仕事ログ・メモ・タスク・振り返りのほか、プロフィール、学習の進み、コインも、この端末からすべて消します。取り消せません。残したい記録は、先に書き出してください。'],
  ['仕事ログを書くと、AIが発信ネタ・テンプレ・\nプロダクトの種を自動で抽出します。', '仕事ログを書くと、発信ネタ・テンプレ・\nプロダクトの種の候補が、ここに並びます。'],
  ['をAIが抽出します。', 'を取り出します。AI に送る前に、内容を確かめられます。'],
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
  for (const p of CODE) js = swap(js, p.from instanceof RegExp ? p.from : esc(p.from), esc(p.to), p.why);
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
