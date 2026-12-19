/* ================================================================
   配信対象の判定(許可リスト)。定義は scripts/pages-publish.json の1か所。
   使う側: prepare-pages.mjs(配信物を作る)・check-site.mjs(未分類と、配信しないファイルへの参照を落とす)・テスト。
     top     … リポジトリ直下の各エントリ(ディレクトリ・ファイル)を "publish" か "private" に必ず分類する。
               未分類があれば prepare-pages も check-site も失敗する(足した人に判断を強制する)。
     exclude … publish の中でも配信しない下位パス(glob)。
     keep    … exclude より優先して残すパス(glob)。公開ページが実際に読んでいるものだけを、理由つきで。
     require … 配信物に必ず入っていなければならないパス(落としたら失敗)。
   glob: 星2つは階層をまたぐ、星1つは1階層の中、「星2つ+スラッシュ」は0階層以上。パスは常に `/` 区切り。
   ================================================================ */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

export const CONFIG_NAME = 'scripts/pages-publish.json';

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else re += /[.+?^${}()|[\]\\]/.test(c) ? '\\' + c : c;
  }
  return new RegExp('^' + re + '$');
}

/** 設定を読み、判定器を返す。config を渡せばファイルを読まない(テスト用) */
export function loadPublishRules(repo, config) {
  const cfg = config ?? JSON.parse(readFileSync(join(repo, ...CONFIG_NAME.split('/')), 'utf8'));
  const errors = [];
  const top = cfg.top ?? {};
  for (const [name, v] of Object.entries(top)) {
    if (v !== 'publish' && v !== 'private') errors.push(`${CONFIG_NAME}: top["${name}"] は "publish" か "private"(いまは ${JSON.stringify(v)})`);
    if (name.includes('/')) errors.push(`${CONFIG_NAME}: top のキーは直下の名前だけ("${name}")。下位パスは exclude に書く`);
  }
  const pats = (list, label) => (list ?? []).map((e) => {
    const pattern = typeof e === 'string' ? e : e?.pattern;
    if (!pattern) { errors.push(`${CONFIG_NAME}: ${label} に pattern のない項目がある → ${JSON.stringify(e)}`); return null; }
    if (label === 'keep' && !e.reason) errors.push(`${CONFIG_NAME}: keep "${pattern}" に reason がない(残す理由を書く)`);
    return { pattern, re: globToRegExp(pattern) };
  }).filter(Boolean);
  const exclude = pats(cfg.exclude, 'exclude');
  const keep = pats(cfg.keep, 'keep');
  const topOf = (p) => p.split('/')[0];
  /** 'publish' | 'private'(top が private) | 'excluded'(exclude に当たる) | 'unclassified' */
  const statusOf = (p) => {
    const t = top[topOf(p)];
    if (t === undefined) return 'unclassified';
    if (t !== 'publish') return 'private';
    if (keep.some((k) => k.re.test(p))) return 'publish';
    if (exclude.some((x) => x.re.test(p))) return 'excluded';
    return 'publish';
  };
  return { config: cfg, errors, top, statusOf, isPublished: (p) => statusOf(p) === 'publish', require: cfg.require ?? [] };
}

/** パスの一覧を分類する。errors が空でなければ配信物を作ってはいけない */
export function classify(paths, rules) {
  const publish = [], dropped = [], unclassified = new Set();
  for (const p of paths) {
    const s = rules.statusOf(p);
    if (s === 'publish') publish.push(p);
    else if (s === 'unclassified') unclassified.add(p.split('/')[0]);
    else dropped.push(p);
  }
  const errors = [...rules.errors];
  for (const name of [...unclassified].sort()) {
    errors.push(`${CONFIG_NAME}: 直下の "${name}" が未分類。top に "publish"(bridge-med.jp で誰でも読める)か "private"(配信しない)を書く`);
  }
  const have = new Set(publish);
  for (const r of rules.require) if (!have.has(r)) errors.push(`${CONFIG_NAME}: 必須の "${r}" が配信物に入らない(top か exclude を見直す)`);
  const tops = new Set(paths.map((p) => p.split('/')[0]));
  for (const name of Object.keys(rules.top)) if (!tops.has(name)) errors.push(`${CONFIG_NAME}: top の "${name}" はリポジトリに無い(消したなら、ここからも消す)`);
  return { publish, dropped, errors };
}

/** git の管理下のパス(作業ツリーに実在するもの)。others=true なら未追跡(ignore を除く)も含める */
export function listRepoPaths(repo, { others = false } = {}) {
  const args = ['ls-files', '-z', ...(others ? ['--cached', '--others', '--exclude-standard'] : [])];
  // 作業ツリーで消したファイル(まだ index に残っているもの)は数えない
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0')
    .filter((p) => p && existsSync(join(repo, ...p.split('/'))));
}
