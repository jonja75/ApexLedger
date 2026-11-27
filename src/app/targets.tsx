import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Card, H1, Input, Muted, Screen } from '../components/ui';
import { haptic } from '../lib/haptics';
import { updateProfile } from '../lib/ledger';
import { refinedSugarCapG } from '../lib/targets.ts';
import { useAuth } from '../providers/AuthProvider';
import type { Profile } from '../types/intake.ts';

type Field = { key: keyof Profile; label: string; unit: string; min: number; max: number; decimal?: boolean };
const FIELDS: Field[] = [
  { key: 'calorie_target', label: 'Energy', unit: 'kcal', min: 1000, max: 6000 },
  { key: 'protein_target_g', label: 'Protein floor', unit: 'g', min: 30, max: 400 },
  { key: 'fiber_target_g', label: 'Fibre floor', unit: 'g', min: 10, max: 100 },
  { key: 'sat_fat_cap_g', label: 'Saturated fat cap', unit: 'g', min: 5, max: 100 },
  { key: 'salt_cap_g', label: 'Salt cap', unit: 'g', min: 1, max: 20, decimal: true },
  { key: 'water_target_ml', label: 'Water', unit: 'ml', min: 500, max: 8000 },
  { key: 'caffeine_cap_drinks', label: 'Caffeine cap', unit: 'drinks', min: 0, max: 10, decimal: true },
  { key: 'plant_target', label: 'Plant diversity', unit: '/day', min: 1, max: 30, decimal: true },
  { key: 'weight_kg', label: 'Body weight', unit: 'kg', min: 30, max: 350, decimal: true },
];

export default function Targets() {
  const { session, profile, setProfile } = useAuth();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.key, String(profile?.[f.key] ?? '')])),
  );
  const [saving, setSaving] = useState(false);
  if (!profile || !session) return null;

  async function save() {
    const patch: Record<string, number> = {};
    for (const f of FIELDS) {
      const n = f.decimal ? parseFloat(values[f.key] ?? '') : parseInt(values[f.key] ?? '', 10);
      if (!Number.isFinite(n) || n < f.min || n > f.max) {
        haptic.warning();
        return Alert.alert('Check value', `${f.label} must be between ${f.min} and ${f.max} ${f.unit}.`);
      }
      patch[f.key] = n;
    }
    setSaving(true);
    try {
      setProfile(await updateProfile(session!.user.id, patch as Partial<Profile>));
      haptic.success();
      router.back();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const kcal = parseInt(values.calorie_target ?? '', 10) || profile.calorie_target;

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="px-4 pb-10 pt-4" keyboardShouldPersistTaps="handled">
          <H1>Targets & caps</H1>
          <Muted className="mt-1">Fine-tune what your protocol calculated. Changing protocol in Settings recalculates these.</Muted>
          <Card className="mt-4 gap-3">
            {FIELDS.map((f) => (
              <View key={f.key} className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-[15px] text-ink-950 dark:text-white">{f.label}</Text>
                <Input
                  className="w-28 text-right"
                  keyboardType={f.decimal ? 'decimal-pad' : 'number-pad'}
                  value={values[f.key]}
                  onChangeText={(t) => setValues((v) => ({ ...v, [f.key]: t }))}
                  accessibilityLabel={`${f.label} in ${f.unit}`}
                />
                <Text className="w-12 text-[13px] text-gray-500">{f.unit}</Text>
              </View>
            ))}
          </Card>
          <Muted className="mt-3 px-1">Refined/added sugar cap is fixed at 9% of energy: {refinedSugarCapG(kcal)} g/day.</Muted>
          <Button title="Save" onPress={save} loading={saving} className="mt-6" />
          <Button title="Cancel" variant="ghost" onPress={() => router.back()} className="mt-2" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
