#!/usr/bin/env node
/* ================================================================
   秘密情報と業務ファイルの混入の検査。依存なし。
   git の管理下(と、未追跡で ignore されていないもの)を走査し、次を落とす:
     - 秘密鍵ブロック、各社の鍵の形(Anthropic・OpenAI・AWS・GitHub・Slack・Stripe・Google)、JWT、Supabase の鍵
     - password / secret / token / api_key への長い文字列の代入
     - Supabase の URL と鍵が同じファイルにある組
     - 業務ファイルの形(.xlsx .csv .docx .pdf .sqlite など)と、鍵ファイルの形(.pem .p12 .env など)
   検出しても **値は表示しない**。出すのはパス・行番号・種類・行のハッシュだけ。
   既知の検出は scripts/check-secrets.config.json に、値なしで登録する:
     allow         … { path, hash, kind, reason }。hash は「その行(前後の空白を除く)の SHA-256 の先頭16桁」
     businessFiles … 置いてよい業務ファイルの glob({ pattern, reason })
   check-site.mjs から呼ばれる(=コミット時の hook と CI の両方)。単体でも走る:
     node scripts/check-secrets.mjs            終了コード 0=合格 / 1=検出あり
     node scripts/check-secrets.mjs --hashes   検出を allow に書ける形(値なし)で出す
   ================================================================ */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { globToRegExp, listRepoPaths } from './pages-publish.mjs';

export const SECRETS_CONFIG = 'scripts/check-secrets.config.json';

