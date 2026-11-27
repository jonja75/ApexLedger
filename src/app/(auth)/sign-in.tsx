import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Input, Muted, Screen, Segmented } from '../../components/ui';
import { ENV } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../providers/ThemeProvider';

WebBrowser.maybeCompleteAuthSession();

export default function SignIn() {
  const { scheme } = useTheme();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<null | 'apple' | 'google' | 'email'>(null);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);

  const fail = (e: unknown) => {
    haptic.error();
    Alert.alert('Sign-in failed', e instanceof Error ? e.message : 'Please try again.');
  };

  async function signInWithApple() {
    setBusy('apple');
    try {
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!cred.identityToken) throw new Error('No identity token from Apple.');
      const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken, nonce: rawNonce });
      if (error) throw error;
      // Apple only shares the name on the very first authorisation — persist it.
      const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ');
      if (name && data.user) {
        await supabase.auth.updateUser({ data: { full_name: name } });
        await supabase.from('profiles').update({ display_name: name }).eq('id', data.user.id);
      }
      haptic.success();
    } catch (e: any) {
      if (e?.code !== 'ERR_REQUEST_CANCELED') fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function signInWithGoogle() {
    setBusy('google');
    try {
      const redirectTo = Linking.createURL('auth-callback');
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
      if (error || !data.url) throw error ?? new Error('Could not start Google sign-in.');
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type !== 'success') return;
      const url = new URL(res.url);
      const code = url.searchParams.get('code');
      const errDesc = url.searchParams.get('error_description');
      if (errDesc) throw new Error(errDesc);
      if (!code) throw new Error('Missing authorisation code.');
      const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
      if (exErr) throw exErr;
      haptic.success();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function submitEmail() {
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
      haptic.warning();
      return Alert.alert('Check your details', 'Enter a valid email and a password of at least 8 characters.');
    }
    setBusy('email');
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: Linking.createURL('auth-callback') } });
        if (error) throw error;
        if (!data.session) Alert.alert('Confirm your email', 'We sent you a confirmation link. Open it on this device, then sign in.');
      }
      haptic.success();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="flex-grow justify-between px-6 pb-6 pt-16" keyboardShouldPersistTaps="handled">
          <View>
            <View className="mb-6 h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500">
              <Text className="text-2xl font-black text-ink-950">A</Text>
            </View>
            <Text className="text-[40px] font-bold leading-[44px] tracking-tight text-ink-950 dark:text-white">ApexLedger</Text>
            <Text className="mt-3 text-[17px] leading-6 text-gray-600 dark:text-gray-400">
              Body recomposition telemetry with cardiovascular and gut-health guardrails.
            </Text>
          </View>

          <View className="mt-12 gap-3">
            {appleAvailable ? (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={16}
                style={{ height: 52, opacity: busy ? 0.5 : 1 }}
                onPress={busy ? () => {} : signInWithApple}
              />
            ) : null}
            {ENV.googleSignInEnabled ? (
              <Button title="Continue with Google" variant="secondary" onPress={signInWithGoogle} loading={busy === 'google'} disabled={!!busy} />
            ) : null}

            <View className="my-3 flex-row items-center gap-3">
              <View className="h-px flex-1 bg-paper-300 dark:bg-ink-700" />
              <Muted>or use email</Muted>
              <View className="h-px flex-1 bg-paper-300 dark:bg-ink-700" />
            </View>
            <Segmented value={mode} onChange={setMode} options={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]} />
            <Input placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" value={email} onChangeText={setEmail} />
            <Input
              placeholder="Password (8+ characters)"
              secureTextEntry
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              textContentType={mode === 'signin' ? 'password' : 'newPassword'}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={submitEmail}
            />
            <Button title={mode === 'signin' ? 'Sign in' : 'Create account'} onPress={submitEmail} loading={busy === 'email'} disabled={!!busy} />

            <Muted className="mt-4 text-center">
              By continuing you agree to the{' '}
              <Text className="underline" onPress={() => WebBrowser.openBrowserAsync(ENV.termsUrl)}>Terms</Text> and{' '}
              <Text className="underline" onPress={() => WebBrowser.openBrowserAsync(ENV.privacyUrl)}>Privacy Policy</Text>.
            </Muted>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
