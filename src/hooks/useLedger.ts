import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { fetchDailyLedger, fetchEntries } from '../lib/ledger';
import type { DailyLedger, IntakeEntry } from '../types/intake.ts';

export function useLedger(localDate: string) {
  const [ledger, setLedger] = useState<DailyLedger | null>(null);
  const [entries, setEntries] = useState<IntakeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++reqId.current;
    setError(null);
    try {
      const [l, e] = await Promise.all([fetchDailyLedger(localDate), fetchEntries(localDate)]);
      if (id !== reqId.current) return;
      setLedger(l);
      setEntries(e);
    } catch (err) {
      if (id === reqId.current) setError(err instanceof Error ? err.message : 'Failed to load ledger');
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [localDate]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  return { ledger, entries, loading, error, refresh, setEntries };
}
