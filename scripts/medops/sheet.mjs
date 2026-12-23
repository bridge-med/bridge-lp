/* ================================================================
   医療管理実務ライブラリ — 書式(medops/data/sheets.mjs)の HTML
   入力欄はすべてここで書き出す。JS が動かない環境でも、読むことと、空欄のままの印刷はできる。
   ================================================================ */
import { SOURCES } from '../../medops/data/sources.mjs';
import { dueIn, dateLabel, baseText, defaultRows, diffText, HEAD } from '../../medops/assets/sheet-core.mjs';
import { filingOf } from '../../medops/data/filings.mjs';
import { publishedTemplates } from '../../medops/data/templates.mjs';
import { esc, dateJp } from './html.mjs';

/* 文の中の「書式の名前」を、その書式へのリンクにする(公開中のものだけ) */
const links = publishedTemplates().map((t) => [`「${t.title}」`, `「<a href="../${t.slug}/index.html">${esc(t.title)}</a>」`]);
const rich = (s) => links.reduce((h, [a, b]) => h.split(a).join(b), esc(s));

const srcText = (src) => (src || []).map(([id, at]) => `${SOURCES[id].short || SOURCES[id].title} ${at}`).join('、');
const srcLinks = (src) => (src || []).map(([id, at]) =>
  `<a href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener noreferrer">${esc(SOURCES[id].short || SOURCES[id].title)} ${esc(at)}</a>`).join('、');

const allSrc = (S) => [...((S.judge || {}).src || []), ...S.blocks.flatMap((b) => (b.items || []).flatMap((i) => i.src || []))];

/* 誤りは公開の前に止める: 鍵の重複、台帳にない出典、記入例が指す項目の有無 */
export function validateSheet(id, S) {
  const errs = [];
  const seen = new Set();
  for (const b of S.blocks) {
    const ks = b.type === 'table' ? [`table:${b.id}`] : b.items.map((i) => i.k);
    for (const k of ks) { if (seen.has(k)) errs.push(`書式 ${id}: 項目の k「${k}」が重複`); seen.add(k); }
  }
  for (const i of S.blocks.flatMap((b) => b.items || [])) if (i.from && !(i.from === 'end' && S.end)) errs.push(`書式 ${id}: 「${i.k}」の from に当たる日がない`);
  /* 前もって済ませる日付は、決まった期限なのか目安なのかを、行に書く */
  for (const i of S.blocks.flatMap((b) => b.items || [])) if ((i.d < 0 || i.m < 0) && !/目安|前まで|より前/.test(i.when || '')) errs.push(`書式 ${id}: 「${i.k}」の日付が、期限か目安か分からない`);
  for (const [s] of allSrc(S)) if (!SOURCES[s]) errs.push(`書式 ${id}: 出典「${s}」が sources.mjs にない`);
  if (S.ex) {
    for (const [k] of [...(S.ex.rows || []), ...(S.ex.fields || [])]) if (!seen.has(k)) errs.push(`書式 ${id}: 記入例の「${k}」に当たる項目がない`);
    for (const k of Object.keys(S.ex.table || {})) if (!seen.has(`table:${k}`)) errs.push(`書式 ${id}: 記入例の表「${k}」がない`);
    if (!/架空/.test(S.ex.note)) errs.push(`書式 ${id}: 記入例に「架空の例」と書く`);
  }
  return errs;
}

const toDoc = (id, k) => { const f = filingOf(id, k); return f ? { to: f[0], doc: f[1] } : {}; };

/* ブラウザへ渡す最小の中身(入出力に要るものだけ) */
export const sheetModel = (t, S) => ({
  id: t.id, title: t.title, baseLabel: S.baseLabel || '', baseMonth: S.baseMonth, end: S.end && { label: S.end.label, off: S.end.off, before: S.end.before },
  blocks: S.blocks.map((b) => b.type === 'table'
    ? { type: b.type, id: b.id, title: b.title, cols: b.cols.map(({ k, label, num }) => ({ k, label, num })), diff: b.diff, rows: b.rows, seeds: b.seeds }
    : { type: b.type, title: b.title, items: b.items.map(({ k, t: x, when, d, m, incl, nextMonth, inMonth, from, only, who, note, src, body }) => ({ k, t: x, when, d, m, incl, nextMonth, inMonth, from, only, who, note, src: srcText(src) || undefined, body, ...toDoc(t.id, k) })) }),
});

