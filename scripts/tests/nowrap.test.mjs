/* 折らない指定(nowrap)の語を、折ってよい場所なしに並べない。
   Safari(WebKit)は、文節の処理(shared/bridge.js の BudouX)が付ける word-break:keep-all のとき、空白・<wbr>・文節の印でしか折らない。
   文節の処理は nowrap の中と、nowrap どうしの間には印を置けないので、隣り合うと一続きになり、狭い画面で横へはみ出す
   (2026-12-24 /products/ の 320px で 19px。Chromium と Firefox は折るので、手元では気づけない) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OPEN = String.raw`<(?:span|b|strong|em|i|a|small)\b[^<>]*(?:class=["'][^"'<>]*(?<![\w-])nowrap(?![\w-])|white-space:\s*nowrap)[^<>]*>`;
const PAIR = new RegExp(`${OPEN}([^<>]*)</(?:span|b|strong|em|i|a|small)>(?:['"\`]\\s*\\+\\s*['"\`])?(?=${OPEN}([^<>]*))`, 'g');
const touching = (s) => [...s.matchAll(PAIR)].map((m) => `${m[1]}|${m[2]}`);

test('見つけ方: 間に空白か <wbr> があれば折れる。なければ数える', () => {
  assert.deepEqual(touching('<span class="nowrap">ア、</span><span class="em nowrap">イ</span>'), ['ア、|イ']);
  assert.deepEqual(touching(`'<span class="nowrap">ア</span>' + '<b style="white-space:nowrap">イ</b>'`), ['ア|イ']);
  assert.deepEqual(touching('<span class="nowrap">ア</span><span class="nowrap">イ</span><span class="nowrap">ウ</span>'), ['ア|イ', 'イ|ウ']);
  for (const ok of ['<span class="nowrap">ア</span><wbr><span class="nowrap">イ</span>', '<span class="nowrap">ア</span> <span class="nowrap">イ</span>', '<span class="nowrap">ア</span>と<span class="nowrap">イ</span>', '<span class="nowrap">ア</span><span>イ</span>', '<span class="nowrap-x">ア</span><span class="nowrap">イ</span>']) assert.deepEqual(touching(ok), [], ok);
});

test('ページとスクリプトの中に、折ってよい場所なしに隣り合う nowrap がない', () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.html', '*.js', '*.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter((f) => f && !/^(proto|cockpit-76a805|scripts|daily-app)\/|\.min\.js$/.test(f));
  assert.ok(files.length > 150, `調べたファイル ${files.length}`);
  assert.deepEqual(files.flatMap((f) => touching(readFileSync(join(ROOT, f), 'utf8')).map((t) => `${f}: ${t}`)), []);
});
