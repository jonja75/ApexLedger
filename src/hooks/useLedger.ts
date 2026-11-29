import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { haptic } from '../lib/haptics';
import { ledgerStore, type DayData } from '../lib/ledgerStore';

/** A day's ledger from the shared store: shows the last known entries instantly, then refreshes on focus. */
export function useLedger(localDate: string) {
  const [data, setData] = useState<DayData | null>(() => ledgerStore.peek(localDate));
  const [loading, setLoading] = useState(() => !ledgerStore.peek(localDate));
  const [error, setError] = useState<string | null>(null);
  const current = useRef(localDate);
  current.current = localDate;

  useEffect(() => {
    const cached = ledgerStore.peek(localDate);
    setData(cached);
    setLoading(!cached);
    return ledgerStore.subscribe((d) => {
      if (d === localDate || d === '*') setData(ledgerStore.peek(localDate));
    });
  }, [localDate]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      await ledgerStore.load(localDate);
    } catch (err) {
      if (current.current === localDate) setError(err instanceof Error ? err.message : 'Failed to load ledger');
    } finally {
      if (current.current === localDate) setLoading(false);
    }
  }, [localDate]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  return { ledger: data?.ledger ?? null, entries: data?.entries ?? [], loading, error, refresh };
}

/** Delete handler for entry cards: removes instantly, restores and explains if the server refuses. */
export function useDeleteEntry(localDate: string) {
  return useCallback(
    async (id: string) => {
      try {
        await ledgerStore.remove(localDate, id);
        haptic.success();
      } catch (e) {
        haptic.error();
        Alert.alert("Couldn't delete", e instanceof Error ? e.message : 'Please try again.');
        throw e;
      }
    },
    [localDate],
  );
}