const checks = (b, id) => `
    <ul class="sc-list">${b.items.map((i) => `
      <li class="sc" data-k="${i.k}">
        <label class="sc-main"><input type="checkbox" data-f="c"><span class="sc-t">${esc(i.t)}</span></label>
        ${i.only ? `<p class="sc-only"><span>${esc(i.only)}だけ</span><label><input type="checkbox" data-f="n" aria-label="該当しない: ${esc(i.t)}">該当しない</label></p>` : ''}
        ${i.when || i.who ? `<p class="sc-meta">${i.when ? `<b>${esc(i.when)}</b>` : ''}${i.who ? `<span>担当の目安 ${esc(i.who)}</span>` : ''}</p>` : ''}
        ${filingOf(id, i.k) ? `<dl class="sc-file"><div><dt>提出先</dt><dd>${esc(filingOf(id, i.k)[0])}</dd></div><div><dt>持っていくもの</dt><dd>${esc(filingOf(id, i.k)[1])}</dd></div></dl>` : ''}
        ${i.note || i.src ? `<p class="sc-note">${rich(i.note || '')}${i.src ? `<span class="sc-src">根拠 ${srcLinks(i.src)}</span>` : ''}</p>` : ''}
        <button type="button" class="sc-more" data-more aria-expanded="false" aria-label="期限・担当・メモ: ${esc(i.t)}"><span data-sum></span><b>書く</b></button>
        <div class="sc-in">
          <label><span>期限</span><input class="in" type="date" data-f="d" aria-label="期限: ${esc(i.t)}"><small class="sc-dow" data-dow></small></label>
          <label><span>担当</span><input class="in" type="text" data-f="o" aria-label="担当: ${esc(i.t)}" autocomplete="off"></label>
          <label class="memo"><span>メモ</span><textarea class="in" rows="1" data-f="m" aria-label="メモ: ${esc(i.t)}"></textarea></label>
        </div>
      </li>`).join('')}
    </ul>`;

const fields = (b) => `
    <div class="sf">${b.items.map((i) => `
      <label class="sf-row"><span class="sf-l">${esc(i.t)}${i.note ? `<small>${esc(i.note)}</small>` : ''}</span><textarea class="in" rows="2" data-field="${i.k}"></textarea></label>`).join('')}
    </div>`;

const table = (b) => `
    <div class="st" data-table="${b.id}" style="--cols:${b.cols.map((c) => `minmax(0,${c.w}fr)`).join(' ')}">
      <div class="st-head" aria-hidden="true">${b.cols.map((c) => `<span>${esc(c.label)}</span>`).join('')}<span></span></div>
      <div data-rows>${defaultRows(b).map((r) => `
        <div class="st-row">${b.cols.map((c) => `<label class="st-cell${c.num ? ' num' : ''}"><span class="st-lab">${esc(c.label)}</span><textarea class="in" rows="1">${esc(r[c.k])}</textarea></label>`).join('')}</div>`).join('')}
      </div>
      <button type="button" class="btn ghost small st-add" data-add="${b.id}">行を足す</button>
    </div>`;

const letters = (b, gc) => b.items.map((l) => `
    <div class="sl">
      <h3 id="sl-${l.k}">${esc(l.t)}</h3>
      <textarea class="in" data-field="${l.k}" aria-labelledby="sl-${l.k}" rows="${Math.min(30, l.body.split('\n').length + 1)}">${esc(l.body)}</textarea>
      <p class="sl-act"><button type="button" class="btn ghost small" data-copy-letter="${l.k}"${gc}>この文をコピー</button><button type="button" class="btn-text" data-reset="${l.k}">元の文に戻す</button></p>
    </div>`).join('');

