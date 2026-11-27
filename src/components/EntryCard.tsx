import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { formatTime } from '../lib/date';
import { haptic } from '../lib/haptics';
import type { IntakeEntry } from '../types/intake.ts';
import { Muted } from './ui';

const SOURCE_ICON: Record<IntakeEntry['source'], string> = { text: '⌨︎', label_photo: '▦', meal_photo: '◉', usual: '★', manual: '✎' };

export function EntryCard({ entry, onDelete }: { entry: IntakeEntry; onDelete: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const title = entry.intake_items.map((i) => i.name).join(', ') || entry.raw_input || 'Entry';
  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} layout={LinearTransition}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows item breakdown. Long press to delete."
        onPress={() => {
          haptic.tap();
          setOpen((o) => !o);
        }}
        onLongPress={() => {
          haptic.warning();
          Alert.alert('Delete entry?', title, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => onDelete(entry.id) },
          ]);
        }}
        className="mb-2 rounded-2xl border border-paper-200 bg-white px-4 py-3 active:opacity-80 dark:border-ink-800 dark:bg-ink-850"
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-1 flex-row items-center gap-3 pr-3">
            <Text className="w-5 text-center text-gray-400">{SOURCE_ICON[entry.source]}</Text>
            <View className="flex-1">
              <Text numberOfLines={open ? undefined : 1} className="text-[15px] font-semibold text-ink-950 dark:text-white">
                {title}
              </Text>
              <Muted>
                {formatTime(entry.logged_at)} · {Math.round(entry.protein_g)}g protein
              </Muted>
            </View>
          </View>
          <Text className="text-[16px] font-bold text-ink-950 dark:text-white" style={{ fontVariant: ['tabular-nums'] }}>
            {Math.round(entry.calories)}
          </Text>
        </View>
        {open ? (
          <View className="mt-3 gap-1.5 border-t border-paper-200 pt-3 dark:border-ink-800">
            {entry.intake_items.map((i) => (
              <View key={i.id} className="flex-row justify-between">
                <Muted className="flex-1 pr-2">
                  {i.name} · {i.quantity_description}
                </Muted>
                <Muted>{Math.round(i.calories)} kcal</Muted>
              </View>
            ))}
            {entry.coach_feedback ? <Text className="mt-1 text-[13px] italic text-emerald-700 dark:text-emerald-300">{entry.coach_feedback}</Text> : null}
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}
