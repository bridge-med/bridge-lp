/* medical-kb 共通ユーティリティ。依存パッケージなし(Node 22+) */
import { readFileSync, writeFileSync, mkdirSync, existsSync, createReadStream } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import * as zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { inflateRawSync } = zlib;
/* zlib.crc32 は Node 22.2 から。それより前の 22 系でも動くよう、無ければ表で計算する */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = zlib.crc32 ?? ((b) => { let c = 0xffffffff; for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; });

export const KB_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function saveJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function sha256File(path) {
  const h = createHash('sha256');
  h.update(readFileSync(path));
  return h.digest('hex');
}

/* ダウンロードは curl に委譲する。
   理由: この環境群では外向きHTTPSがプロキシ(HTTPS_PROXY)経由であり、
   curl は HTTPS_PROXY と CA バンドル環境変数を素直に読むため。
   Node組み込みfetchはNode 22時点で環境変数プロキシを読まない。 */
export function download(url, destPath, { timeoutSec = 120 } = {}) {
  mkdirSync(dirname(destPath), { recursive: true });
  execFileSync('curl', [
    '-sS', '--fail', '--location',
    '--retry', '3', '--retry-delay', '2',
    '--max-time', String(timeoutSec),
    '-A', 'bridge-medical-kb/0.1 (research; contact via repo)',
    '-o', destPath,
    url,
  ], { stdio: ['ignore', 'inherit', 'inherit'] });
  return sha256File(destPath);
}

export function nowIso() {
  return new Date().toISOString();
}

/* ZIP を destDir へ展開する(外部の unzip を使わない)。
   理由: 配布元によってファイル名の符号が違う。支払基金の電子点数表は 7-31 の版が UTF-8(フラグ 0x800 付き)、
   12-01 の版が cp932(フラグなし)で、unzip は環境(ロケール・版)によって前者を #Uxxxx に、後者を化けた名前にする。
   名前の符号: フラグ 0x800 → UTF-8 / Info-ZIP の Unicode Path 拡張(0x7075)→ UTF-8 / それ以外 → cp932。
   cp932 として読めない名前・外を指す名前・暗号化・未対応の圧縮方式・ZIP64 は例外で止める(推測で展開しない)。
   展開したファイルの相対パスの配列を返す。 */
export function extractZip(zipPath, destDir) {
  const buf = readFileSync(zipPath);
  const entries = readZipEntries(buf);
  const root = resolve(destDir);
  const out = [];
  for (const e of entries) {
    const target = resolve(root, e.name);
    if (target !== root && !target.startsWith(root + sep)) throw new Error(`ZIP の中に外を指す名前: ${e.name}`);
    if (e.isDir) { mkdirSync(target, { recursive: true }); continue; }
    const data = readZipData(buf, e);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
    out.push(e.name);
  }
  return out;
}

const SJIS = new TextDecoder('shift_jis', { fatal: true });
const UTF8 = new TextDecoder('utf-8', { fatal: true });

/* 中央ディレクトリを読み、{ name, isDir, method, flags, compSize, size, crc, localOffset } の配列を返す */
export function readZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP の終端レコードが見つからない');
  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new Error('ZIP64 は未対応');
  const entries = [];
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP の中央ディレクトリが壊れている');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const rawName = buf.subarray(p + 46, p + 46 + nameLen);
    const extra = buf.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (flags & 0x1) throw new Error('暗号化された ZIP は未対応');
    if (compSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) throw new Error('ZIP64 は未対応');
    let name = unicodePathExtra(extra, rawName);
    if (name == null) {
      try { name = (flags & 0x800 ? UTF8 : SJIS).decode(rawName); }
      catch { throw new Error(`ZIP の中の名前が ${flags & 0x800 ? 'UTF-8' : 'cp932'} として読めない: ${rawName.toString('hex')}`); }
    }
    name = name.replace(/\\/g, '/');
    entries.push({ name, isDir: name.endsWith('/'), method, flags, compSize, size, crc, localOffset });
  }
  return entries;
}

/* Info-ZIP Unicode Path Extra Field(0x7075)。元の名前の CRC が合うときだけ使う */
function unicodePathExtra(extra, rawName) {
  for (let i = 0; i + 4 <= extra.length;) {
    const id = extra.readUInt16LE(i), len = extra.readUInt16LE(i + 2);
    if (id === 0x7075 && len >= 5 && extra[i + 4] === 1 && extra.readUInt32LE(i + 5) === crc32(rawName)) {
      return UTF8.decode(extra.subarray(i + 9, i + 4 + len));
    }
    i += 4 + len;
  }
  return null;
}

function readZipData(buf, e) {
  const lh = e.localOffset;
  if (buf.readUInt32LE(lh) !== 0x04034b50) throw new Error(`ZIP のローカルヘッダが壊れている: ${e.name}`);
  const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28);
  const comp = buf.subarray(start, start + e.compSize);
  let data;
  if (e.method === 0) data = Buffer.from(comp);
  else if (e.method === 8) data = inflateRawSync(comp);
  else throw new Error(`未対応の圧縮方式 ${e.method}: ${e.name}`);
  if (data.length !== e.size || crc32(data) !== e.crc) throw new Error(`ZIP の中身の検査(長さ・CRC)が合わない: ${e.name}`);
  return data;
}

/* Shift_JISのCSVを行×列に読む(全マスターはShift_JIS配布) */
export function readSjisCsv(path) {
  const buf = readFileSync(path);
  const text = new TextDecoder('shift_jis').decode(buf);
  return text.split(/\r?\n/).filter(l => l.length > 0).map(parseCsvLine);
}

function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
