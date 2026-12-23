// Persistence layer. Everything goes through `readJson` / `writeJson` so the
// backend can be swapped (AsyncStorage -> Supabase/REST) in one place.
//
// 読めない中身は黙って上書きしない。別の名前へ退避し、退避できないキーは書き込みを止める。

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from './alert';

const locked = new Set<string>();
const told = new Set<string>();

/** 保存できなかったことを、理由と、次にできることと一緒に知らせる */
export function notifySaveFailed(what: string, key: string, e: unknown): void {
  const { name, message } = (e ?? {}) as Partial<Error>;
  const keep = '画面に残っている文は、閉じる前にコピーして控えてください。';
  let text = `この端末に書き込めませんでした。ブラウザや端末の設定で、保存が止められていることがあります。\n${keep}`;
  if (locked.has(key)) text = `前からあるデータを読めないため、消さないように保存を止めています。\n${keep}`;
  else if (/quota|full|space/i.test(`${name} ${message}`)) {
    text =
      'この端末の保存場所がいっぱいです。\n\n' +
      '1. 画面に残っている文を、コピーして控えます。\n' +
      '2. 設定の「バックアップを書き出す」で、いまの記録を控えます。\n' +
      '3. いらない記録を消して、もう一度保存します。';
  }
  Alert.alert(`${what}を保存できませんでした`, text);
}

async function quarantine(key: string, raw: string): Promise<void> {
  const backup = `${key}:broken`;
  try {
    if ((await AsyncStorage.getItem(backup)) === null) await AsyncStorage.setItem(backup, raw);
    else if ((await AsyncStorage.getItem(backup)) !== raw) await AsyncStorage.setItem(`${backup}:${Date.now()}`, raw);
    locked.delete(key);
  } catch {
    locked.add(key);
  }
  if (!told.has(key)) {
    told.add(key);
    Alert.alert(
      '保存されていたデータを読めませんでした',
      locked.has(key) ? '元のデータを残すため、この項目は保存を止めています。' : '元のデータは別の名前で端末に残しています。',
    );
  }
}

/** JSON を読む。無ければ null。読めなければ退避して null。ストレージ自体が読めなければ例外 */
export async function readJson(key: string, valid: (v: unknown) => boolean): Promise<unknown> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (valid(parsed)) return parsed;
  } catch {
    // 下で退避する
  }
  await quarantine(key, raw);
  return null;
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  if (locked.has(key)) throw new Error('locked');
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
  locked.delete(key);
}

/** いまの中身をそのまま控える。返す関数を呼ぶと、変わった所だけを元に戻し、全部戻せたかを返す */
export async function snapshotKeys(keys: string[]): Promise<() => Promise<boolean>> {
  const read = () => Promise.all(keys.map((key) => AsyncStorage.getItem(key)));
  const before = await read();
  return async () => {
    const now = await read();
    const size = (raw: string | null) => raw?.length ?? 0;
    const changed = keys
      .map((key, i) => ({ key, raw: before[i], growth: size(before[i]) - size(now[i]), same: before[i] === now[i] }))
      .filter((x) => !x.same)
      // 小さくなるものから戻す。途中の合計が元の大きさを超えないので、いっぱいで失敗したあとでも入る
      .sort((a, b) => a.growth - b.growth);
    let all = true;
    for (const { key, raw } of changed) {
      await (raw === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, raw)).catch(() => (all = false));
    }
    return all;
  };
}

const watching = new Map<string, () => void>();

/**
 * 別のタブがそのキーを書いたら呼ぶ。
 * iOS・Android にはこの知らせがないので、何もしない。書く直前に必ず読み直すので、知らせがなくても記録は消えない。
 */
export function watchKey(key: string, changed: () => void): void {
  watching.set(key, changed);
  if (watching.size > 1 || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  const all = () => watching.forEach((f) => f());
  window.addEventListener('storage', (e) => (e.key === null ? all() : watching.get(e.key)?.()));
  // 「戻る」で控えの画面が出たときは、止まっていた間の知らせを受け取っていない
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) all();
  });
}
