import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { formatTime } from '../lib/date';
import { haptic } from '../lib/haptics';
import { useTheme } from '../providers/ThemeProvider';
import type { IntakeEntry } from '../types/intake.ts';
import { Muted } from './ui';

const SOURCE_ICON: Record<IntakeEntry['source'], string> = { text: '⌨︎', label_photo: '▦', meal_photo: '◉', usual: '★', manual: '✎' };

export function EntryCard({ entry, onDelete }: { entry: IntakeEntry; onDelete: (id: string) => Promise<void> | void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const title = entry.intake_items.map((i) => i.name).join(', ') || entry.raw_input || 'Entry';

  function confirmDelete() {
    haptic.warning();
    Alert.alert('Delete entry?', title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await onDelete(entry.id);
          } catch {
            setDeleting(false);
          }
        },
      },
    ]);
  }

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} layout={LinearTransition}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows item breakdown"
        onPress={() => {
          haptic.tap();
          setOpen((o) => !o);
        }}
        onLongPress={confirmDelete}
        className={`mb-2 rounded-2xl border border-paper-200 bg-white px-4 py-3 active:opacity-80 dark:border-ink-800 dark:bg-ink-850 ${deleting ? 'opacity-50' : ''}`}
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${title}`}
            hitSlop={10}
            disabled={deleting}
            onPress={confirmDelete}
            className="-mr-1 ml-3 h-9 w-9 items-center justify-center rounded-full bg-rose-500/10 active:bg-rose-500/25"
          >
            {deleting ? <ActivityIndicator size="small" color={colors.rose} /> : <Ionicons name="trash-outline" size={17} color={colors.rose} />}
          </Pressable>
        </View>
        {entry.coach_feedback ? (
          <Text numberOfLines={open ? undefined : 2} className="mt-2 text-[13px] leading-5 text-emerald-700 dark:text-emerald-300">
            💡 {entry.coach_feedback}
          </Text>
        ) : null}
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
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}