/* 行の中の鍵の形。kind は報告と allow の照合に使う */
const LINE_RULES = [
  ['private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{16,}/g],
  ['openai-key', /\bsk-(?:proj-)?[A-Za-z0-9]{32,}\b/g],
  ['aws-access-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ['slack-token', /\bxox[abeprs]-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]{16,}/g],
  ['stripe-key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|\bwhsec_[A-Za-z0-9]{24,}/g],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g],
  ['supabase-key', /\bsb_(?:publishable|secret)_[A-Za-z0-9_-]{16,}/g],
];
/* 名前 → 長い文字列。`name = '…'`・`name: "…"`・`clean(process.env.NAME) || '…'`・minify 後の `name:f(x)||"…"` を拾う */
const ASSIGN = /(?:password|passwd|secret|token|api[_-]?key)[A-Za-z0-9_]{0,24}["']?(?:\s*[:=]\s*(?:[A-Za-z_$][\w$.]*\([^()'"`\n]{0,80}\)\s*(?:\|\||\?\?)\s*)?|\)\s*(?:\|\||\?\?)\s*)["'`]([^"'`\s]{20,})["'`]/gi;
/* 引用符のない代入(.env・.npmrc・yml の形): NAME=値 / _authToken=値 */
const ASSIGN_BARE = /(?:^|[\s;])(?:export\s+)?[\w.\/:-]*(?:password|passwd|secret|token|api[_-]?key)\w*\s*[:=]\s*([^\s'"`#,;]{20,})\s*(?:#.*)?$/gi;
const SUPABASE_URL = /https:\/\/[a-z0-9]{16,}\.supabase\.(?:co|in)\b/g;

/* 代入の右辺が「鍵らしい」か。文・パス・URL・置き場所の名前・プレースホルダは外す */
export function looksSecret(v) {
  if (!/^[A-Za-z0-9+/=_.\-]{20,}$/.test(v)) return false;          // 記号・和文・空白・パス区切り以外の混ざりは鍵でない
  if (!/[0-9]/.test(v) || !/[A-Za-z]/.test(v)) return false;        // 数字と英字の両方
  if (/^(?:x+|your|example|sample|dummy|changeme|placeholder)/i.test(v) || /(?:example|placeholder|your[_-]|xxxx)/i.test(v)) return false;
  if (/^[a-z]+(?:[-_.][a-z0-9]+)+$/.test(v) && !/[0-9][a-z]+[0-9]|[a-z][0-9]+[a-z]+[0-9]/.test(v)) return false; // kebab/snake の名前(storage のキー名など)
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((r) => r.test(v)).length;
  const uniq = new Set(v).size;
  return uniq >= 12 && (classes >= 3 || /^[0-9a-f]{32,}$/i.test(v) || uniq >= 16);
}

const BINARY_EXT = /\.(?:png|jpe?g|webp|gif|ico|svg|mp4|webm|mov|mp3|wav|ogg|ttf|otf|woff2?|glb|gltf|bin|zip|gz|7z|tar|pdf|xlsx?|xlsm|docx?|pptx?|sqlite3?|db)$/i;
const BUSINESS_EXT = /\.(?:xlsx?|xlsm|xlsb|csv|tsv|docx?|pptx?|pdf|sqlite3?|db|mdb|accdb|zip|7z|rar|tar|gz|tgz|bak|dump|sql\.gz)$/i;
const KEYFILE = /(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$)[^/]*)?|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]*\.(?:pem|key|p12|pfx|jks|keystore|ppk)|credentials\.json|service-account[^/]*\.json|\.netrc)$/i;

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

export function loadSecretsConfig(repo) {
  const p = join(repo, ...SECRETS_CONFIG.split('/'));
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
}

/** 1ファイルの文字列を調べる。返すのは { line, kind, hash } だけ(値は持ち出さない) */
export function scanText(text) {
  const found = [];
  const lines = text.split('\n');
  const keyLines = [];
  lines.forEach((raw, i) => {
    const hash = sha(raw.trim());
    const kinds = new Set();
    for (const [kind, re] of LINE_RULES) { re.lastIndex = 0; if (re.test(raw)) kinds.add(kind); }
    ASSIGN.lastIndex = 0;
    for (let m; (m = ASSIGN.exec(raw));) if (looksSecret(m[1])) { kinds.add('assigned-secret'); break; }
    ASSIGN_BARE.lastIndex = 0;
    for (let m; (m = ASSIGN_BARE.exec(raw));) if (looksSecret(m[1])) { kinds.add('assigned-secret'); break; }
    if (kinds.has('jwt') || kinds.has('supabase-key')) keyLines.push(i);
    for (const kind of kinds) found.push({ line: i + 1, kind, hash });
  });
  if (keyLines.length) {
    lines.forEach((raw, i) => {
      SUPABASE_URL.lastIndex = 0;
      if (SUPABASE_URL.test(raw)) found.push({ line: i + 1, kind: 'supabase-url-with-key', hash: sha(raw.trim()) });
    });
  }
  return found;
}

/** リポジトリを調べる。violations は表示用の文字列(値なし)、findings は allow に当たらなかった検出 */
export function checkSecrets(repo, { paths, config } = {}) {
  const cfg = config ?? loadSecretsConfig(repo);
  const list = paths ?? listRepoPaths(repo, { others: true });
  const violations = [], findings = [];
  const allow = new Map();
  for (const e of cfg.allow ?? []) {
    if (!e.path || !e.hash || !e.kind || !e.reason) { violations.push(`${SECRETS_CONFIG}: allow に path/hash/kind/reason が揃っていない項目がある(path=${e.path ?? '?'})`); continue; }
    allow.set(`${e.path}\n${e.kind}\n${e.hash}`, { ...e, used: false });
  }
  const business = (cfg.businessFiles ?? []).map((e) => {
    if (!e.pattern || !e.reason) { violations.push(`${SECRETS_CONFIG}: businessFiles に pattern/reason が揃っていない項目がある`); return null; }
    return globToRegExp(e.pattern);
  }).filter(Boolean);

  for (const p of list) {
    if (p === SECRETS_CONFIG) continue;
    const okFile = business.some((re) => re.test(p));
    if (KEYFILE.test(p) && !okFile) { findings.push({ path: p, line: 0, kind: 'key-file' }); violations.push(`${p}: 鍵・認証情報のファイルの形(key-file)。リポジトリに置かない`); }
    else if (BUSINESS_EXT.test(p) && !okFile) { findings.push({ path: p, line: 0, kind: 'business-file' }); violations.push(`${p}: 業務ファイルの形(business-file)。正当なら ${SECRETS_CONFIG} の businessFiles に理由付きで`); }
    if (BINARY_EXT.test(p)) continue;
    const abs = join(repo, ...p.split('/'));
    let text;
    try { if (!statSync(abs).isFile()) continue; text = readFileSync(abs, 'utf8'); } catch { continue; } // 消した直後・リンクなど
    if (text.slice(0, 4096).includes('\u0000')) continue; // バイナリ
    for (const f of scanText(text)) {
      const hit = allow.get(`${p}\n${f.kind}\n${f.hash}`);
      if (hit) { hit.used = true; continue; }
      findings.push({ path: p, ...f });
      violations.push(`${p}:${f.line} 秘密情報の形(${f.kind})。値は表示しない。消すか、既知なら ${SECRETS_CONFIG} の allow に {path, kind, hash:"${f.hash}", reason} を`);
    }
  }
  const unused = [...allow.values()].filter((e) => !e.used).map((e) => `${e.path} (${e.kind})`);
  return { violations, findings, unused, scanned: list.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  const r = checkSecrets(repo);
  if (process.argv.includes('--hashes')) {
    console.log(JSON.stringify(r.findings.filter((f) => f.line).map((f) => ({ path: f.path, kind: f.kind, hash: f.hash, reason: '' })), null, 2));
    process.exit(0);
  }
  for (const u of r.unused) console.log(`note: allow の未使用項目(解消済みなら削除する): ${u}`);
  if (r.violations.length) {
    console.error(`NG — 秘密情報・業務ファイルの検出 ${r.violations.length} 件(値は表示しない)`);
    for (const v of r.violations) console.error('  ' + v);
    process.exit(1);
  }
  console.log(`OK — ${r.scanned} ファイルを走査。秘密情報・業務ファイルの検出なし`);
}
