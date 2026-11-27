import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../providers/ThemeProvider';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface RingProps {
  /** 0..n; values > 1 render a second "overflow" lap in the overflow colour. */
  progress: number;
  color: string;
  overflowColor?: string;
  size?: number;
  stroke?: number;
  value: string;
  unit?: string;
  label: string;
  sublabel?: string;
}

export function Ring({ progress, color, overflowColor, size = 112, stroke = 10, value, unit, label, sublabel }: RingProps) {
  const { colors } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = useSharedValue(0);
  const o = useSharedValue(0);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(progress, 2));
    p.value = withTiming(Math.min(clamped, 1), { duration: 900, easing: Easing.out(Easing.cubic) });
    o.value = withTiming(Math.max(clamped - 1, 0), { duration: 1100, easing: Easing.out(Easing.cubic) });
  }, [progress, p, o]);

  const mainProps = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.value) }));
  const overProps = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - o.value) }));

  return (
    <View className="items-center" accessible accessibilityRole="progressbar" accessibilityLabel={`${label}: ${value}${unit ?? ''}${sublabel ? `, ${sublabel}` : ''}`}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.track} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c} ${c}`}
            animatedProps={mainProps}
          />
          {overflowColor ? (
            <AnimatedCircle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={overflowColor}
              strokeWidth={stroke}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${c} ${c}`}
              animatedProps={overProps}
            />
          ) : null}
        </Svg>
        <View className="absolute inset-0 items-center justify-center">
          <Text className="text-[22px] font-bold text-ink-950 dark:text-white" style={{ fontVariant: ['tabular-nums'] }}>
            {value}
            {unit ? <Text className="text-xs font-medium text-gray-500 dark:text-gray-400">{unit}</Text> : null}
          </Text>
          {sublabel ? <Text className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{sublabel}</Text> : null}
        </View>
      </View>
      <Text className="mt-2 text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">{label}</Text>
    </View>
  );
}
