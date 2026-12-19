#!/usr/bin/env node
/* medical-kb の ZIP 原典の展開(scripts/lib/util.mjs の extractZip、lib/edt.mjs の ensureExtractedDir)のテスト。
 * 実行: node --test clinic-flow-3d/tests/medical-kb-zip.test.mjs (ネットワークに出ない)
 *
 * 支払基金(2026-10-01 から DX審査支払機構)の医科電子点数表テーブルは、7-31 の版は ZIP の中の名前が
 * UTF-8(フラグ 0x800)、12-01 の版は cp932(フラグなし)。どちらの形でも同じ名前の CSV に展開でき、
 * 列数が master-layout.json と合うことを確かめる。
 * 原典の ZIP は発行元のサイトポリシーが「無断使用・転載を禁止」とするため、公開リポジトリに置かない
 * (2026-12-08、medical-kb/README.md の「出典と利用条件」)。CI では同じ名前・同じ符号・同じ列数の
 * 小さな ZIP を組んで確かめ、原典そのものでの確かめは、手元に取得してあるときだけ走る。
 * 診療報酬情報提供サービスのマスター等 13 件も、再配布の可否が未確認のため置かない(2026-12-08、issues #13)。
 * 原典が無い clone では読込が取得の手順を添えて止まること(古い展開先を読まない)と、手元にある原典の sha256 を確かめる。
 * このディレクトリに置くのは、clinic-flow-3d が medical-kb の最初の利用者で、CI がここを回すため。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync, copyFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { extractZip, readSjisCsv, sha256File } from '../../medical-kb/scripts/lib/util.mjs';
import { ensureExtractedDir, EXTRACT_STAMP, SOURCE_ZIPS, hasSourceZip, fetchHint, loadIkaMaster, loadIyakuhinMaster, loadKizaiMaster, loadEdtTables } from '../../medical-kb/scripts/lib/edt.mjs';
import { execFileSync } from 'node:child_process';

const KB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'medical-kb');
const MASTERS = join(KB, 'data', 'sources', 'r08', 'masters');
const LOG = JSON.parse(readFileSync(join(KB, 'data', 'manifest', 'retrieval-log.json'), 'utf8')).entries;
const LAYOUT = JSON.parse(readFileSync(join(KB, 'scripts', 'config', 'master-layout.json'), 'utf8')).edt;

const EDITIONS = [
  { label: '7-31 の版(UTF-8 の名前)', file: 'ssk_ika_denshitensuhyo_R08_0731.zip', sha256: '89fccf22c1d93b47bfe17d6f9b983ec50f0eec88c97767e62637e3c1e0aca3bc' },
  { label: '12-01 の版(cp932 の名前)', file: 'ssk_ika_denshitensuhyo_R08.zip', sha256: '5b17c4654b3d3b61239e431b5ed03b6b850a61a2f0f8cfa0ba67684e83e2f5aa' },
];
const NAMES = [
  'tensuhyo_02/00ファイル一覧表（医科）.pdf',
  'tensuhyo_02/01 補助マスターテーブル.csv',
  'tensuhyo_02/02 包括テーブル.csv',
  'tensuhyo_02/03-1 背反テーブル1.csv',
  'tensuhyo_02/03-2 背反テーブル2.csv',
  'tensuhyo_02/03-3 背反テーブル3.csv',
  'tensuhyo_02/03-4 背反テーブル4.csv',
  'tensuhyo_02/04 入院基本料テーブル.csv',
  'tensuhyo_02/05 算定回数テーブル.csv',
];
const COLS = { '01': LAYOUT.hojo.cols, '02': LAYOUT.hokatsu.cols, '03-1': LAYOUT.haihan.cols, '03-2': LAYOUT.haihan.cols, '03-3': LAYOUT.haihan.cols, '03-4': LAYOUT.haihan.cols, '04': LAYOUT.nyuin.cols, '05': LAYOUT.santei_kaisu.cols };

const tmp = () => mkdtempSync(join(tmpdir(), 'kb-zip-'));

/* ---- 原典と同じ名前・符号・列数の小さな ZIP(CI で回す) ---- */
const NAMES_CP932 = [
  '74656e737568796f5f30322f3030837483408343838b88ea9797955c816988e389c8816a2e706466',
  '74656e737568796f5f30322f30312095e28f95837d8358835e815b8365815b8375838b2e637376',
  '74656e737568796f5f30322f30322095ef8a878365815b8375838b2e637376',
  '74656e737568796f5f30322f30332d3120947794bd8365815b8375838b312e637376',
  '74656e737568796f5f30322f30332d3220947794bd8365815b8375838b322e637376',
  '74656e737568796f5f30322f30332d3320947794bd8365815b8375838b332e637376',
  '74656e737568796f5f30322f30332d3420947794bd8365815b8375838b342e637376',
  '74656e737568796f5f30322f30342093fc89408aee967b97bf8365815b8375838b2e637376',
  '74656e737568796f5f30322f3035208e5a92e889f190948365815b8375838b2e637376',
].map(h => Buffer.from(h, 'hex'));
// 7-31 の形(UTF-8 の名前、フラグ 0x800)か 12-01 の形(cp932 の名前、フラグなし)。CSV は列数だけ原典に合わせ、行数は rows
function fakeEdition(kind, rows = 2) {
  return makeZip(NAMES.map((n, i) => {
    const key = n.split('/')[1].split(' ')[0];
    const data = n.endsWith('.csv') ? Array.from({ length: rows }, (_, r) => Array.from({ length: COLS[key] }, (_, c) => String(r + c)).join(',')).join('\r\n') + '\r\n' : 'pdf';
    return kind === 'utf8' ? { name: Buffer.from(n), data, flags: 0x800, method: 8 } : { name: NAMES_CP932[i], data, method: 8 };
  }));
}

