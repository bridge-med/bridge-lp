// Reactive in-memory stores backed by AsyncStorage.
// Each store exposes a stable snapshot for `useSyncExternalStore`, so any
// screen subscribed to it re-renders when the data changes — keeping tabs in sync.

import { useSyncExternalStore } from 'react';
import { newId, nowIso } from './id';
import { notifySaveFailed, readJson, removeKey, watchKey, writeJson } from './storage';
import type { BaseRecord } from './types';

type Listener = () => void;
const PREFIX = 'bridge-daily:';
const isObject = (v: unknown): boolean => !!v && typeof v === 'object' && !Array.isArray(v);

/** 保存できなかったときに知らせるか。once は、続けて失敗する間は最初の1回だけ */
type Tell = 'always' | 'once' | 'never';

/**
 * 端末の1つのキーに置く値。
 * 変更は1つずつ、書く直前に保存先を読み直してから当てる。だから、
 * - 別のタブで足した記録を消さない。別のタブで消した記録を、古い中身で書き戻さない
 * - 保存できなければ、画面の中身も変えない
 */
export class Cell<T> {
  readonly key: string;
  private readonly what: string;
  private readonly open: (saved: unknown) => T;
  private readonly valid: (v: unknown) => boolean;
  private value: T;
  private loaded = false;
  private failing = false;
  private loading: Promise<void> | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private listeners = new Set<Listener>();

  /**
   * @param what 保存できなかったときの知らせに出す名前
   * @param open 保存してある中身(無ければ null)を、画面で使う形にする
   */
  constructor(key: string, what: string, open: (saved: unknown) => T, valid: (v: unknown) => boolean = isObject) {
    this.key = key;
    this.what = what;
    this.open = open;
    this.valid = valid;
    this.value = open(null);
    watchKey(key, () => {
      if (this.loading) void this.reload().catch(() => {});
    });
  }

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    // Lazily hydrate the first time someone subscribes.
    if (!this.loading) void this.load();
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): T => this.value;

  isLoaded(): boolean {
    return this.loaded;
  }

  protected show(value: T): void {
    this.value = value;
    this.loaded = true;
    this.listeners.forEach((l) => l());
  }

  /** 読み書きを1つずつ順に行う。待たずに呼ぶ所もあるので、失敗を「捕まえていない例外」にしない */
  private inTurn(work: () => Promise<void>): Promise<void> {
    const run = this.last.then(work);
    this.last = run.catch(() => {});
    return run;
  }

  private async read(): Promise<T> {
    return this.open(await readJson(this.key, this.valid));
  }

  load(): Promise<void> {
    // 読めないときは空で開く。書くときに読み直すので、そこで失敗して知らせる(上書きしない)。
    // 中身は新しく作る。同じものを出すと「読み終えた」ことが画面に伝わらず、はじめの画面が、あとで急に出ることがある
    this.loading ??= this.reload().catch(() => this.show(this.open(null)));
    return this.loading;
  }

  /** 保存してある中身を読み直して、画面に出す */
  reload(): Promise<void> {
    return this.inTurn(async () => this.show(await this.read()));
  }

  /**
   * 保存してある中身に変更を当てて書く。`edit` が受け取ったものをそのまま返したら、書かない。
   * 書けなければ例外にする(呼び出し側は、入力の画面を閉じない)。
   */
  protected change(edit: (now: T) => T, tell: Tell = 'always'): Promise<void> {
    return this.inTurn(async () => {
      try {
        const now = await this.read();
        const next = edit(now);
        if (next !== now) await writeJson(this.key, next);
        this.failing = false;
        this.show(next);
      } catch (e) {
        if (tell === 'always' || (tell === 'once' && !this.failing)) notifySaveFailed(this.what, this.key, e);
        this.failing = true;
        throw e;
      }
    });
  }

  clear(): Promise<void> {
    return this.inTurn(async () => {
      await removeKey(this.key);
      this.show(this.open(null));
    });
  }
}

/** 記録の一覧 */
export class Collection<T extends BaseRecord> extends Cell<T[]> {
  readonly label: string;
  private readonly main?: string;

  /** @param main 記録に必ずある項目。これを持たない一部だけの更新は、もう無い記録には当てない */
  constructor(name: string, label = '記録', main?: keyof T & string) {
    // 壊れた要素(null など)は画面を落とすので除く。元の中身は次に書くまで残る
    super(PREFIX + name, label, (saved) => ((saved as unknown[] | null) ?? []).filter(isObject) as T[], Array.isArray);
    this.label = label;
    this.main = main;
  }

  /** Insert (when no id) or update an existing record by id. Returns the saved record. */
  upsert(input: Partial<T>): Promise<T> {
    const ts = nowIso();
    const id = input.id ?? newId();
    let saved = { ...input, id } as T;
    const done = this.change((items) => {
      const at = items.findIndex((it) => it.id === id);
      // 別のタブで消した記録に「完了」の印だけが来たとき、中身のない記録を作らない
      if (at < 0 && input.id && this.main && !(this.main in input)) return items;
      const createdAt = items[at]?.createdAt ?? input.createdAt ?? ts;
      saved = { ...items[at], ...input, id, createdAt, updatedAt: ts } as T;
      return at < 0 ? [saved, ...items] : items.map((it, i) => (i === at ? saved : it));
    }).then(() => saved);
    done.catch(() => {});
    return done;
  }

  remove(id: string): Promise<void> {
    return this.change((items) => (items.some((it) => it.id === id) ? items.filter((it) => it.id !== id) : items));
  }

  /** Replace the whole collection (used by import). 知らせは、取り込みの側が出す */
  replaceAll(items: T[]): Promise<void> {
    return this.change(() => items, 'never');
  }
}

// Hook: subscribe a component to a store.
export function useCell<T>(cell: Cell<T>): T {
  return useSyncExternalStore(cell.subscribe, cell.getSnapshot, cell.getSnapshot);
}

export function useCollection<T extends BaseRecord>(collection: Collection<T>): T[] {
  return useCell(collection);
}
