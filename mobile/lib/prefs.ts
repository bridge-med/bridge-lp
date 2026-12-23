// App preferences (onboarding state, profile, theme, reminder), persisted & reactive.
// No user API keys: AI runs through the app's own backend (developer key), so
// users are never asked for secrets.

import { Cell, useCell } from './store';
import type { AccentKey } from './theme';

const KEY = 'bridge-daily:prefs';

export interface Prefs {
  onboardingDone: boolean;
  accent: AccentKey;
  // Profile (single local user until any future auth)
  userName: string; // 呼ばれたい名前
  profession: string;
  role: string;
  purpose: string;
  workStyleResult: string;
  // Companion
  buddyName: string;
  // Colour labels A..H — user-editable names (index = slot order)
  categoryNames: string[];
  // Daily reminder notification
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  /** true なら外部の AI へは送らない。送る設定でも、毎回その場で確認する */
  aiOff?: boolean;
}

const DEFAULT: Prefs = {
  onboardingDone: false,
  accent: 'ai',
  userName: '',
  profession: '',
  role: '',
  purpose: '',
  workStyleResult: '',
  buddyName: '',
  categoryNames: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
  reminderEnabled: false,
  reminderHour: 21,
  reminderMinute: 0,
};

class PrefsStore extends Cell<Prefs> {
  constructor() {
    super(KEY, '設定', (saved) => ({ ...DEFAULT, ...(saved as Partial<Prefs> | null) }));
  }

  set(patch: Partial<Prefs>): Promise<void> {
    const done = this.change((now) => ({ ...now, ...patch }));
    // 保存できなくても、この画面の間は効かせる。はじめの画面から先へ進めなくなるのを防ぐ(知らせは出ている)
    done.catch(() => this.show({ ...this.getSnapshot(), ...patch }));
    return done;
  }
}

export const prefs = new PrefsStore();

export function usePrefs(): Prefs {
  return useCell(prefs);
}
