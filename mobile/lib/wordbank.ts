// Word bank: vocabulary that accumulates from what the user actually writes
// (logs / memos / tasks) plus a daily suggested word. Words carry a simple
// spaced-repetition "box" (0..5) used by the flashcard study mode. The dream:
// every day's writing quietly builds a personal study deck ("ながら勉強").

import { ALL_TERMS, DICT, matchTerms } from './dict';
import { todayKey } from './date';
import { Cell, useCell } from './store';

const KEY = 'bridge-daily:wordbank';
export const MAX_BOX = 5;

export interface SavedWord {
  term: string;
  addedAt: string; // ISO
  box: number; // 0 (new) .. MAX_BOX (mastered)
  last: string | null; // last reviewed ISO
}

interface WordbankData {
  words: Record<string, SavedWord>;
}

const newWord = (term: string): SavedWord => ({ term, addedAt: new Date().toISOString(), box: 0, last: null });

class Wordbank extends Cell<WordbankData> {
  constructor() {
    super(KEY, '単語帳', (saved) => ({ words: (saved as WordbankData | null)?.words ?? {} }));
  }

  has(term: string): boolean {
    return !!this.getSnapshot().words[term];
  }

  /** Add a dictionary term to the bank (no-op if unknown or already saved). */
  add(term: string): Promise<boolean> {
    let added = false;
    const done = this.change((now) => {
      added = !!DICT[term] && !now.words[term];
      return added ? { words: { ...now.words, [term]: newWord(term) } } : now;
    });
    return done.then(() => added, () => false);
  }

  /** Scan free text and bank any new known words. Returns count added.
   *  記録の保存に付いてくるものなので、保存できなくても知らせず、例外にもしない。 */
  collectFrom(text: string): Promise<number> {
    let fresh: string[] = [];
    const done = this.change((now) => {
      fresh = matchTerms(text).filter((term) => !now.words[term]);
      return fresh.length ? { words: { ...now.words, ...Object.fromEntries(fresh.map((term) => [term, newWord(term)])) } } : now;
    }, 'never');
    return done.then(() => fresh.length, () => 0);
  }

  review(term: string, known: boolean): Promise<void> {
    return this.change((now) => {
      const w = now.words[term];
      if (!w) return now;
      const box = known ? Math.min(MAX_BOX, w.box + 1) : 0;
      return { words: { ...now.words, [term]: { ...w, box, last: new Date().toISOString() } } };
    }, 'once');
  }

  remove(term: string): Promise<void> {
    return this.change((now) => ({ words: Object.fromEntries(Object.entries(now.words).filter(([k]) => k !== term)) }));
  }
}

export const wordbank = new Wordbank();

export function useWordbank(): SavedWord[] {
  return Object.values(useCell(wordbank).words);
}

/** Study order: least-learned first (low box), then oldest. */
export function studyDeck(words: SavedWord[]): SavedWord[] {
  return [...words].sort((a, b) => a.box - b.box || (a.addedAt < b.addedAt ? -1 : 1));
}

/** A deterministic "word of the day" from the core dictionary. */
export function wordOfTheDay(): string {
  const key = todayKey();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return ALL_TERMS[h % ALL_TERMS.length];
}
