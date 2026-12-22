// Persistence layer. Everything goes through `readCollection` / `writeCollection`
// so the backend can be swapped (AsyncStorage -> Supabase/REST) in one place.
//
// 読めない中身は黙って上書きしない。別の名前へ退避し、退避できないキーは書き込みを止める。

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from './alert';

const PREFIX = 'bridge-daily:';
const locked = new Set<string>();
const told = new Set<string>();

export function notifySaveFailed(): void {
  Alert.alert('保存できませんでした', 'いまの操作は保存されていません。端末の空き容量やブラウザの設定を確かめて、もう一度試してください。');
}

async function quarantine(key: string, raw: string): Promise<void> {
  const backup = `${key}:broken`;
  try {
    if ((await AsyncStorage.getItem(backup)) === null) await AsyncStorage.setItem(backup, raw);
    else if ((await AsyncStorage.getItem(backup)) !== raw) await AsyncStorage.setItem(`${backup}:${Date.now()}`, raw);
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
  if (locked.has(key)) throw new Error('読めないデータが残っているため、保存を止めています');
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function readCollection<T>(name: string): Promise<T[]> {
  const items = await readJson(PREFIX + name, Array.isArray);
  // 壊れた要素(null など)は画面を落とすので除く。元の中身は次に書くまで残る
  return ((items as unknown[] | null) ?? []).filter((x) => !!x && typeof x === 'object') as T[];
}

export async function writeCollection<T>(name: string, items: T[]): Promise<void> {
  await writeJson(PREFIX + name, items);
}

export async function clearCollection(name: string): Promise<void> {
  await AsyncStorage.removeItem(PREFIX + name);
}

/** いまの中身をそのまま控え、失敗したときに戻せるようにする */
export async function snapshotCollections(names: string[]): Promise<() => Promise<void>> {
  const before = await Promise.all(names.map(async (n) => [PREFIX + n, await AsyncStorage.getItem(PREFIX + n)] as const));
  return async () => {
    for (const [key, raw] of before) {
      try {
        if (raw === null) await AsyncStorage.removeItem(key);
        else await AsyncStorage.setItem(key, raw);
      } catch {
        // 戻せないキーがあっても、残りは戻す
      }
    }
  };
}
