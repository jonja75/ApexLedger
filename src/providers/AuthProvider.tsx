import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { draftStore } from '../lib/draftStore';
import { fetchProfile } from '../lib/ledger';
import { ledgerStore } from '../lib/ledgerStore';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types/intake.ts';

interface AuthCtx {
  session: Session | null;
  profile: Profile | null;
  initializing: boolean;
  refreshProfile: () => Promise<void>;
  setProfile: (p: Profile) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) return setProfile(null);
    try {
      setProfile(await fetchProfile(s.user.id));
    } catch (e) {
      console.warn('profile_load_failed', e);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadProfile(data.session);
      setInitializing(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT') {
        ledgerStore.clear();
        draftStore.clear();
      }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') loadProfile(s);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthCtx>(
    () => ({
      session,
      profile,
      initializing,
      refreshProfile: () => loadProfile(session),
      setProfile,
      signOut: async () => {
        await supabase.auth.signOut();
      },
    }),
    [session, profile, initializing, loadProfile],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used within AuthProvider');
  return v;
}
