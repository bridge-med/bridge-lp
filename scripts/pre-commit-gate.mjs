#!/usr/bin/env node
/* ================================================================
   出荷ゲート。PreToolUse hook(matcher: Bash)から呼ばれる。
   stdinのJSONからコマンドを読み、履歴を作る・外へ出す git の操作
   (commit / merge / cherry-pick / push)を含むときだけ check-site.mjs を走らせる。
   違反があれば終了コード2でブロックし、違反一覧をstderrに返す(憲法第34条・第9条4号の機械化)。
   check-site は秘密情報の検査(check-secrets)と配信対象の検査を含む。
   2026-12-05: merge / cherry-pick / push を足した(commit を通らずに履歴へ入る経路・外へ出る直前の網)。
     - 検査をしないもの: --abort / --quit / --skip / --dry-run / --help、git stash push、git merge-base など別のコマンド
     - push は加えて、master / main への直接の push と強制の push を止める
       (.claude/settings.json の permissions.deny は文字の形しか見られず、「いま master にいて引数なしで push」を拾えないため)
   単体テスト: echo '{"tool_input":{"command":"git commit"}}' | node scripts/pre-commit-gate.mjs
              node --test scripts/tests/pre-commit-gate.test.mjs
   ================================================================ */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

const GATED = new Set(['commit', 'merge', 'cherry-pick', 'push']);
const WITH_ARG = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']);
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'then', 'do', 'else', '{', '(', '!']);
const NO_CHECK = new Set(['--abort', '--quit', '--skip', '--dry-run', '--help', '-h']);

/** コマンド文字列の中の git の操作を取り出す。[{ sub, args }] */
export function gitOps(command) {
  const ops = [];
  // 文として実行されない所を先に除く(ここを読むと、ファイルへ書き出す本文やコミットの文面の中の「git push …」で止めてしまう):
  //   ヒアドキュメントの本文は捨てる。空白や区切りを含む引用は1語の印(_Q_)に置き換える。1語だけの引用("master" など)は中身を残す
  const noHeredoc = String(command)
    .replace(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2(?=\s|\)|$)/g, ' ');
  // シェルに渡す文字列(bash -c "…" / sh -c '…' / eval "…")は、中身も文として読む(引用の中に push を隠す書き方を拾う)
  for (const m of noHeredoc.matchAll(/(?:^|[\s;&|(])(?:(?:\S*\/)?(?:ba|z|da)?sh\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*c|eval)\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/g)) {
    ops.push(...gitOps((m[1] ?? m[2] ?? '').replace(/\\(["\\$`])/g, '$1')));
  }
  const text = noHeredoc
    .replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (m, a, b) => { const v = a ?? b ?? ''; return /^[\w./:+@=-]*$/.test(v) ? v : ' _Q_ '; });
  // 区切り(&& || ; | 改行 $( ` ( )で文に分ける
  for (const seg of text.split(/&&|\|\||[;|\n`]|\$\(|\(/)) {
    const tok = seg.trim().split(/\s+/).filter(Boolean);
    let i = 0;
    while (i < tok.length && (WRAPPERS.has(tok[i]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tok[i]))) i++;
    if (i >= tok.length || !/^(?:.*\/)?git$/.test(tok[i])) continue;
    i++;
    while (i < tok.length && tok[i].startsWith('-')) i += WITH_ARG.has(tok[i]) ? 2 : 1;
    if (i < tok.length) ops.push({ sub: tok[i], args: tok.slice(i + 1).map((t) => t.replace(/^["']|["')]+$/g, '')) });
  }
  return ops;
}

/** push の行き先と形だけで決まる禁止。止める理由を返す(通すなら null)。branch は引数なしの push のときの今の枝 */
export function pushBlock(args, branch = '') {
  const flags = args.filter((a) => a.startsWith('-'));
  const rest = args.filter((a) => !a.startsWith('-'));
  if (flags.some((f) => f === '-f' || f.startsWith('--force') || f === '--mirror' || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(f))) return '強制の push(--force / -f / --force-with-lease / --mirror)';
  const refspecs = rest.slice(1); // rest[0] はリモート名
  if (refspecs.some((r) => r.startsWith('+'))) return '強制の push(+refspec)';
  const isMain = (name) => /^(?:refs\/heads\/)?(?:master|main)$/.test(name);
  for (const r of refspecs) {
    const dst = r.includes(':') ? r.split(':').pop() : r;
    if (isMain(dst) || (dst === 'HEAD' && isMain(branch))) return 'master / main への直接の push(PR を通す)';
  }
  if (!refspecs.length && !flags.includes('--tags') && !flags.includes('--delete') && !flags.includes('-d') && isMain(branch)) return 'master / main にいる状態での push(枝を切って PR を通す)';
  return null;
}

/** このコマンドで何をするか。{ check: 機械検査を走らせるか, block: 検査の前に止める理由 | null } */
export function decideGate(command, branch = '') {
  let check = false, block = null;
  for (const { sub, args } of gitOps(command)) {
    if (!GATED.has(sub) || args.some((a) => NO_CHECK.has(a))) continue;
    if (sub === 'push' && args.includes('-n')) continue; // push -n は --dry-run
    check = true;
    if (sub === 'push') block = block || pushBlock(args, branch);
  }
  // 前からの広い網(commit だけ): xargs や bash -c の中など、上の読み方で拾えない書き方
  if (!check && /\bgit\b[^|;&<>]*(?<![\w-])commit(?![\w-])/.test(String(command))) check = true; // pre-commit-gate.mjs のような名前の一部は数えない
  return { check, block };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  let command = '';
  try { command = JSON.parse(input)?.tool_input?.command ?? ''; } catch { /* JSONでなければ対象外 */ }

  let branch = '';
  if (/\bpush\b/.test(command)) {
    const b = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo, encoding: 'utf8' });
    branch = b.status === 0 ? b.stdout.trim() : '';
  }
  const { check, block } = decideGate(command, branch);
  if (block) {
    process.stderr.write(`出荷ゲート: ${block} をブロックした。\n必要なら社長が自分の端末で行う(Claude Code からは行わない)。\n`);
    process.exit(2);
  }
  if (!check) process.exit(0);

  const result = spawnSync('node', [join(repo, 'scripts', 'check-site.mjs')], { cwd: repo, encoding: 'utf8', timeout: 60_000 });
  if (result.status === 0) process.exit(0);

  process.stderr.write(
    '出荷ゲート: check-site.mjs が失敗したため、この git の操作(commit / merge / cherry-pick / push)をブロックした。\n' +
    '違反を直すか、直せない事情があれば scripts/check-site.allowlist.json に理由付きで登録すること。\n' +
    '秘密情報の検出は値を表示しない。既知のものだけ scripts/check-secrets.config.json に値なしで登録する。\n\n' +
    (result.stdout || '') + (result.stderr || '')
  );
  process.exit(2);
}
