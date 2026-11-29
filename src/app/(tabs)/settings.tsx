import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Linking, Platform, ScrollView } from 'react-native';
import Purchases from 'react-native-purchases';
import { AppUpdatesCard } from '../../components/AppUpdates';
import { Card, H1, Muted, Row, Screen, SectionTitle, Segmented } from '../../components/ui';
import { deleteAccount } from '../../lib/api';
import { ENV } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { updateProfile } from '../../lib/ledger';
import { isPurchasesAvailable } from '../../lib/purchases';
import { computeTargets, MODE_PROGRAM } from '../../lib/targets.ts';
import { useAuth } from '../../providers/AuthProvider';
import { useEntitlement } from '../../providers/EntitlementProvider';
import { useTheme, type ThemePreference } from '../../providers/ThemeProvider';
import type { LedgerMode } from '../../types/intake.ts';

export default function Settings() {
  const { session, profile, setProfile, signOut } = useAuth();
  const { isPro, customerInfo } = useEntitlement();
  const { preference, setPreference } = useTheme();
  const [savingMode, setSavingMode] = useState(false);
  if (!profile || !session) return null;

  async function changeMode(mode: LedgerMode) {
    if (!profile || !session || mode === profile.mode) return;
    setSavingMode(true);
    try {
      const canRecompute = profile.sex && profile.birth_year && profile.height_cm && profile.weight_kg;
      const targets = canRecompute
        ? computeTargets({ sex: profile.sex!, birthYear: profile.birth_year!, heightCm: profile.height_cm!, weightKg: profile.weight_kg!, activity: profile.activity }, mode)
        : {};
      setProfile(await updateProfile(session.user.id, { mode, ...targets }));
      haptic.success();
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSavingMode(false);
    }
  }

  async function manageSubscription() {
    if (isPurchasesAvailable()) {
      try {
        await Purchases.showManageSubscriptions();
        return;
      } catch {}
    }
    const url = customerInfo?.managementURL ?? (Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions');
    Linking.openURL(url);
  }

  function confirmDelete() {
    haptic.warning();
    Alert.alert(
      'Delete account?',
      'This permanently deletes your account and your entire ledger. This cannot be undone.' +
        (isPro ? '\n\nYour App Store / Google Play subscription is not cancelled automatically — cancel it in your store account settings.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccount();
              await signOut();
            } catch (e) {
              Alert.alert('Deletion failed', e instanceof Error ? e.message : 'Please try again or contact support.');
            }
          },
        },
      ],
    );
  }

  const modes = (Object.keys(MODE_PROGRAM) as LedgerMode[]).map((m) => ({ value: m, label: MODE_PROGRAM[m].label.replace('Aggressive ', '') }));

  return (
    <Screen>
      <ScrollView contentContainerClassName="px-4 pb-16">
        <H1 className="mt-2">Settings</H1>

        <SectionTitle>Appearance</SectionTitle>
        <Segmented<ThemePreference>
          value={preference}
          onChange={setPreference}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />

        <SectionTitle>Protocol</SectionTitle>
        <Segmented value={profile.mode} onChange={changeMode} options={modes} />
        <Muted className="mt-2 px-1">{savingMode ? 'Recalculating targets…' : MODE_PROGRAM[profile.mode].blurb}</Muted>
        <Card className="mt-3 py-1">
          <Row label="Daily targets & caps" value={`${profile.calorie_target} kcal · ${profile.protein_target_g}g P`} onPress={() => router.push('/targets')} />
        </Card>

        <SectionTitle>Subscription</SectionTitle>
        <Card className="py-1">
          <Row label="Plan" value={isPro ? 'Pro' : 'Free'} />
          {isPro ? <Row label="Manage subscription" onPress={manageSubscription} /> : <Row label="Upgrade to Pro" onPress={() => router.push('/paywall')} />}
          <Row label="Restore purchases" onPress={() => router.push('/paywall')} />
        </Card>

        <SectionTitle>App</SectionTitle>
        <AppUpdatesCard />

        <SectionTitle>About</SectionTitle>
        <Card className="py-1">
          <Row label="Terms of Use" onPress={() => WebBrowser.openBrowserAsync(ENV.termsUrl)} />
          <Row label="Privacy Policy" onPress={() => WebBrowser.openBrowserAsync(ENV.privacyUrl)} />
        </Card>
        <Muted className="mt-2 px-1">
          Nutrition values are AI estimates for general wellness and may be inaccurate. ApexLedger is not a medical device and does not provide medical
          advice. Consult a qualified clinician for medical or dietary decisions.
        </Muted>

        <SectionTitle>Account</SectionTitle>
        <Card className="py-1">
          <Row label="Signed in as" value={session.user.email ?? 'Apple ID'} />
          <Row label="Sign out" onPress={signOut} />
          <Row label="Delete account" destructive onPress={confirmDelete} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