/* 書式の本体。gc はコピーのボタンにだけ付ける計測の属性(プライバシーポリシーに書いた操作) */
export function sheetHtml(t, S, gc) {
  const only = S.blocks.every((b) => b.type === 'letters');
  const hasChecks = S.blocks.some((b) => b.type === 'checks');
  const dated = S.blocks.some((b) => (b.items || []).some((i) => i.d !== undefined || i.m !== undefined || i.inMonth !== undefined));
  const json = JSON.stringify(sheetModel(t, S)).replace(/</g, '\\u003c');
  return `
<section class="sheet" id="sheet" aria-labelledby="sheet-h">
  <h2 id="sheet-h">${only ? '文例' : '記入する'}</h2>
  ${S.intro ? `<p class="sheet-intro">${esc(S.intro)}</p>` : ''}
  ${only ? '' : `<p class="sheet-printed" data-printed></p>
  <div class="sheet-who">${HEAD.map((h) => `<label><span>${h.t}</span><input type="text" class="in" data-field="${h.k}" autocomplete="off"></label>`).join('')}</div>`}
  <div class="sheet-bar">
    ${S.baseLabel ? `<label class="sheet-base"><span>${esc(S.baseLabel)}</span><input type="date" class="in" data-base>${dated ? `<small>${esc(S.baseNote || '入れると、各行の期限に日付と曜日が入ります。')}祝日は判定していません。期限の日が土日祝のときの扱いは窓口に確かめてください。</small>` : ''}</label>` : ''}
    ${S.end ? `<label class="sheet-base sheet-end"><span>${esc(S.end.label)}</span><input type="date" class="in" data-end><small>${esc(S.end.note)}</small><b class="sheet-odd" role="status" data-end-odd></b></label>` : ''}
    ${hasChecks ? '<p class="sheet-count"><span data-count></span><label><input type="checkbox" data-only>済んでいない項目だけ見る</label></p>' : ''}
  </div>
  ${S.blocks.some((b) => (b.items || []).some((i) => filingOf(t.id, i.k))) ? '<p class="sheet-intro">届出の行には、提出先と持っていくものを添えています。様式の名前と添付書類は窓口ごとに違うので、出す前に確かめてください。</p>' : ''}
  ${S.steps ? `<nav class="jump steps" aria-label="段階へ飛ぶ"><ul>${S.blocks.map((b, n) => `<li><a href="#step-${n + 1}">${esc(b.title.split(' — ')[0])}</a></li>`).join('')}</ul></nav>` : ''}
  ${S.blocks.map((b, n) => `<div class="sb sb-${b.type}">
    ${b.type === 'letters' ? '' : `<h3${S.steps ? ` id="step-${n + 1}"` : ''}>${esc(b.title)}</h3>`}${b.type === 'checks' ? checks(b, t.id) : b.type === 'fields' ? fields(b) : b.type === 'table' ? table(b) : letters(b, gc)}
  </div>`).join('\n  ')}
  <div class="sheet-old" data-old hidden><h3>前の版で記入した項目</h3><p>この書式が新しくなり、置き場所がなくなった記入です。要るものは上の欄へ写してください。</p><ul></ul></div>
  <div class="sheet-out">
    ${only ? '' : `<button type="button" class="btn primary" data-print>印刷・PDF</button>
    <button type="button" class="btn ghost" data-csv>CSV(Excel で開く)</button>
    <button type="button" class="btn ghost" data-copy${gc}>文字でコピー</button>`}
    <p class="sheet-say"><span role="status" data-say></span><button type="button" class="btn-text" data-retry hidden>もう一度保存する</button><button type="button" class="btn-text" data-undo hidden>元に戻す</button></p>
  </div>
  <p class="sheet-move"><button type="button" class="btn-text" data-export>控えを書き出す</button><label class="btn-text sheet-file">控えを読み込む<input type="file" accept=".json,application/json" data-import></label><span>別の端末へ移すときや、手元に残すときに使います</span></p>
  <p class="sheet-privacy">記入した内容は、この端末のブラウザの中だけに残ります。iPhone・iPad・Mac の Safari では、7日ほど開かないと、記録が自動で消えることがあります。間が空くときは、控えを書き出しておいてください。共用の PC では、使い終わったら「記入を消す」を押してください。患者の氏名や病名は書かないでください。<button type="button" class="btn-text" data-clear>記入を消す</button></p>
  <noscript><p class="sheet-privacy">保存・CSV・コピーには JavaScript が要ります。このまま印刷して、手で書き込めます。</p></noscript>
</section>
<script type="application/json" id="sheetModel">${json}</script>`;
}

export const flowHtml = (S) => !S.flow ? '' : `
<section id="flow"><h2>流れ</h2>
  <ol class="flow">${S.flow.map(([when, who, what]) => `
    <li><b>${esc(when)}</b><span class="fw">${esc(what)}</span><span class="fo">${esc(who)}</span></li>`).join('')}
  </ol>
</section>`;

