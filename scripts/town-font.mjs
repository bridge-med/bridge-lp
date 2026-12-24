#!/usr/bin/env node
/* ================================================================
   トップ(町)の書体の読み込みを、町で使う文字だけにする(2026-12-22)。
   BIZ UDPGothic を全部の範囲で読むと、低速の回線で約50の書体ファイルが町の絵より先に並ぶ。
   index.html と、町の JS・shared/bridge.js に書いた文字を集め、index.html の印の付いた <link> の text= に書く。
   文字を足したら走らせる。忘れても、足りない字は端末の書体で出る(崩れない)。抜けは scripts/tests/town-font.test.mjs が落とす。
   使い方: node scripts/town-font.mjs / --check(書き換えずに、足りない字があれば終了コード 1)
   ================================================================ */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = ['town/hiraku.js', 'town/data.js', 'town/interiors.js', 'town/world.js', 'town/live.js', 'shared/bridge.js'];
const LINK = /(<link href="https:\/\/fonts\.googleapis\.com\/css2\?family=BIZ\+UDPGothic:wght@400;700&text=)([^&"]*)(&display=swap" rel="stylesheet">)/;

/** 町で出る文字(コメントとスタイルは除く) */
export function townChars() {
  const js = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<link[^>]*>/g, '');
  const all = html + SRC.map((f) => js(readFileSync(join(ROOT, f), 'utf8'))).join('');
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  return [...new Set([...ascii, ...[...all].filter((c) => c.codePointAt(0) > 0x9f && c !== '\u200b' && c !== '\ufeff')])].sort().join('');
}
export const linkText = (html) => { const m = html.match(LINK); return m ? decodeURIComponent(m[2]) : ''; };
export const missing = (html) => { const have = new Set(linkText(html)); return [...townChars()].filter((c) => !have.has(c)); };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(ROOT, 'index.html'), html = readFileSync(file, 'utf8');
  if (process.argv.includes('--check')) {
    const m = missing(html);
    if (m.length) { console.error('町の書体に足りない字: ' + m.join('') + '\nnode scripts/town-font.mjs を走らせる'); process.exit(1); }
    console.log('町の書体: 足りない字なし');
  } else {
    if (!LINK.test(html)) throw new Error('index.html に BIZ UDPGothic の text= の <link> がない');
    writeFileSync(file, html.replace(LINK, (_, a, b, c) => a + encodeURIComponent(townChars()).replace(/'/g, '%27') + c));
    console.log('書き込み: ' + [...townChars()].length + '字');
  }
}
