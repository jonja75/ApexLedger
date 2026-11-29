import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, Card, H1, Muted, Pill, Screen, SectionTitle } from '../components/ui';
import { ApiError, runAudit } from '../lib/api';
import { localDateString } from '../lib/date';
import { haptic } from '../lib/haptics';
import { fetchLatestAudit } from '../lib/ledger';
import { MODE_PROGRAM } from '../lib/targets.ts';
import { useAuth } from '../providers/AuthProvider';
import { useEntitlement } from '../providers/EntitlementProvider';
import type { AuditResult } from '../types/intake.ts';

const VERDICT = {
  on_track: { label: 'On track', tone: 'good' },
  at_risk: { label: 'At risk', tone: 'warn' },
  off_track: { label: 'Off track', tone: 'over' },
} as const;

const signed = (n: number, unit: string) => `${n > 0 ? '+' : ''}${Math.round(n)}${unit}`;

export default function Audit() {
  const { profile } = useAuth();
  const { isPro } = useEntitlement();
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [busy, setBusy] = useState(false);
  const today = localDateString();

  useFocusEffect(
    useCallback(() => {
      if (isPro) fetchLatestAudit(today).then(setAudit).catch(() => {});
    }, [isPro, today]),
  );

  async function run() {
    setBusy(true);
    try {
      const res = await runAudit(today);
      setAudit(res);
      if (res.verdict === 'on_track') haptic.success();
      else haptic.warning();
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError && e.isPaywall) router.push('/paywall');
      else Alert.alert('Audit failed', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerClassName="px-4 pb-16">
        <View className="mt-2 flex-row items-center justify-between">
          <H1>Day review</H1>
          <Button title="Done" variant="ghost" onPress={() => router.back()} />
        </View>
        <Muted className="mt-1">
          An AI read of today&apos;s ledger: scans it against your {profile ? MODE_PROGRAM[profile.mode].label : ''} protocol for calorie-dense, low-protein leaks.
        </Muted>

        {!isPro ? (
          <Card className="mt-5 gap-3">
            <Pill label="Pro" tone="pro" />
            <Text className="text-[18px] font-bold text-ink-950 dark:text-white">Find the leaks in your day</Text>
            <Muted>Identifies nuts, fruit-sugar creep, yolks and sauces eating your runway, then rebuilds the rest of your day around high-protein swaps.</Muted>
            <Button title="Start 7-day free trial" onPress={() => router.push('/paywall')} />
          </Card>
        ) : (
          <Button title={audit ? 'Re-run audit' : 'Run audit'} onPress={run} loading={busy} className="mt-5" />
        )}

        {audit ? (
          <Animated.View entering={FadeInDown.springify().damping(18)}>
            <Card className="mt-5 gap-2">
              <Pill label={VERDICT[audit.verdict].label} tone={VERDICT[audit.verdict].tone} />
              <Text className="text-[18px] font-bold leading-6 text-ink-950 dark:text-white">{audit.headline}</Text>
              {audit.guardrail_flags.map((f) => (
                <Text key={f} className="text-[13px] text-amber-700 dark:text-amber-300">
                  ⚠︎ {f}
                </Text>
              ))}
            </Card>

            {audit.leaks.length ? <SectionTitle>Leaks</SectionTitle> : null}
            {audit.leaks.map((l, i) => (
              <Card key={`${l.item_name}-${i}`} className="mb-2 gap-1">
                <View className="flex-row items-center justify-between">
                  <Text className="flex-1 pr-2 text-[15px] font-semibold text-ink-950 dark:text-white">{l.item_name}</Text>
                  <Pill label={l.severity} tone={l.severity === 'high' ? 'over' : l.severity === 'medium' ? 'warn' : 'neutral'} />
                </View>
                <Muted>
                  {Math.round(l.calories)} kcal · {Math.round(l.protein_g)}g protein · {l.protein_per_100kcal.toFixed(1)}g P/100kcal
                </Muted>
                <Text className="text-[14px] leading-5 text-gray-700 dark:text-gray-300">{l.reason}</Text>
              </Card>
            ))}

            {audit.swaps.length ? <SectionTitle>Swaps</SectionTitle> : null}
            {audit.swaps.map((s, i) => (
              <Card key={`${s.replace}-${i}`} className="mb-2 gap-1.5">
                <Text className="text-[15px] text-ink-950 dark:text-white">
                  <Text className="text-gray-500 line-through">{s.replace}</Text> → <Text className="font-semibold">{s.with}</Text>
                </Text>
                <View className="flex-row gap-2">
                  <Pill label={signed(s.calories_delta, ' kcal')} tone={s.calories_delta <= 0 ? 'good' : 'warn'} />
                  <Pill label={signed(s.protein_delta_g, 'g P')} tone={s.protein_delta_g >= 0 ? 'good' : 'warn'} />
                </View>
                <Muted>{s.rationale}</Muted>
              </Card>
            ))}

            <SectionTitle>Runway plan</SectionTitle>
            <Card className="gap-2">
              <View className="flex-row gap-3">
                <Pill label={`${Math.round(audit.runway_plan.remaining_calories)} kcal left`} tone="neutral" />
                <Pill label={`${Math.round(audit.runway_plan.remaining_protein_g)}g protein to go`} tone="neutral" />
              </View>
              <Text className="text-[15px] leading-6 text-ink-950 dark:text-gray-100">{audit.runway_plan.suggestion}</Text>
            </Card>
            <Muted className="mt-4 text-center">AI-generated guidance for general wellness. Not medical advice.</Muted>
          </Animated.View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
