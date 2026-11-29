// One shared, in-memory copy of each day's ledger so every screen (Today, Log, Goals) shows the same
// entries instantly when you switch tabs, instead of each screen keeping its own copy that starts empty.
import type { DailyLedger, IntakeEntry } from '../types/intake.ts';
import { deleteEntry, fetchDailyLedger, fetchEntries } from './ledger';

export type DayData = { ledger: DailyLedger | null; entries: IntakeEntry[] };

const cache = new Map<string, DayData>();
const seq = new Map<string, number>();
const listeners = new Set<(date: string) => void>();
const emit = (date: string) => listeners.forEach((l) => l(date));

export const ledgerStore = {
  peek(date: string): DayData | null {
    return cache.get(date) ?? null;
  },

  /** Fetches the day from the server. Only the newest request for a date is allowed to write the cache. */
  async load(date: string): Promise<DayData | null> {
    const id = (seq.get(date) ?? 0) + 1;
    seq.set(date, id);
    const [ledger, entries] = await Promise.all([fetchDailyLedger(date), fetchEntries(date)]);
    if (seq.get(date) !== id) return cache.get(date) ?? null;
    const data = { ledger, entries };
    cache.set(date, data);
    emit(date);
    return data;
  },

  /** Removes an entry straight away, deletes it on the server, then reloads the day's totals. */
  async remove(date: string, entryId: string): Promise<void> {
    const before = cache.get(date);
    if (before) {
      cache.set(date, { ...before, entries: before.entries.filter((e) => e.id !== entryId) });
      emit(date);
    }
    try {
      await deleteEntry(entryId);
    } catch (e) {
      if (before) {
        cache.set(date, before);
        emit(date);
      }
      throw e;
    }
    await ledgerStore.load(date).catch(() => {});
  },

  subscribe(l: (date: string) => void): () => void {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  clear() {
    cache.clear();
    seq.clear();
    emit('*');
  },
};
