import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import type { PurchasesOffering, PurchasesPackage } from 'react-native-purchases';
import { Button, Muted, Pill, Screen } from '../components/ui';
import { ENV } from '../lib/env';
import { haptic } from '../lib/haptics';
import { getCurrentOffering, hasPro, isPurchasesAvailable, purchase, restore, trialEligible } from '../lib/purchases';
import { useEntitlement } from '../providers/EntitlementProvider';

const FEATURES = [
  ['AI day review', 'Spots the calorie-dense, low-protein leaks in your day and suggests high-protein swaps for what you have left.'],
  ['Unlimited photo scans', 'Labels and plated meals, with hidden-fat clarification.'],
  ['Usuals', 'One-tap logging for the meals you repeat.'],
] as const;

function periodLabel(pkg: PurchasesPackage) {
  return pkg.packageType === 'ANNUAL' ? 'year' : pkg.packageType === 'MONTHLY' ? 'month' : pkg.product.subscriptionPeriod ?? 'period';
}

export default function Paywall() {
  const { applyCustomerInfo, refresh, isPro } = useEntitlement();
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [selected, setSelected] = useState<PurchasesPackage | null>(null);
  const [eligible, setEligible] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<null | 'buy' | 'restore'>(null);

  useEffect(() => {
    (async () => {
      try {
        const o = await getCurrentOffering();
        setOffering(o);
        const pkgs = o?.availablePackages ?? [];
        setSelected(pkgs.find((p) => p.packageType === 'ANNUAL') ?? pkgs[0] ?? null);
        const flags = await Promise.all(pkgs.map(async (p) => [p.identifier, await trialEligible(p).catch(() => false)] as const));
        setEligible(Object.fromEntries(flags));
      } catch {
        // Offerings unavailable (no network / store); UI shows fallback.
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function buy() {
    if (!selected) return;
    setBusy('buy');
    try {
      const info = await purchase(selected);
      if (info) {
        applyCustomerInfo(info);
        if (hasPro(info)) {
          haptic.success();
          router.back();
        }
      }
    } catch (e) {
      haptic.error();
      Alert.alert('Purchase failed', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function doRestore() {
    setBusy('restore');
    try {
      const info = await restore();
      applyCustomerInfo(info);
      await refresh();
      if (hasPro(info)) {
        haptic.success();
        Alert.alert('Restored', 'Your Pro subscription is active.');
        router.back();
      } else Alert.alert('Nothing to restore', 'No active subscription was found for this Apple ID / Google account.');
    } catch (e) {
      Alert.alert('Restore failed', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  }

  const pkgs = offering?.availablePackages ?? [];
  const trial = selected ? eligible[selected.identifier] : false;

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerClassName="px-5 pb-8 pt-4">
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} hitSlop={16} className="self-end">
          <Text className="text-[28px] text-gray-400">×</Text>
        </Pressable>
        <Pill label="ApexLedger Pro" tone="pro" />
        <Text className="mt-3 text-[34px] font-bold leading-10 tracking-tight text-ink-950 dark:text-white">Every gram, audited.</Text>

        <View className="mt-6 gap-4">
          {FEATURES.map(([t, d]) => (
            <View key={t} className="flex-row gap-3">
              <Text className="text-[18px] text-emerald-500">●</Text>
              <View className="flex-1">
                <Text className="text-[16px] font-semibold text-ink-950 dark:text-white">{t}</Text>
                <Muted>{d}</Muted>
              </View>
            </View>
          ))}
        </View>

        <View className="mt-8 gap-3">
          {loading ? <ActivityIndicator /> : null}
          {!loading && !pkgs.length ? (
            <Muted className="text-center">
              {isPurchasesAvailable() ? 'Subscriptions are temporarily unavailable. Please try again later.' : 'Subscriptions are available in the iOS and Android apps.'}
            </Muted>
          ) : null}
          {pkgs.map((p) => {
            const active = selected?.identifier === p.identifier;
            const annual = p.packageType === 'ANNUAL';
            return (
              <Pressable
                key={p.identifier}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => {
                  haptic.select();
                  setSelected(p);
                }}
                className={`rounded-3xl border-2 p-4 ${active ? 'border-emerald-500 bg-emerald-500/10' : 'border-paper-200 bg-white dark:border-ink-800 dark:bg-ink-850'}`}
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-[17px] font-bold text-ink-950 dark:text-white">{annual ? 'Annual' : 'Monthly'}</Text>
                  {annual && p.product.pricePerMonthString ? <Pill label={`${p.product.pricePerMonthString}/mo`} tone="good" /> : null}
                </View>
                <Text className="mt-1 text-[15px] text-gray-600 dark:text-gray-300">
                  {p.product.priceString} per {periodLabel(p)}
                  {eligible[p.identifier] ? ' after 7-day free trial' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {selected ? (
          <Button
            className="mt-6"
            title={trial ? 'Start 7-day free trial' : `Subscribe for ${selected.product.priceString}/${periodLabel(selected)}`}
            onPress={buy}
            loading={busy === 'buy'}
            disabled={!!busy || isPro}
          />
        ) : null}
        <Button className="mt-2" title="Restore purchases" variant="ghost" onPress={doRestore} loading={busy === 'restore'} disabled={!!busy} />

        <Muted className="mt-4 text-center text-[11px] leading-4">
          {trial && selected
            ? `Free for 7 days, then ${selected.product.priceString} per ${periodLabel(selected)}. `
            : ''}
          Payment is charged to your Apple ID or Google Play account at confirmation of purchase{trial ? ' (after the trial ends)' : ''}. Subscriptions renew
          automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel any time in your account settings.
        </Muted>
        <View className="mt-3 flex-row justify-center gap-6">
          <Text className="text-[12px] text-gray-500 underline" onPress={() => WebBrowser.openBrowserAsync(ENV.termsUrl)}>
            Terms of Use (EULA)
          </Text>
          <Text className="text-[12px] text-gray-500 underline" onPress={() => WebBrowser.openBrowserAsync(ENV.privacyUrl)}>
            Privacy Policy
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}