export const judgeHtml = (S) => !S.judge ? '' : `
<section id="judge"><h2>${esc(S.judge.title)}</h2>
  <div class="tw" tabindex="0" role="region" aria-label="${esc(S.judge.title)}"><table class="jt">
    <thead><tr>${S.judge.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${S.judge.rows.map((r) => `<tr>${r.map((x, i) => i ? `<td data-h="${S.judge.head.length > 2 ? esc(S.judge.head[i]) : ''}">${rich(x)}</td>` : `<th scope="row">${esc(x)}</th>`).join('')}</tr>`).join('\n    ')}</tbody>
  </table></div>
  ${S.judge.note ? `<p class="small">${esc(S.judge.note)}</p>` : ''}${S.judge.src ? `<p class="small">根拠 ${srcLinks(S.judge.src)}</p>` : ''}
</section>`;

export const exampleHtml = (S) => {
  const x = S.ex;
  if (!x) return '';
  const model = sheetModel({ id: '', title: '' }, S);
  const item = (k) => S.blocks.flatMap((b) => b.items || []).find((i) => i.k === k);
  const tableOf = (id) => S.blocks.find((b) => b.type === 'table' && b.id === id);
  return `
<section id="example"><h2>記入例</h2>
  <p class="small">${esc(x.note)}${x.base ? `。${esc(S.baseLabel)}は ${baseText(model, x.base)}` : ''}</p>
  ${x.fields ? `<dl class="ex-f">${x.fields.map(([k, v]) => `<div><dt>${esc(item(k).t)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
  ${x.rows ? `<ul class="ex-r">${x.rows.map(([k, c, o, m]) => { const i = item(k); const due = dueIn(model, { base: x.base || '', end: '' }, i); return `
    <li><span class="ex-c">${c ? '済み' : 'まだ'}</span><div><b>${esc(i.t)}</b><p>${[due ? dateLabel(due) : i.when, o].filter(Boolean).map(esc).join('・')}</p>${m ? `<p class="ex-m">${esc(m)}</p>` : ''}</div></li>`; }).join('')}
  </ul>` : ''}
  ${Object.entries(x.table || {}).map(([id, rows]) => { const b = tableOf(id); return `
  <div class="tw" tabindex="0" role="region" aria-label="記入例: ${esc(b.title)}"><table class="jt">
    <caption>${esc(b.title)}</caption>
    <thead><tr>${b.cols.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${b.cols.map((c, i) => i ? `<td data-h="${esc(c.label)}">${esc(r[c.k] || '')}${(b.diff || []).filter((d) => d[1] === c.k).map((d) => diffText(r, d, `${b.cols.find((q) => q.k === d[0]).label}は`)).filter(Boolean).map((v) => `<small class="st-df">${esc(v)}</small>`).join('')}</td>` : `<th scope="row">${esc(r[c.k])}</th>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`; }).join('')}
</section>`;
};

export const pitfallsHtml = (S) => !S.pitfalls ? '' : `
<section id="pitfalls"><h2>抜けやすいところ</h2>
  <ul class="plain">${S.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</section>`;

export const contactsHtml = (S) => !S.contacts ? '' : `
<section id="contacts"><h2>確認先と、聞くこと</h2>
  <dl class="ct">${S.contacts.map(([w, q]) => `<div><dt>${esc(w)}</dt><dd>${esc(q)}</dd></div>`).join('')}</dl>
</section>`;

export const sourcesHtml = (S) => {
  const by = new Map();
  for (const [id, at] of allSrc(S)) { if (!by.has(id)) by.set(id, new Set()); by.get(id).add(at); }
  if (!by.size) return '';
  return `
<section id="sources"><h2>出典</h2>
  <details><summary>法令・通知 ${by.size}件と確認日</summary>
  <ol class="src">${[...by].map(([id, at]) => { const s = SOURCES[id]; return `
    <li>${esc(s.issuer)}「<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>」${s.issued ? `(${esc(s.issued)})` : ''}<span>${esc([...at].join('、'))}。確認日 ${dateJp(s.checkedOn)}</span></li>`; }).join('')}
  </ol></details>
</section>`;
};
export const hasSources = (S) => allSrc(S).length > 0;
