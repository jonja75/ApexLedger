import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, H1, Input, Muted, Segmented } from '../components/ui';
import { Screen } from '../components/ui';
import { haptic } from '../lib/haptics';
import { updateProfile } from '../lib/ledger';
import { computeTargets, MODE_PROGRAM, refinedSugarCapG } from '../lib/targets.ts';
import { useAuth } from '../providers/AuthProvider';
import type { ActivityLevel, LedgerMode, Sex } from '../types/intake.ts';

const ACTIVITIES: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', label: 'Desk' },
  { value: 'light', label: 'Light' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'high', label: 'High' },
  { value: 'athlete', label: 'Athlete' },
];

export default function Onboarding() {
  const { session, setProfile } = useAuth();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<LedgerMode>('recomp');
  const [sex, setSex] = useState<Sex>('male');
  const [birthYear, setBirthYear] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [ack, setAck] = useState(false);
  const [saving, setSaving] = useState(false);

  const stats = useMemo(() => {
    const by = parseInt(birthYear, 10);
    const h = parseFloat(height);
    const w = parseFloat(weight);
    const year = new Date().getFullYear();
    if (!(by > 1920 && by <= year - 16) || !(h >= 120 && h <= 230) || !(w >= 35 && w <= 300)) return null;
    return { sex, birthYear: by, heightCm: h, weightKg: w, activity };
  }, [sex, birthYear, height, weight, activity]);

  const targets = stats ? computeTargets(stats, mode) : null;

  async function finish() {
    if (!session || !stats || !targets) return;
    setSaving(true);
    try {
      const p = await updateProfile(session.user.id, {
        mode,
        sex,
        birth_year: stats.birthYear,
        height_cm: stats.heightCm,
        weight_kg: stats.weightKg,
        activity,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...targets,
        onboarded_at: new Date().toISOString(),
      });
      haptic.success();
      setProfile(p);
    } catch (e) {
      haptic.error();
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="px-5 pb-10 pt-6" keyboardShouldPersistTaps="handled">
          <View className="mb-6 flex-row gap-1.5">
            {[0, 1, 2].map((i) => (
              <View key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-emerald-500' : 'bg-paper-300 dark:bg-ink-700'}`} />
            ))}
          </View>

          {step === 0 ? (
            <View className="gap-4">
              <H1>Choose your protocol</H1>
              <Muted>You can switch at any time. Targets recalculate automatically.</Muted>
              {(Object.keys(MODE_PROGRAM) as LedgerMode[]).map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: mode === m }}
                  onPress={() => {
                    haptic.select();
                    setMode(m);
                  }}
                >
                  <Card className={mode === m ? 'border-2 border-emerald-500 dark:border-emerald-400' : ''}>
                    <Text className="text-[18px] font-bold text-ink-950 dark:text-white">{MODE_PROGRAM[m].label}</Text>
                    <Muted className="mt-1">{MODE_PROGRAM[m].blurb}</Muted>
                  </Card>
                </Pressable>
              ))}
              <Button title="Continue" onPress={() => setStep(1)} className="mt-2" />
            </View>
          ) : null}

          {step === 1 ? (
            <View className="gap-4">
              <H1>Calibrate</H1>
              <Muted>Used only to calculate your energy and protein targets.</Muted>
              <Segmented value={sex} onChange={setSex} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
              <Input placeholder="Birth year (e.g. 1990)" keyboardType="number-pad" maxLength={4} value={birthYear} onChangeText={setBirthYear} />
              <Input placeholder="Height (cm)" keyboardType="decimal-pad" value={height} onChangeText={setHeight} />
              <Input placeholder="Weight (kg)" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />
              <Text className="mt-2 text-xs font-semibold uppercase tracking-widest text-gray-500">Activity</Text>
              <Segmented value={activity} onChange={setActivity} options={ACTIVITIES} />
              <View className="mt-2 flex-row gap-3">
                <Button title="Back" variant="secondary" onPress={() => setStep(0)} className="flex-1" />
                <Button title="Continue" onPress={() => setStep(2)} disabled={!stats} className="flex-1" />
              </View>
            </View>
          ) : null}

          {step === 2 && targets ? (
            <View className="gap-4">
              <H1>Your ledger</H1>
              <Card className="gap-2">
                {[
                  ['Energy', `${targets.calorie_target} kcal`],
                  ['Protein floor', `${targets.protein_target_g} g`],
                  ['Fibre floor', `${targets.fiber_target_g} g`],
                  ['Refined sugar cap (9%)', `${refinedSugarCapG(targets.calorie_target)} g`],
                  ['Saturated fat cap', `${targets.sat_fat_cap_g} g`],
                  ['Salt cap', `${targets.salt_cap_g} g`],
                  ['Water', `${targets.water_target_ml} ml`],
                  ['Plant diversity', `${targets.plant_target.toFixed(1)} / day`],
                ].map(([k, v]) => (
                  <View key={k} className="flex-row justify-between py-1">
                    <Text className="text-[15px] text-gray-600 dark:text-gray-300">{k}</Text>
                    <Text className="text-[15px] font-semibold text-ink-950 dark:text-white">{v}</Text>
                  </View>
                ))}
              </Card>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ack }}
                onPress={() => {
                  haptic.select();
                  setAck((a) => !a);
                }}
                className="flex-row gap-3 rounded-2xl bg-amber-500/10 p-4"
              >
                <View className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border-2 ${ack ? 'border-emerald-500 bg-emerald-500' : 'border-gray-400'}`}>
                  {ack ? <Text className="text-xs font-black text-ink-950">✓</Text> : null}
                </View>
                <Text className="flex-1 text-[13px] leading-5 text-ink-950 dark:text-amber-100">
                  ApexLedger provides AI-estimated nutrition information for general wellness and is not a medical device. It does not diagnose or treat
                  any condition. Consult a qualified clinician before starting an aggressive deficit, especially if you are pregnant, under 18, or
                  have a medical condition or history of disordered eating.
                </Text>
              </Pressable>
              <View className="flex-row gap-3">
                <Button title="Back" variant="secondary" onPress={() => setStep(1)} className="flex-1" />
                <Button title="Start tracking" onPress={finish} loading={saving} disabled={!ack} className="flex-1" />
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
