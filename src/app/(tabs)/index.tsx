import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { EntryCard } from '../../components/EntryCard';
import { MetricBar } from '../../components/MetricBar';
import { Ring } from '../../components/Ring';
import { Button, Card, H1, Muted, Pill, Screen, SectionTitle } from '../../components/ui';
import { useDeleteEntry, useLedger } from '../../hooks/useLedger';
import { formatDayLabel, localDateString, shiftDate } from '../../lib/date';
import { draftStore } from '../../lib/draftStore';
import { evaluateDay, score } from '../../lib/goals.ts';
import { haptic } from '../../lib/haptics';
import { capStatus, floorStatus, MODE_PROGRAM, pct, refinedSugarCapG } from '../../lib/targets.ts';
import { useAuth } from '../../providers/AuthProvider';
import { useTheme } from '../../providers/ThemeProvider';
import { statusColor } from '../../theme/palette';

export default function Today() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const today = localDateString();
  const [date, setDate] = useState(today);
  const { ledger, entries, loading, error, refresh } = useLedger(date);
  const remove = useDeleteEntry(date);
  const [refreshing, setRefreshing] = useState(false);
  const [unsaved, setUnsaved] = useState(() => draftStore.get().pending);
  useEffect(() => draftStore.subscribe((d) => setUnsaved(d.pending)), []);

  const v = useMemo(
    () => ({
      calories: ledger?.calories ?? 0,
      protein: ledger?.protein_g ?? 0,
      fiber: ledger?.fiber_g ?? 0,
      satFat: ledger?.saturated_fat_g ?? 0,
      sugar: ledger?.refined_added_sugar_g ?? 0,
      natural: ledger?.natural_dairy_fruit_sugar_g ?? 0,
      salt: ledger?.salt_g ?? 0,
      water: ledger?.water_ml ?? 0,
      caffeine: ledger?.caffeine_drinks ?? 0,
      plants: ledger?.plant_points ?? 0,
      species: ledger?.plant_species ?? [],
    }),
    [ledger],
  );

  if (!profile) return null;
  const sugarCap = refinedSugarCapG(profile.calorie_target, profile.refined_sugar_cap_pct);
  const calStatus = capStatus(v.calories, profile.calorie_target);
  const proteinStatus = floorStatus(v.protein, profile.protein_target_g);
  const plantStatus = floorStatus(v.plants, profile.plant_target);
  const runway = Math.round(profile.calorie_target - v.calories);

  const dayScore = score(
    evaluateDay(
      {
        calories: v.calories,
        protein_g: v.protein,
        fiber_g: v.fiber,
        saturated_fat_g: v.satFat,
        refined_added_sugar_g: v.sugar,
        salt_g: v.salt,
        water_ml: v.water,
        caffeine_drinks: v.caffeine,
        plant_points: v.plants,
      },
      profile,
    ),
  );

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
              await refresh();
              setRefreshing(false);
            }}
          />
        }
      >
        <View className="mt-2 flex-row items-center justify-between">
          <Pressable accessibilityLabel="Previous day" hitSlop={12} onPress={() => { haptic.select(); setDate((d) => shiftDate(d, -1)); }}>
            <Text className="px-2 text-2xl text-gray-400">‹</Text>
          </Pressable>
          <View className="items-center">
            <H1>{formatDayLabel(date, today)}</H1>
            <Pill label={MODE_PROGRAM[profile.mode].label} tone="neutral" />
          </View>
          <Pressable accessibilityLabel="Next day" hitSlop={12} disabled={date >= today} onPress={() => { haptic.select(); setDate((d) => shiftDate(d, 1)); }}>
            <Text className={`px-2 text-2xl ${date >= today ? 'text-transparent' : 'text-gray-400'}`}>›</Text>
          </Pressable>
        </View>

        {unsaved && date === today ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/log')}
            className="mt-4 flex-row items-center justify-between rounded-2xl bg-amber-500/15 px-4 py-3 active:opacity-70"
          >
            <View className="flex-1 pr-2">
              <Text numberOfLines={1} className="text-[14px] font-semibold text-ink-950 dark:text-white">
                Not added yet: {unsaved.analysis.items.map((i) => i.name).join(', ')}
              </Text>
              <Muted>Tap to review and add it to your ledger ›</Muted>
            </View>
          </Pressable>
        ) : null}

        {error ? (
          <Pressable accessibilityRole="button" onPress={refresh} className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 active:opacity-70">
            <Text className="text-[14px] font-semibold text-rose-600 dark:text-rose-400">Couldn&apos;t load your ledger</Text>
            <Muted>{error} · Tap to retry</Muted>
          </Pressable>
        ) : null}

        <Card className="mt-5 py-5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${dayScore.hit} of ${dayScore.total} daily targets hit. Open goals`}
            onPress={() => router.navigate('/goals')}
            className="mb-4 flex-row items-center justify-center gap-2 active:opacity-70"
          >
            <Pill label={`${dayScore.hit}/${dayScore.total} targets hit`} tone={dayScore.hit === dayScore.total ? 'good' : 'neutral'} />
            <Muted>Goals ›</Muted>
          </Pressable>
          <View className="flex-row justify-around">
            <Ring
              progress={pct(v.calories, profile.calorie_target)}
              color={calStatus === 'over' ? colors.rose : calStatus === 'warn' ? colors.amber : colors.emerald}
              overflowColor={colors.rose}
              value={`${Math.abs(runway)}`}
              sublabel={runway >= 0 ? 'kcal left' : 'kcal over'}
              label="Energy"
            />
            <Ring
              progress={pct(v.protein, profile.protein_target_g)}
              color={statusColor(colors, proteinStatus)}
              value={`${Math.round(v.protein)}`}
              unit="g"
              sublabel={`of ${profile.protein_target_g}g`}
              label="Protein"
            />
            <Ring
              progress={pct(v.plants, profile.plant_target)}
              color={statusColor(colors, plantStatus)}
              value={v.plants.toFixed(1)}
              sublabel={`of ${profile.plant_target.toFixed(1)}`}
              label="Plants"
            />
          </View>
        </Card>

        <SectionTitle>Clinical guardrails</SectionTitle>
        <Card>
          <MetricBar label="Refined sugar" hint="9% cap" value={v.sugar} target={sugarCap} unit="g" status={capStatus(v.sugar, sugarCap)} kind="cap" decimals={1} />
          <MetricBar label="Saturated fat" value={v.satFat} target={profile.sat_fat_cap_g} unit="g" status={capStatus(v.satFat, profile.sat_fat_cap_g)} kind="cap" decimals={1} />
          <MetricBar label="Salt" value={v.salt} target={profile.salt_cap_g} unit="g" status={capStatus(v.salt, profile.salt_cap_g)} kind="cap" decimals={1} />
          <MetricBar label="Caffeine" value={v.caffeine} target={profile.caffeine_cap_drinks} unit="" hint="drinks" status={capStatus(v.caffeine, profile.caffeine_cap_drinks)} kind="cap" decimals={1} />
          <Muted className="mt-1">Natural fruit & dairy sugar: {v.natural.toFixed(1)}g (not counted against the cap)</Muted>
        </Card>

        <SectionTitle>Gut & hydration</SectionTitle>
        <Card>
          <MetricBar label="Fibre" value={v.fiber} target={profile.fiber_target_g} unit="g" status={floorStatus(v.fiber, profile.fiber_target_g)} kind="floor" />
          <MetricBar label="Water" value={v.water} target={profile.water_target_ml} unit="ml" status={floorStatus(v.water, profile.water_target_ml)} kind="floor" />
          {v.species.length ? (
            <View className="mt-2 flex-row flex-wrap gap-1.5">
              {v.species.map((s) => (
                <Pill key={s} label={s} tone="good" />
              ))}
            </View>
          ) : (
            <Muted className="mt-1">No plant assets yet. Aim for {profile.plant_target.toFixed(0)} distinct whole plants today.</Muted>
          )}
        </Card>

        <SectionTitle right={<Muted>{entries.length} entries</Muted>}>Ledger</SectionTitle>
        {entries.map((e) => (
          <EntryCard key={e.id} entry={e} onDelete={remove} />
        ))}
        {!loading && !error && !entries.length ? (
          <Card className="items-center gap-3 py-8">
            <Muted>Nothing logged {date === today ? 'yet today' : 'on this day'}.</Muted>
            {date === today ? <Button title="Log intake" onPress={() => router.push('/log')} /> : null}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
