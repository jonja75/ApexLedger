import { Text, View } from 'react-native';
import type { IntakeAnalysis } from '../types/intake.ts';
import { Card, Muted, Pill } from './ui';

const fmt = (n: number, d = 0) => (Math.round(n * 10 ** d) / 10 ** d).toString();

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'good' }) {
  return (
    <View className="min-w-[30%] flex-1 rounded-2xl bg-paper-100 px-3 py-2 dark:bg-ink-900">
      <Text className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{label}</Text>
      <Text
        className={`mt-0.5 text-[17px] font-bold ${tone === 'warn' ? 'text-amber-600 dark:text-amber-400' : tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink-950 dark:text-white'}`}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  );
}

export function AnalysisCard({ analysis }: { analysis: IntakeAnalysis }) {
  const t = analysis.totals;
  const plants = [...new Set(analysis.items.flatMap((i) => i.plant_assets))];
  return (
    <Card className="gap-4">
      {analysis.coach_feedback ? (
        <View className="rounded-2xl border-l-4 border-emerald-500 bg-emerald-500/10 px-3 py-2.5">
          <Text className="text-[14px] font-medium leading-5 text-ink-950 dark:text-emerald-100">{analysis.coach_feedback}</Text>
        </View>
      ) : null}

      <View className="flex-row flex-wrap gap-2">
        <Stat label="kcal" value={fmt(t.calories)} />
        <Stat label="Protein" value={`${fmt(t.protein_g, 1)}g`} tone={t.protein_g >= 25 ? 'good' : undefined} />
        <Stat label="Fibre" value={`${fmt(t.fiber_g, 1)}g`} />
        <Stat label="Added sugar" value={`${fmt(t.refined_added_sugar_g, 1)}g`} tone={t.refined_added_sugar_g > 10 ? 'warn' : undefined} />
        <Stat label="Sat fat" value={`${fmt(t.saturated_fat_g, 1)}g`} tone={t.saturated_fat_g > 7 ? 'warn' : undefined} />
        <Stat label="Salt" value={`${fmt(t.salt_g, 2)}g`} tone={t.salt_g > 1.5 ? 'warn' : undefined} />
      </View>

      <View>
        {analysis.items.map((item, idx) => (
          <View key={`${item.name}-${idx}`} className="flex-row items-start justify-between border-t border-paper-200 py-2.5 dark:border-ink-800">
            <View className="flex-1 pr-3">
              <Text className="text-[15px] font-semibold text-ink-950 dark:text-white">{item.name}</Text>
              <Muted>
                {item.quantity_description}
                {item.natural_dairy_fruit_sugar_g > 0 ? ` · ${fmt(item.natural_dairy_fruit_sugar_g, 1)}g natural sugar` : ''}
              </Muted>
            </View>
            <View className="items-end">
              <Text className="text-[15px] font-semibold text-ink-950 dark:text-white" style={{ fontVariant: ['tabular-nums'] }}>
                {fmt(item.calories)} kcal
              </Text>
              <Muted>{fmt(item.protein_g, 1)}g protein</Muted>
            </View>
          </View>
        ))}
      </View>

      {plants.length ? (
        <View className="gap-2">
          <Text className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Plant assets +{plants.length}</Text>
          <View className="flex-row flex-wrap gap-1.5">
            {plants.map((p) => (
              <Pill key={p} label={p} tone="good" />
            ))}
          </View>
        </View>
      ) : null}
      {t.water_ml > 0 || t.caffeine_drinks > 0 ? (
        <Muted>
          {t.water_ml > 0 ? `💧 ${fmt(t.water_ml)} ml fluid` : ''}
          {t.water_ml > 0 && t.caffeine_drinks > 0 ? '   ' : ''}
          {t.caffeine_drinks > 0 ? `☕ ${fmt(t.caffeine_drinks, 1)} caffeinated` : ''}
        </Muted>
      ) : null}
    </Card>
  );
}
