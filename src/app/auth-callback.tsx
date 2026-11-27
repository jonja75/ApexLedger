import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { supabase } from '../lib/supabase';

// Deep-link landing for apexledger://auth-callback.
// - Email confirmation links arrive here with ?code=… (PKCE): exchange it so the user is signed in.
// - Google OAuth is exchanged in sign-in.tsx; if the link also lands here, the code is already used and we just continue.
export default function AuthCallback() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [done, setDone] = useState(!code);

  useEffect(() => {
    if (!code) return;
    supabase.auth
      .exchangeCodeForSession(code)
      .catch(() => {})
      .finally(() => setDone(true));
  }, [code]);

  if (!done) {
    return (
      <View className="flex-1 items-center justify-center bg-paper-100 dark:bg-ink-950">
        <ActivityIndicator />
      </View>
    );
  }
  return <Redirect href="/" />;
}
