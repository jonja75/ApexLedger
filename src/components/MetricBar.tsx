import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Status } from '../lib/targets.ts';
import { useTheme } from '../providers/ThemeProvider';
import { statusColor } from '../theme/palette';

interface MetricBarProps {
  label: string;
  value: number;
  target: number;
  unit: string;
  status: Status;
  kind: 'cap' | 'floor';
  decimals?: number;
  hint?: string;
}

export function MetricBar({ label, value, target, unit, status, kind, decimals = 0, hint }: MetricBarProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const w = useSharedValue(0);
  const ratio = target > 0 ? value / target : 0;

  useEffect(() => {
    w.value = withTiming(Math.min(ratio, 1) * width, { duration: 800, easing: Easing.out(Easing.cubic) });
  }, [ratio, width, w]);

  const fill = useAnimatedStyle(() => ({ width: w.value }));
  const color = statusColor(colors, status);
  const fmt = (n: number) => n.toFixed(decimals);
  const right = kind === 'cap' ? `${fmt(value)} / ${fmt(target)}${unit}` : `${fmt(value)} / ${fmt(target)}${unit}`;

  return (
    <View className="py-2" accessible accessibilityLabel={`${label} ${right}${status === 'over' ? ', over cap' : ''}`}>
      <View className="mb-1.5 flex-row items-baseline justify-between">
        <View className="flex-row items-center gap-2">
          <View className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
          <Text className="text-[13px] font-semibold text-ink-950 dark:text-white">{label}</Text>
          {hint ? <Text className="text-[11px] text-gray-500 dark:text-gray-400">{hint}</Text> : null}
        </View>
        <Text className="text-[13px] text-gray-600 dark:text-gray-300" style={{ fontVariant: ['tabular-nums'] }}>
          {right}
        </Text>
      </View>
      <View className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: colors.track }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View className="h-2 rounded-full" style={[{ backgroundColor: color }, fill]} />
      </View>
    </View>
  );
}
