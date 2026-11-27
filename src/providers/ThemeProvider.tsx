import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'nativewind';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { palette, type Palette } from '../theme/palette';

export type ThemePreference = 'system' | 'light' | 'dark';
const KEY = 'apexledger.theme';

interface ThemeCtx {
  preference: ThemePreference;
  scheme: 'light' | 'dark';
  colors: Palette;
  setPreference: (p: ThemePreference) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { colorScheme, setColorScheme } = useColorScheme();
  const [preference, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') {
          setPref(v);
          setColorScheme(v);
        }
      })
      .catch(() => {});
  }, [setColorScheme]);

  const setPreference = useCallback(
    (p: ThemePreference) => {
      setPref(p);
      setColorScheme(p);
      AsyncStorage.setItem(KEY, p).catch(() => {});
    },
    [setColorScheme],
  );

  const scheme: 'light' | 'dark' = colorScheme === 'light' ? 'light' : 'dark';
  const value = useMemo(() => ({ preference, scheme, colors: palette[scheme], setPreference }), [preference, scheme, setPreference]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used within ThemeProvider');
  return v;
}
