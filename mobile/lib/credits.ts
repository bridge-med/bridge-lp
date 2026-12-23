// Coin (credit) system for "managed AI": users buy coins and spend them per
// generation, instead of bringing their own API key. The actual generation
// (server-side with the developer's key) is added later via a backend proxy —
// this module is the balance + economy, designed for that swap.
//
// New users get a few free coins to try. Real top-ups become consumable IAP
// (RevenueCat) that credit the balance after a server-verified receipt.

import { Cell, useCell } from './store';

const KEY = 'bridge-daily:coins';
const STARTER = 3; // free coins on first run (registration bonus to try AI)

export const GEN_COST = 1; // light generation: タスク化・メモ整理
export const GEN_COST_HEAVY = 2; // heavy generation: ふりかえり・キャリア変換・働き方分析
export const LANG_COST = 1; // language conversion (study card)

export const COIN_PACKS: { id: string; coins: number; price: string; perGen: string; best?: boolean }[] = [
  { id: 'coins_10', coins: 10, price: '¥240', perGen: '24円/回' },
  { id: 'coins_30', coins: 30, price: '¥600', perGen: '20円/回', best: true },
  { id: 'coins_100', coins: 100, price: '¥1,600', perGen: '16円/回' },
];

class Credits extends Cell<number> {
  constructor() {
    super(KEY, 'コイン', (saved) => (saved === null ? STARTER : (saved as number)), Number.isFinite);
  }

  add(n: number): Promise<void> {
    return this.change((balance) => balance + n);
  }

  /** Returns true if there were enough coins (and they were spent). */
  async spend(n: number): Promise<boolean> {
    let ok = false;
    await this.change((balance) => {
      ok = balance >= n;
      return ok ? balance - n : balance;
    });
    return ok;
  }
}

export const credits = new Credits();

export function useCoins(): number {
  return useCell(credits);
}
