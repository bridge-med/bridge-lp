// 横断検査の判定。ブラウザなしで確かめられる形に分けてある(scripts/tests/quality.test.mjs)。
const DONE = /(記録|保存|登録|追加|更新|削除|復元|消去|変更|初期化|反映|アーカイブ|読み込み)(が|を|は)?(しました|完了|できました|済み)/;
const NOT = /できません|できな|失敗|未保存|保存され(ていません|ません)|残りません|残せ(ません|ない)|消えます/;

/** 保存できない状態で出た知らせが、成功したように読めるか */
export const isFalseSuccess = (s) => DONE.test(s) && !NOT.test(s);

/** 送る中身のどこかに、目印(英数字だけの語)が入っているか。そのままの形と、base64 にした形(区切りのずれ 3 通り)を見る */
export const carries = (text, mark) => text.includes(mark) || [0, 1, 2].some((n) => text.includes(
  Buffer.from(' '.repeat(n) + mark).toString('base64').slice(Math.ceil((n * 8) / 6), Math.floor(((n + mark.length) * 8) / 6))));

/** 2つの箱が、目で見て分かるほど重なっているか */
export const overlaps = (a, b, slack = 4) => a.w > 0 && b.w > 0 && a.h > 0 && b.h > 0
  && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > slack
  && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > slack;
