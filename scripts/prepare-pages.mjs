#!/usr/bin/env node
// Keep authoring paths unchanged; adapt a separate Pages artifact to its actual URL.
// 配信するのは scripts/pages-publish.json が publish としたものだけ(許可リスト。2026-12-05)。
// 直下に未分類のエントリがあれば、何も書き出さずに失敗する。
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPublishRules, classify, listRepoPaths } from './pages-publish.mjs';
import { adaptHtml } from './pages-meta.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const oldBase = 'https://bridge-med.github.io/bridge-lp';
// Pages may report HTTP while the custom-domain certificate is being issued.
// Publish canonical HTTPS URLs in either case; host validation remains strict.
const base = (process.argv[2] || '').replace(/^http:\/\//, 'https://').replace(/\/$/, '');
const destination = process.argv[3];
if (![oldBase, 'https://bridge-med.jp', 'https://www.bridge-med.jp'].includes(base) || !destination) {
  throw new Error('Usage: node scripts/prepare-pages.mjs <approved Pages base URL> <new output directory outside repository>');
}
const output = resolve(destination);
const rel = relative(repo, output);
if (!rel || (!rel.startsWith('..' + sep) && rel !== '..') || existsSync(output)) {
  throw new Error('Output must be a new directory outside the repository. Nothing was removed.');
}
const { publish: paths, dropped, errors } = classify(listRepoPaths(repo), loadPublishRules(repo));
if (errors.length) {
  throw new Error('配信対象を決められない。何も書き出していない。\n  ' + errors.join('\n  '));
}
const textExtensions = new Set(['.html', '.css', '.js', '.json', '.xml', '.txt', '.webmanifest']);
let changed = 0;
for (const path of paths) {
  const target = resolve(output, path);
  mkdirSync(dirname(target), { recursive: true });
  if (textExtensions.has(extname(path))) {
    const source = readFileSync(resolve(repo, path), 'utf8');
    // 書き出しの生成物(daily-app/)に題・説明・canonical・noindex を足す(scripts/pages-meta.mjs)。URL の書き換えより先に通す
    const adapted = adaptHtml(path, source);
    const updated = base === oldBase ? adapted : adapted
      .replace(/https:\/\/bridge-med\.github\.io\/bridge-lp(?=[/"'`\s<#?]|$)/g, base)
      .replace(/(["'`(=])\/bridge-lp(?=[/"'`?#])/g, '$1');
    if (updated === source) copyFileSync(resolve(repo, path), target);
    else { writeFileSync(target, updated); changed++; }
  } else {
    copyFileSync(resolve(repo, path), target);
  }
}
console.log(`Prepared ${paths.length} files for ${base}; adapted ${changed} text files; withheld ${dropped.length} tracked files (private / excluded). Source files unchanged.`);