for (const kind of ['utf8', 'cp932']) {
  test(`電子点数表と同じ形の ZIP(${kind} の名前): 名前が読め、列数が master-layout と合う`, () => {
    const dir = tmp();
    try {
      const zip = join(dir, 'e.zip');
      writeFileSync(zip, fakeEdition(kind));
      assert.deepEqual(extractZip(zip, join(dir, 'x')).sort(), NAMES);
      const files = readdirSync(join(dir, 'x', 'tensuhyo_02')).sort();
      assert.deepEqual(files, NAMES.map(n => n.split('/')[1]));
      for (const f of files.filter(n => n.endsWith('.csv'))) {
        const rows = readSjisCsv(join(dir, 'x', 'tensuhyo_02', f));
        assert.ok(rows.length > 0 && rows.every(r => r.length === COLS[f.split(' ')[0]]), f);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('ensureExtractedDir: ZIP が差し替わったら展開し直し、同じなら触らない', () => {
  const dir = tmp();
  try {
    const zip = join(dir, 'ssk_ika_denshitensuhyo_R08.zip');
    const csv = join(dir, 'ssk_ika_denshitensuhyo_R08_x', 'tensuhyo_02', '03-2 背反テーブル2.csv');
    writeFileSync(zip, fakeEdition('utf8', 3));
    ensureExtractedDir(dir);
    assert.equal(readSjisCsv(csv).length, 3);
    assert.equal(readFileSync(join(dirname(dirname(csv)), EXTRACT_STAMP), 'utf8').trim(), sha256File(zip));

    writeFileSync(join(dirname(csv), 'touched'), '');
    ensureExtractedDir(dir); // 同じ ZIP なら展開し直さない
    assert.ok(existsSync(join(dirname(csv), 'touched')));

    writeFileSync(zip, fakeEdition('cp932', 5));
    ensureExtractedDir(dir); // 12-01 の形に差し替えると展開し直す(古い CSV を読み続けない)
    assert.equal(readSjisCsv(csv).length, 5);
    assert.ok(!existsSync(join(dirname(csv), 'touched')));
    assert.equal(readFileSync(join(dirname(dirname(csv)), EXTRACT_STAMP), 'utf8').trim(), sha256File(zip));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ensureExtractedDir: 印のない古い展開(unzip の #Uxxxx の名前)は展開し直す', () => {
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'ssk_ika_denshitensuhyo_R08.zip'), fakeEdition('utf8'));
    const sub = join(dir, 'ssk_ika_denshitensuhyo_R08_x', 'tensuhyo_02');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(sub, '03-2 #U80cc#U53cd#U30c6#U30fc#U30d6#U30eb2.csv'), '');
    ensureExtractedDir(dir);
    assert.deepEqual(readdirSync(sub).sort(), NAMES.map(n => n.split('/')[1]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/* ---- 原典そのもの(手元に取得してあるときだけ。公開リポジトリには置かない) ---- */
for (const ed of EDITIONS) {
  const zip = join(MASTERS, ed.file);
  const have = existsSync(zip); // 手元にあるのに sha256 が違えば、skip ではなく失敗にする
  test(`原典 電子点数表 ${ed.label}: 名前が読め、列数が master-layout と合う`, { skip: have ? false : `原典 ${ed.file}(sha256 ${ed.sha256.slice(0, 8)}…)が手元にない。再配布できないためリポジトリに置かない(medical-kb/README.md「出典と利用条件」)` }, () => {
    assert.equal(sha256File(zip), ed.sha256, '原典の sha256');
    assert.ok(LOG.some(e => e.sha256 === ed.sha256 && e.dest.endsWith('/' + ed.file)), 'retrieval-log に取得の記録がある');
    const dir = tmp();
    try {
      assert.deepEqual(extractZip(zip, dir).sort(), NAMES);
      for (const f of readdirSync(join(dir, 'tensuhyo_02')).filter(n => n.endsWith('.csv'))) {
        const rows = readSjisCsv(join(dir, 'tensuhyo_02', f));
        assert.ok(rows.length > 0 && rows.every(r => r.length === COLS[f.split(' ')[0]]), f);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

/* ---- 原典を置かない clone での振る舞い(2026-12-08、medical-kb/README.md「出典と利用条件」) ---- */
// 診療報酬情報提供サービス(shinryohoshu.mhlw.go.jp)由来の 13 件。再配布の可否が未確認のため置かない
const SHINRYOHOSHU = [
  'master_ika_s.zip', 'master_iyakuhin_y.zip', 'master_kizai_t.zip', 'master_comment_c.zip',
  'table_kihon_r.zip', 'table_kihon_kasan_r2.zip', 'table_santei_gendo_r3.zip', 'table_heisantei_haihan_r4.zip', 'table_shisetsu_kijun_r5.zip',
  'spec_R08rec1.pdf', 'spec_R08rec2.pdf', 'spec_R08rec3.pdf', 'shinryohoshu_top.html',
];

let tracked = null;
try { tracked = execFileSync('git', ['ls-files', '--', 'data/sources/r08/masters'], { cwd: KB, encoding: 'utf8' }); } catch { /* git の無い環境 */ }
test('masters/ の原典はリポジトリで追跡しない', { skip: tracked === null ? 'git が使えない' : false }, () => {
  assert.equal(tracked.trim(), '', '追跡されている原典がある(.gitignore と README「出典と利用条件」)');
});

test('原典の取得の手順は manifest の文書 id を指す', () => {
  for (const file of Object.values(SOURCE_ZIPS)) {
    assert.match(fetchHint('r08', file), /--rev r08 --only r08-[\w-]+$/, file);
  }
});

const LOADERS = [['ika', loadIkaMaster], ['iyakuhin', loadIyakuhinMaster], ['kizai', loadKizaiMaster], ['edt', loadEdtTables]];
for (const [key, load] of LOADERS) {
  const file = SOURCE_ZIPS[key];
  test(`原典 ${file} が手元に無ければ、読込は取得の手順を添えて止まる(展開先だけが残っていても読まない)`, { skip: hasSourceZip('r08', file) ? `原典 ${file} が手元にある` : false }, () => {
    // 古い展開先だけが残っている形を作る(ZIP が無いので .gitignore の *_x。作ったものだけを消す)
    const dir = join(MASTERS, file.replace(/\.zip$/, '_x'));
    const madeMasters = !existsSync(MASTERS);
    const madeDir = !existsSync(dir);
    try {
      if (madeDir) {
        mkdirSync(join(dir, 'tensuhyo_02'), { recursive: true });
        writeFileSync(join(dir, 's_old.csv'), '');
      }
      assert.throws(() => load('r08'), /手元に無い.*fetch_sources\.mjs --rev r08 --only r08-/);
    } finally {
      if (madeMasters) rmSync(MASTERS, { recursive: true, force: true });
      else if (madeDir) rmSync(dir, { recursive: true, force: true });
    }
  });
}

for (const file of SHINRYOHOSHU) {
  const path = join(MASTERS, file);
  const have = existsSync(path); // 手元にあるのに sha256 が違えば、skip ではなく失敗にする
  test(`原典 ${file}: 手元にあれば sha256 が retrieval-log と合う`, { skip: have ? false : `原典 ${file} が手元にない。再配布の可否が未確認のためリポジトリに置かない(medical-kb/README.md「出典と利用条件」)` }, () => {
    // fetch_sources は取得のたびに retrieval-log に行を足す。同じ dest のどの行とも合うこと(発行元で差し替わった版を取り直すと、
    // 前の行と食い違って落ちる。新しい版を取り込むときは update-guide の手順で旧版の行の dest を退避先に直す)
    const entries = LOG.filter(e => e.dest === `data/sources/r08/masters/${file}`);
    assert.ok(entries.length > 0, 'retrieval-log に取得の記録がある');
    const sha = sha256File(path);
    for (const e of entries) assert.equal(sha, e.sha256, `原典の sha256(retrieval-log ${e.retrieved_at} の行)`);
  });
}

/* ---- 小さな ZIP を手で組んで、名前の符号と安全装置を確かめる ---- */
function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const data = Buffer.from(e.data ?? '');
    const body = e.method === 8 ? deflateRawSync(data) : data;
    const extra = e.extra ?? Buffer.alloc(0);
    const crc = e.badCrc ? (crc32(data) ^ 1) >>> 0 : crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.flags ?? 0, 6); lh.writeUInt16LE(e.method ?? 0, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(e.name.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, e.name, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(e.flags ?? 0, 8); ch.writeUInt16LE(e.method ?? 0, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(e.name.length, 28); ch.writeUInt16LE(extra.length, 30); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, e.name, extra);
    offset += 30 + e.name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
// cp932 の名前(2 バイト目が 0x5C の字「表」を含む名前も試す。\ と取り違えないこと)
const HAIHAN_CP932 = Buffer.from('947794bd8365815b8375838b', 'hex'); // 背反テーブル
const ICHIRAN_CP932 = Buffer.from('88ea9797955c', 'hex'); // 一覧表(表 = 0x955C)

function withZip(entries, fn) {
  const dir = tmp();
  try {
    const p = join(dir, 'a.zip');
    writeFileSync(p, makeZip(entries));
    return fn(p, join(dir, 'out'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('extractZip: フラグなしの名前は cp932、フラグ 0x800 は UTF-8 として読む', () => {
  withZip([
    { name: Buffer.concat([Buffer.from('t/03-2 '), HAIHAN_CP932, Buffer.from('2.csv')]), data: 'a', method: 8 },
    { name: Buffer.concat([Buffer.from('t/00'), ICHIRAN_CP932, Buffer.from('.pdf')]), data: 'b' },
    { name: Buffer.from('t/01 補助マスターテーブル.csv'), flags: 0x800, data: 'c' },
  ], (zip, out) => {
    assert.deepEqual(extractZip(zip, out), ['t/03-2 背反テーブル2.csv', 't/00一覧表.pdf', 't/01 補助マスターテーブル.csv']);
    assert.equal(readFileSync(join(out, 't', '03-2 背反テーブル2.csv'), 'utf8'), 'a');
    assert.equal(readFileSync(join(out, 't', '00一覧表.pdf'), 'utf8'), 'b');
  });
});

test('extractZip: Info-ZIP の Unicode Path 拡張(0x7075)があれば、それを名前にする', () => {
  const raw = Buffer.from('t/x.csv');
  const uni = Buffer.from('t/包括テーブル.csv');
  const extra = Buffer.alloc(4 + 5 + uni.length);
  extra.writeUInt16LE(0x7075, 0); extra.writeUInt16LE(5 + uni.length, 2); extra[4] = 1; extra.writeUInt32LE(crc32(raw), 5); uni.copy(extra, 9);
  withZip([{ name: raw, extra, data: 'z' }], (zip, out) => {
    assert.deepEqual(extractZip(zip, out), ['t/包括テーブル.csv']);
  });
});

test('extractZip: 外を指す名前・cp932 として読めない名前・中身の CRC の違いは止める', () => {
  withZip([{ name: Buffer.from('../evil.txt'), data: 'x' }], (zip, out) => {
    assert.throws(() => extractZip(zip, out), /外を指す名前/);
  });
  for (const bad of ['a/../../x.txt', '/tmp/abs-evil.txt', 'a\\..\\..\\x.txt']) {
    withZip([{ name: Buffer.from(bad), data: 'x' }], (zip, out) => {
      assert.throws(() => extractZip(zip, out), /外を指す名前/, bad);
    });
  }
  withZip([{ name: Buffer.from([0x74, 0x2f, 0x85, 0x40]), data: 'x' }], (zip, out) => {
    assert.throws(() => extractZip(zip, out), /cp932 として読めない/);
  });
  withZip([{ name: Buffer.from('t/a.csv'), data: 'x', method: 8, badCrc: true }], (zip, out) => {
    assert.throws(() => extractZip(zip, out), /CRC/);
  });
});
