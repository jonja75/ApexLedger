import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Button, Card, H1, Muted, Pill, Screen, SectionTitle } from '../../components/ui';
import { useLedger } from '../../hooks/useLedger';
import { localDateString, shiftDate } from '../../lib/date';
import { adviceFor, EMPTY_TOTALS, evaluateDay, isPerfect, score, summariseWeek, type DayTotals } from '../../lib/goals.ts';
import { fetchLedgerRange } from '../../lib/ledger';
import { MODE_PROGRAM } from '../../lib/targets.ts';
import { useAuth } from '../../providers/AuthProvider';
import { useEntitlement } from '../../providers/EntitlementProvider';
import { useTheme } from '../../providers/ThemeProvider';
import { statusColor } from '../../theme/palette';
import type { DailyLedger } from '../../types/intake.ts';

const toTotals = (l: DailyLedger | null): DayTotals =>
  l
    ? {
        calories: l.calories,
        protein_g: l.protein_g,
        fiber_g: l.fiber_g,
        saturated_fat_g: l.saturated_fat_g,
        refined_added_sugar_g: l.refined_added_sugar_g,
        salt_g: l.salt_g,
        water_ml: l.water_ml,
        caffeine_drinks: l.caffeine_drinks,
        plant_points: l.plant_points,
      }
    : EMPTY_TOTALS;

const dayLetter = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'narrow' });
};

const fmt = (n: number, unit: string) => `${Number.isInteger(n) || Math.abs(n) >= 100 ? Math.round(n) : n.toFixed(1)}${unit}`;

