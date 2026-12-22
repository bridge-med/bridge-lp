// Reactive in-memory store backed by AsyncStorage.
// Each collection exposes a stable snapshot for `useSyncExternalStore`, so any
// screen subscribed to it re-renders when the data changes — keeping tabs in sync.

import { useSyncExternalStore } from 'react';
import { newId, nowIso } from './id';
import { readCollection, writeCollection, clearCollection, notifySaveFailed } from './storage';
import type { BaseRecord } from './types';

type Listener = () => void;

export class Collection<T extends BaseRecord> {
  private items: T[] = [];
  private loaded = false;
  private listeners = new Set<Listener>();
  private loadPromise: Promise<void> | null = null;

  constructor(public readonly name: string) {}

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    // Lazily hydrate the first time someone subscribes.
    if (!this.loaded && !this.loadPromise) void this.load();
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): T[] => this.items;

  isLoaded(): boolean {
    return this.loaded;
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  async load(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    // 読めないときは空で開く。書き込みは読み直すので、失敗して知らせる(上書きしない)
    this.loadPromise = readCollection<T>(this.name).catch(() => []).then((items) => {
      this.items = items;
      this.loaded = true;
      this.emit();
    });
    return this.loadPromise;
  }

  private queue: Promise<unknown> = Promise.resolve();

  /**
   * 変更は1つずつ、保存してから画面へ反映する。
   * 書く直前に読み直すので、別のタブで足した記録は消えない。
   * 失敗したら知らせて例外にする(呼び出し側は入力の画面を閉じない)。
   */
  private mutate(change: (items: T[]) => T[]): Promise<void> {
    const run = this.queue.then(async () => {
      try {
        const next = change(await readCollection<T>(this.name));
        await writeCollection(this.name, next);
        this.items = next;
        this.loaded = true;
        this.emit();
      } catch (e) {
        notifySaveFailed();
        throw e;
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Insert (when no id) or update an existing record by id. Returns the saved record. */
  async upsert(input: Partial<T>): Promise<T> {
    const ts = nowIso();
    const id = input.id ?? newId();
    let saved!: T;
    await this.mutate((items) => {
      const idx = items.findIndex((it) => it.id === id);
      if (idx >= 0) {
        saved = { ...items[idx], ...input, updatedAt: ts } as T;
        return [...items.slice(0, idx), saved, ...items.slice(idx + 1)];
      }
      saved = { ...input, id, createdAt: ts, updatedAt: ts } as T;
      return [saved, ...items];
    });
    return saved;
  }

  async remove(id: string): Promise<void> {
    await this.mutate((items) => items.filter((it) => it.id !== id));
  }

  /** Replace the whole collection (used by import). */
  async replaceAll(items: T[]): Promise<void> {
    await this.mutate(() => items);
  }

  async clear(): Promise<void> {
    await clearCollection(this.name);
    this.items = [];
    this.loaded = true;
    this.emit();
  }

  /** 保存されている中身を読み直す(別のタブの変更、読み込みの取り消し) */
  async reload(): Promise<void> {
    this.items = await readCollection<T>(this.name);
    this.loaded = true;
    this.emit();
  }
}

// Hook: subscribe a component to a collection's records.
export function useCollection<T extends BaseRecord>(collection: Collection<T>): T[] {
  return useSyncExternalStore(collection.subscribe, collection.getSnapshot, collection.getSnapshot);
}
