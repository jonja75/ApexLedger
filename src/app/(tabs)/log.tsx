import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { AnalysisCard } from '../../components/AnalysisCard';
import { EntryCard } from '../../components/EntryCard';
import { Button, Card, H1, Input, Muted, Pill, Screen, SectionTitle } from '../../components/ui';
import { analyzeIntake, ApiError } from '../../lib/api';
import { useDeleteEntry, useLedger } from '../../hooks/useLedger';
import { captureStore, type Capture } from '../../lib/captureStore';
import { localDateString } from '../../lib/date';
import { draftStore, type PendingIntake as Pending } from '../../lib/draftStore';
import { adviceFor } from '../../lib/goals.ts';
import { haptic } from '../../lib/haptics';
import { compressForAnalysis } from '../../lib/image';
import { deleteUsual, fetchUsuals, logIntake, markUsualUsed, saveUsual } from '../../lib/ledger';
import { ledgerStore } from '../../lib/ledgerStore';
import { useAuth } from '../../providers/AuthProvider';
import { useEntitlement } from '../../providers/EntitlementProvider';
import { useTheme } from '../../providers/ThemeProvider';
import type { Usual } from '../../types/intake.ts';

export default function Log() {
  const { isPro } = useEntitlement();
  const { colors } = useTheme();
  const { profile } = useAuth();
  const today = localDateString();
  const { ledger, entries } = useLedger(today);
  const removeEntry = useDeleteEntry(today);
  // Text and the analysed-but-not-yet-added item live in draftStore so they survive tab switches.
  const [text, setTextState] = useState(() => draftStore.get().text);
  const [pending, setPendingState] = useState<Pending | null>(() => draftStore.get().pending);
  const setText = useCallback((t: string) => {
    setTextState(t);
    draftStore.set({ text: t });
  }, []);
  const setPending = useCallback((p: Pending | null) => {
    setPendingState(p);
    draftStore.set({ pending: p });
  }, []);
  const [busy, setBusy] = useState<null | 'analyze' | 'save' | 'refine'>(null);
  const [answer, setAnswer] = useState('');
  const [usuals, setUsuals] = useState<Usual[]>([]);
  const [lastLogged, setLastLogged] = useState<{ title: string; calories: number; protein: number; feedback: string | null; tips: string[] } | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // The "Added" confirmation fades away on its own.
  useEffect(() => {
    if (!lastLogged) return;
    const t = setTimeout(() => setLastLogged(null), 12000);
    return () => clearTimeout(t);
  }, [lastLogged]);

  const loadUsuals = useCallback(() => {
    if (isPro) fetchUsuals().then(setUsuals).catch(() => {});
  }, [isPro]);
  useFocusEffect(loadUsuals);

  const handleError = useCallback((e: unknown) => {
    haptic.error();
    if (e instanceof ApiError && e.isPaywall) {
      Alert.alert('Upgrade to Pro', e.message, [
        { text: 'Not now', style: 'cancel' },
        { text: 'See Pro', onPress: () => router.push('/paywall') },
      ]);
      return;
    }
    Alert.alert('Analysis failed', e instanceof Error ? e.message : 'Please try again.');
  }, []);

  const analyzePhoto = useCallback(
    async (c: Capture) => {
      setBusy('analyze');
      setPending(null);
      try {
        const img = await compressForAnalysis(c.uri, c.kind, c.width, c.height);
        const note = text.trim();
        const analysis = await analyzeIntake({
          localDate: localDateString(),
          text: note || undefined,
          image: { base64: img.base64, mimeType: img.mimeType, kind: c.kind },
        });
        haptic.success();
        setPending({ analysis, source: c.kind === 'label' ? 'label_photo' : 'meal_photo', rawInput: note || null, previewUri: img.uri });
      } catch (e) {
        handleError(e);
      } finally {
        setBusy(null);
      }
    },
    [text, handleError, setPending],
  );

  // Receive photos from the camera modal when this tab regains focus.
  useFocusEffect(
    useCallback(() => {
      const c = captureStore.take();
      if (c) analyzePhoto(c);
    }, [analyzePhoto]),
  );

  async function analyzeText() {
    const input = text.trim();
    if (!input) return;
    setBusy('analyze');
    setPending(null);
    try {
      const analysis = await analyzeIntake({ localDate: localDateString(), text: input });
      haptic.success();
      setPending({ analysis, source: 'text', rawInput: input });
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function pickFromLibrary(kind: 'label' | 'meal') {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: kind === 'label' });
    const asset = res.canceled ? null : res.assets[0];
    if (asset) analyzePhoto({ uri: asset.uri, width: asset.width, height: asset.height, kind });
  }

  async function refine() {
    if (!pending?.analysis.clarification_question || !answer.trim()) return;
    setBusy('refine');
    try {
      const analysis = await analyzeIntake({
        localDate: localDateString(),
        clarification: { question: pending.analysis.clarification_question, answer: answer.trim(), previous: pending.analysis },
      });
      haptic.success();
      setPending({ ...pending, analysis: { ...analysis, clarification_question: pending.analysis.clarification_question }, clarificationAnswer: answer.trim() });
      setAnswer('');
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function commit(p: Pending) {
    setBusy('save');
    try {
      await logIntake({
        localDate: localDateString(),
        source: p.source,
        rawInput: p.rawInput,
        analysis: { ...p.analysis, needs_clarification: false },
        clarificationAnswer: p.clarificationAnswer ?? null,
      });
      haptic.success();
      // Clear everything so the screen is immediately ready for the next item.
      setPending(null);
      setText('');
      setAnswer('');
      const base = {
        title: p.analysis.items.map((i) => i.name).join(', ') || 'Entry',
        calories: Math.round(p.analysis.totals.calories),
        protein: Math.round(p.analysis.totals.protein_g),
        feedback: p.analysis.coach_feedback || null,
      };
      setLastLogged({ ...base, tips: [] });
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      // Refresh the shared ledger so Today / Goals show it immediately, then add advice for the rest of the day.
      const day = await ledgerStore.load(localDateString()).catch(() => null);
      if (day?.ledger && profile) {
        const l = day.ledger;
        const tips = adviceFor(
          {
            calories: l.calories,
            protein_g: l.protein_g,
            fiber_g: l.fiber_g,
            saturated_fat_g: l.saturated_fat_g,
            refined_added_sugar_g: l.refined_added_sugar_g,
            salt_g: l.salt_g,
            water_ml: l.water_ml,
            caffeine_drinks: l.caffeine_drinks,
            plant_points: l.plant_points,
          },
          profile,
          day.entries.length,
          2,
        );
        setLastLogged((cur) => (cur && cur.title === base.title ? { ...cur, tips } : cur));
      }
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function logUsual(u: Usual) {
    haptic.press();
    await markUsualUsed(u);
    commit({ analysis: u.analysis, source: 'usual', rawInput: u.label });
  }

  function promptSaveUsual() {
    if (!pending) return;
    if (!isPro) return router.push('/paywall');
    const defaultLabel = pending.analysis.items.map((i) => i.name).join(' + ').slice(0, 60);
    const save = async (label?: string) => {
      try {
        await saveUsual(label?.trim() || defaultLabel, { ...pending.analysis, needs_clarification: false, clarification_question: null });
        haptic.success();
        loadUsuals();
      } catch (e) {
        handleError(e);
      }
    };
    if (Platform.OS === 'ios') Alert.prompt('Save as Usual', 'Name this shortcut', save, 'plain-text', defaultLabel);
    else save();
  }

  const needsClar = pending?.analysis.needs_clarification && !pending.clarificationAnswer;

  return (
    <Screen>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} contentContainerClassName="px-4 pb-16" keyboardShouldPersistTaps="handled">
          <H1 className="mt-2">Log intake</H1>

          {lastLogged ? (
            <Animated.View entering={FadeInDown.springify().damping(18)} exiting={FadeOut} className="mt-3">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Added ${lastLogged.title} to today. View today`}
                onPress={() => {
                  setLastLogged(null);
                  router.navigate('/');
                }}
                className="flex-row items-center gap-3 rounded-2xl bg-emerald-500/15 px-4 py-3 active:opacity-70"
              >
                <Ionicons name="checkmark-circle" size={22} color={colors.emerald} />
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-[14px] font-semibold text-ink-950 dark:text-white">
                    Added: {lastLogged.title}
                  </Text>
                  <Muted>
                    {lastLogged.calories} kcal · {lastLogged.protein}g protein · View today ›
                  </Muted>
                  {lastLogged.feedback ? <Text className="mt-1.5 text-[13px] leading-5 text-emerald-800 dark:text-emerald-200">💡 {lastLogged.feedback}</Text> : null}
                  {lastLogged.tips.map((t) => (
                    <Text key={t} className="mt-1 text-[13px] leading-5 text-ink-950 dark:text-gray-100">
                      → {t}
                    </Text>
                  ))}
                </View>
              </Pressable>
            </Animated.View>
          ) : null}

          <Card className="mt-4 gap-3">
            <Input
              multiline
              placeholder={'e.g. "2 large eggs, 150g 0% Greek yoghurt with blueberries, flat white"'}
              value={text}
              onChangeText={setText}
              maxLength={2000}
              className="min-h-[96px] py-3"
              style={{ textAlignVertical: 'top' }}
              accessibilityLabel="Describe what you ate or drank"
            />
            <Button title="Analyse" onPress={analyzeText} loading={busy === 'analyze' && !pending} disabled={!text.trim() || !!busy} />
          </Card>

          <View className="mt-3 flex-row gap-3">
            {(['label', 'meal'] as const).map((kind) => (
              <Pressable
                key={kind}
                accessibilityRole="button"
                accessibilityLabel={kind === 'label' ? 'Scan nutrition label' : 'Photograph meal'}
                disabled={!!busy}
                onPress={() => {
                  haptic.press();
                  router.push({ pathname: '/camera', params: { kind } });
                }}
                onLongPress={() => pickFromLibrary(kind)}
                className="flex-1 items-center gap-2 rounded-3xl border border-paper-200 bg-white py-5 active:opacity-70 dark:border-ink-800 dark:bg-ink-850"
              >
                <Ionicons name={kind === 'label' ? 'barcode-outline' : 'restaurant-outline'} size={28} color={colors.emerald} />
                <Text className="text-[14px] font-semibold text-ink-950 dark:text-white">{kind === 'label' ? 'Scan label' : 'Snap meal'}</Text>
              </Pressable>
            ))}
          </View>
          <View className="mt-2 flex-row justify-center gap-4">
            <Pressable onPress={() => pickFromLibrary('label')} hitSlop={8}>
              <Muted className="underline">Label from library</Muted>
            </Pressable>
            <Pressable onPress={() => pickFromLibrary('meal')} hitSlop={8}>
              <Muted className="underline">Meal from library</Muted>
            </Pressable>
          </View>
          {!isPro ? <Muted className="mt-1 text-center">Free plan: 3 photo scans per day</Muted> : null}

          {busy === 'analyze' ? (
            <Card className="mt-5 items-center gap-2 py-8">
              <Text className="text-[15px] font-semibold text-ink-950 dark:text-white">Parsing telemetry…</Text>
              <Muted>Splitting sugars, counting plants, checking guardrails.</Muted>
            </Card>
          ) : null}

          {pending ? (
            <Animated.View entering={FadeInDown.springify().damping(18)} className="mt-5 gap-3">
              {pending.previewUri ? <Image source={{ uri: pending.previewUri }} className="h-44 w-full rounded-3xl" resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
              {needsClar ? (
                <Card className="gap-3 border-amber-500/50">
                  <Pill label="Clarify for accuracy" tone="warn" />
                  <Text className="text-[16px] font-semibold text-ink-950 dark:text-white">{pending.analysis.clarification_question}</Text>
                  <Input placeholder="Your answer" value={answer} onChangeText={setAnswer} onSubmitEditing={refine} returnKeyType="send" />
                  <Button title="Refine estimate" onPress={refine} loading={busy === 'refine'} disabled={!answer.trim() || !!busy} />
                  <Muted>Or log the baseline estimate below as-is.</Muted>
                </Card>
              ) : null}
              <AnalysisCard analysis={pending.analysis} />
              <Button title="Add to ledger" onPress={() => commit(pending)} loading={busy === 'save'} disabled={!!busy} />
              <View className="flex-row gap-3">
                <Button title={isPro ? 'Save as Usual' : 'Save as Usual · Pro'} variant="secondary" onPress={promptSaveUsual} className="flex-1" disabled={!!busy} />
                <Button title="Discard" variant="danger" onPress={() => setPending(null)} className="flex-1" disabled={!!busy} />
              </View>
            </Animated.View>
          ) : null}

          {entries.length ? (
            <>
              <SectionTitle
                right={
                  <Muted>
                    {Math.round(ledger?.calories ?? 0)}
                    {profile ? ` / ${profile.calorie_target}` : ''} kcal · {Math.round(ledger?.protein_g ?? 0)}
                    {profile ? ` / ${profile.protein_target_g}` : ''}g P
                  </Muted>
                }
              >
                Logged today
              </SectionTitle>
              {entries.map((e) => (
                <EntryCard key={e.id} entry={e} onDelete={removeEntry} />
              ))}
            </>
          ) : null}

          <SectionTitle right={!isPro ? <Pill label="Pro" tone="pro" /> : undefined}>Usuals</SectionTitle>
          {isPro ? (
            usuals.length ? (
              <View className="flex-row flex-wrap gap-2">
                {usuals.map((u) => (
                  <Pressable
                    key={u.id}
                    accessibilityRole="button"
                    accessibilityHint="Logs this shortcut instantly. Long press to delete."
                    disabled={!!busy}
                    onPress={() => logUsual(u)}
                    onLongPress={() =>
                      Alert.alert('Delete Usual?', u.label, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => deleteUsual(u.id).then(loadUsuals) },
                      ])
                    }
                    className="rounded-2xl border border-paper-200 bg-white px-3.5 py-2.5 active:opacity-70 dark:border-ink-800 dark:bg-ink-850"
                  >
                    <Text className="text-[14px] font-semibold text-ink-950 dark:text-white">{u.label}</Text>
                    <Muted>
                      {Math.round(u.analysis.totals.calories)} kcal · {Math.round(u.analysis.totals.protein_g)}g P
                    </Muted>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Muted>Analyse something you eat often, then tap “Save as Usual” for one-tap logging.</Muted>
            )
          ) : (
            <Card className="gap-3">
              <Muted>One-tap shortcuts for your regular meals, shakes and coffees.</Muted>
              <Button title="Unlock with Pro" variant="secondary" onPress={() => router.push('/paywall')} />
            </Card>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