export default function Goals() {
  const { profile } = useAuth();
  const { isPro } = useEntitlement();
  const { colors } = useTheme();
  const today = localDateString();
  const { ledger, entries, refresh } = useLedger(today);
  const [week, setWeek] = useState<DailyLedger[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadWeek = useCallback(async () => {
    try {
      setWeek(await fetchLedgerRange(shiftDate(today, -6), today));
    } catch {
      // Keep the last good week on a network blip.
    }
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      loadWeek();
    }, [loadWeek]),
  );

  const totals = useMemo(() => toTotals(ledger), [ledger]);
  if (!profile) return null;

  const goals = evaluateDay(totals, profile);
  const s = score(goals);
  const tips = adviceFor(totals, profile, entries.length);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(today, i - 6);
    // Today comes from the live ledger so it updates as soon as something is logged or deleted.
    const row = date === today ? (entries.length ? ledger : null) : (week.find((w) => w.local_date === date) ?? null);
    return { date, totals: row ? toTotals(row) : null };
  });
  const w = summariseWeek(days, profile);

  return (
    <Screen>
      <ScrollView
        contentContainerClassName="px-4 pb-16"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.emerald}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([refresh(), loadWeek()]);
              setRefreshing(false);
            }}
          />
        }
      >
        <H1 className="mt-2">Goals</H1>
        <Muted className="mt-1">Daily goal: hit every target. Weekly goal: {w.goal} perfect days out of 7.</Muted>

        <Card className="mt-5 gap-3">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-[13px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Today</Text>
              <Text className="text-[28px] font-bold text-ink-950 dark:text-white" style={{ fontVariant: ['tabular-nums'] }}>
                {s.hit}/{s.total} <Text className="text-[16px] font-semibold text-gray-500">targets</Text>
              </Text>
            </View>
            <Pill label={isPerfect(goals) ? 'Perfect day' : MODE_PROGRAM[profile.mode].label} tone={isPerfect(goals) ? 'good' : 'neutral'} />
          </View>
          <View className="h-2 flex-row gap-1">
            {goals.map((g) => (
              <View key={g.key} className="flex-1 rounded-full" style={{ backgroundColor: g.hit ? colors.emerald : colors.track }} />
            ))}
          </View>
          <View>
            {goals.map((g) => (
              <View key={g.key} className="flex-row items-center gap-3 border-b border-paper-200 py-2.5 last:border-b-0 dark:border-ink-800">
                <Ionicons
                  name={g.hit ? 'checkmark-circle' : g.status === 'over' ? 'close-circle' : 'ellipse-outline'}
                  size={20}
                  color={g.hit ? colors.emerald : statusColor(colors, g.status)}
                />
                <Text className="flex-1 text-[15px] text-ink-950 dark:text-white">{g.label}</Text>
                <View className="items-end">
                  <Text className="text-[14px] font-semibold text-ink-950 dark:text-white" style={{ fontVariant: ['tabular-nums'] }}>
                    {fmt(g.value, g.unit)} <Text className="font-normal text-gray-500">{g.kind === 'cap' ? '≤' : g.kind === 'band' ? 'of' : '/'} {fmt(g.target, g.unit)}</Text>
                  </Text>
                  <Muted>{g.detail}</Muted>
                </View>
              </View>
            ))}
          </View>
        </Card>

        <SectionTitle>What to do next</SectionTitle>
        <Card className="gap-2.5">
          {tips.map((t) => (
            <View key={t} className="flex-row gap-2">
              <Text className="text-[15px] text-emerald-600 dark:text-emerald-400">→</Text>
              <Text className="flex-1 text-[15px] leading-6 text-ink-950 dark:text-gray-100">{t}</Text>
            </View>
          ))}
          <Button title="Log something" variant="secondary" onPress={() => router.navigate('/log')} className="mt-1" />
        </Card>

        <SectionTitle right={<Muted>{w.streak ? `🔥 ${w.streak}-day streak` : ''}</Muted>}>This week</SectionTitle>
        <Card className="gap-4">
          <View className="flex-row items-center justify-between">
            <Text className="text-[16px] font-semibold text-ink-950 dark:text-white">
              {w.perfectDays}/{w.goal} perfect days
            </Text>
            <Pill label={w.perfectDays >= w.goal ? 'Weekly goal hit' : `${w.goal - w.perfectDays} to go`} tone={w.perfectDays >= w.goal ? 'good' : 'neutral'} />
          </View>
          <View className="flex-row justify-between">
            {w.days.map((d) => {
              const fill = d.logged ? d.hit / d.total : 0;
              const bg = d.perfect ? colors.emerald : d.logged ? (fill >= 0.67 ? colors.amber : colors.rose) : colors.track;
              return (
                <View key={d.date} className="items-center gap-1.5" accessibilityLabel={`${d.date}: ${d.logged ? `${d.hit} of ${d.total} targets` : 'nothing logged'}`}>
                  <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: bg, opacity: d.logged || d.date === today ? 1 : 0.6 }}>
                    <Text className="text-[12px] font-bold" style={{ color: d.logged ? '#07090C' : colors.textMuted }}>
                      {d.perfect ? '✓' : d.logged ? d.hit : '–'}
                    </Text>
                  </View>
                  <Muted className={d.date === today ? 'font-bold' : ''}>{dayLetter(d.date)}</Muted>
                </View>
              );
            })}
          </View>
          {w.hitRate[0] && w.hitRate[0].logged ? (
            <View className="gap-1.5">
              <Muted>Days each target was hit ({w.hitRate[0].logged} logged)</Muted>
              {w.hitRate.map((h) => (
                <View key={h.key} className="flex-row items-center gap-3">
                  <Text className="w-28 text-[13px] text-ink-950 dark:text-gray-200">{h.label}</Text>
                  <View className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: colors.track }}>
                    <View className="h-full rounded-full" style={{ width: `${(h.hit / Math.max(1, h.logged)) * 100}%`, backgroundColor: colors.emerald }} />
                  </View>
                  <Muted className="w-8 text-right">
                    {h.hit}/{h.logged}
                  </Muted>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(isPro ? '/review' : '/paywall')}
          className="mt-6 flex-row items-center gap-3 rounded-3xl border border-paper-200 bg-white p-4 active:opacity-70 dark:border-ink-800 dark:bg-ink-850"
        >
          <Ionicons name="analytics" size={22} color={colors.emerald} />
          <View className="flex-1">
            <Text className="text-[15px] font-semibold text-ink-950 dark:text-white">AI day review</Text>
            <Muted>Find what&apos;s eating your calories and get high-protein swaps.</Muted>
          </View>
          {isPro ? <Text className="text-gray-400">›</Text> : <Pill label="Pro" tone="pro" />}
        </Pressable>
        <Muted className="mt-4 text-center">General wellness guidance. Not medical advice.</Muted>
      </ScrollView>
    </Screen>
  );
}
