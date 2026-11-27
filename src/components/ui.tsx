import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { haptic } from '../lib/haptics';
import { useTheme } from '../providers/ThemeProvider';

export function Screen({ children, edges = ['top'] as Edge[], className = '' }: { children: ReactNode; edges?: Edge[]; className?: string }) {
  return (
    <SafeAreaView edges={edges} className={`flex-1 bg-paper-100 dark:bg-ink-950 ${className}`}>
      {children}
    </SafeAreaView>
  );
}

export function Card({ className = '', ...props }: ViewProps & { className?: string }) {
  return <View className={`rounded-3xl border border-paper-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-850 ${className}`} {...props} />;
}

export function H1({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-[30px] font-bold tracking-tight text-ink-950 dark:text-white ${className}`} accessibilityRole="header">{children}</Text>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View className="mb-2 mt-6 flex-row items-center justify-between px-1">
      <Text className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400" accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

export function Muted({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-[13px] leading-5 text-gray-500 dark:text-gray-400 ${className}`}>{children}</Text>;
}

export function Body({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`text-[15px] leading-6 text-ink-950 dark:text-gray-100 ${className}`}>{children}</Text>;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<ButtonVariant, { box: string; text: string }> = {
  primary: { box: 'bg-emerald-500 active:bg-emerald-600', text: 'text-ink-950' },
  secondary: { box: 'bg-paper-200 active:bg-paper-300 dark:bg-ink-800 dark:active:bg-ink-700', text: 'text-ink-950 dark:text-white' },
  ghost: { box: 'bg-transparent active:bg-paper-200 dark:active:bg-ink-800', text: 'text-emerald-600 dark:text-emerald-400' },
  danger: { box: 'bg-rose-500/10 active:bg-rose-500/20', text: 'text-rose-600 dark:text-rose-400' },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  className = '',
  ...rest
}: Omit<PressableProps, 'children'> & { title: string; variant?: ButtonVariant; loading?: boolean; icon?: ReactNode; className?: string }) {
  const v = VARIANTS[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={(e) => {
        haptic.press();
        onPress?.(e);
      }}
      className={`min-h-[50px] flex-row items-center justify-center gap-2 rounded-2xl px-5 ${v.box} ${isDisabled ? 'opacity-50' : ''} ${className}`}
      {...rest}
    >
      {loading ? <ActivityIndicator color={variant === 'primary' ? '#07090C' : undefined} /> : icon}
      <Text className={`text-[16px] font-semibold ${v.text}`}>{title}</Text>
    </Pressable>
  );
}

export function Input({ className = '', ...props }: TextInputProps & { className?: string }) {
  const { colors } = useTheme();
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      className={`min-h-[50px] rounded-2xl border border-paper-200 bg-white px-4 text-[16px] text-ink-950 dark:border-ink-700 dark:bg-ink-900 dark:text-white ${className}`}
      {...props}
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View className="flex-row rounded-2xl bg-paper-200 p-1 dark:bg-ink-800" accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) haptic.select();
              onChange(o.value);
            }}
            className={`flex-1 items-center rounded-xl py-2 ${active ? 'bg-white dark:bg-ink-600' : ''}`}
          >
            <Text className={`text-[13px] font-semibold ${active ? 'text-ink-950 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'good' | 'warn' | 'over' | 'neutral' | 'pro' }) {
  const cls = {
    good: { box: 'bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-400' },
    warn: { box: 'bg-amber-500/15', text: 'text-amber-600 dark:text-amber-400' },
    over: { box: 'bg-rose-500/15', text: 'text-rose-600 dark:text-rose-400' },
    neutral: { box: 'bg-paper-200 dark:bg-ink-800', text: 'text-gray-600 dark:text-gray-300' },
    pro: { box: 'bg-emerald-500', text: 'text-ink-950' },
  }[tone];
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${cls.box}`}>
      <Text className={`text-[11px] font-bold uppercase tracking-wider ${cls.text}`}>{label}</Text>
    </View>
  );
}

export function Row({ label, value, onPress, destructive }: { label: string; value?: string; onPress?: () => void; destructive?: boolean }) {
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}
      className="min-h-[48px] flex-row items-center justify-between border-b border-paper-200 py-3 last:border-b-0 active:opacity-60 dark:border-ink-800"
    >
      <Text className={`text-[15px] ${destructive ? 'text-rose-600 dark:text-rose-400' : 'text-ink-950 dark:text-white'}`}>{label}</Text>
      {value ? <Text className="text-[15px] text-gray-500 dark:text-gray-400">{value}</Text> : onPress ? <Text className="text-gray-400">›</Text> : null}
    </Pressable>
  );
}
