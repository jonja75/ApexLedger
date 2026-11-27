import type { CustomerInfo } from 'react-native-purchases';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchServerEntitlement } from '../lib/ledger';
import { configurePurchases, getCustomerInfo, hasPro, onCustomerInfo, resetPurchases } from '../lib/purchases';
import { useAuth } from './AuthProvider';

interface EntitlementCtx {
  isPro: boolean;
  loading: boolean;
  customerInfo: CustomerInfo | null;
  refresh: () => Promise<void>;
  applyCustomerInfo: (info: CustomerInfo | null) => void;
}

const Ctx = createContext<EntitlementCtx | null>(null);

/**
 * Pro status = RevenueCat SDK (instant after purchase) OR the server-side entitlement row written by
 * the webhook (source of truth for the Edge Function). Either grants UI access; the server enforces.
 */
export function EntitlementProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [serverPro, setServerPro] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [info, server] = await Promise.all([getCustomerInfo().catch(() => null), fetchServerEntitlement().catch(() => false)]);
    setCustomerInfo(info);
    setServerPro(server);
  }, [userId]);

  useEffect(() => {
    let unsub = () => {};
    (async () => {
      setLoading(true);
      if (!userId) {
        await resetPurchases();
        setCustomerInfo(null);
        setServerPro(false);
        setLoading(false);
        return;
      }
      try {
        await configurePurchases(userId);
        unsub = onCustomerInfo(setCustomerInfo);
        await refresh();
      } catch (e) {
        console.warn('entitlement_init_failed', e);
      } finally {
        setLoading(false);
      }
    })();
    return () => unsub();
  }, [userId, refresh]);

  const value = useMemo(
    () => ({ isPro: hasPro(customerInfo) || serverPro, loading, customerInfo, refresh, applyCustomerInfo: setCustomerInfo }),
    [customerInfo, serverPro, loading, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEntitlement(): EntitlementCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useEntitlement must be used within EntitlementProvider');
  return v;
}
