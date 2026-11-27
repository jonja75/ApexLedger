import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { captureStore } from '../lib/captureStore';
import { haptic } from '../lib/haptics';

export default function Camera() {
  const { kind = 'meal' } = useLocalSearchParams<{ kind?: 'label' | 'meal' }>();
  const [permission, requestPermission] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();

  if (!permission) return <View className="flex-1 bg-black" />;
  if (!permission.granted) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-ink-950 px-8">
        <Text className="text-center text-lg font-semibold text-white">Camera access is needed to scan meals and nutrition labels.</Text>
        {permission.canAskAgain ? (
          <Button title="Allow camera" onPress={requestPermission} />
        ) : (
          <Button title="Open Settings" onPress={() => Linking.openSettings()} />
        )}
        <Button title="Cancel" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  async function shoot() {
    if (!cam.current || busy) return;
    setBusy(true);
    haptic.press();
    try {
      const photo = await cam.current.takePictureAsync({ quality: 0.9, skipProcessing: false });
      if (photo) {
        captureStore.put({ uri: photo.uri, width: photo.width, height: photo.height, kind: kind === 'label' ? 'label' : 'meal' });
        haptic.success();
        router.back();
      }
    } catch {
      haptic.error();
      setBusy(false);
    }
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
      <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        <View className={`rounded-3xl border-2 border-emerald-400/80 ${kind === 'label' ? 'h-[55%] w-[70%]' : 'h-[45%] w-[85%]'}`} />
      </View>
      <View className="absolute left-0 right-0 items-center" style={{ top: insets.top + 12 }}>
        <View className="rounded-full bg-black/60 px-4 py-2">
          <Text className="text-[13px] font-semibold text-white">{kind === 'label' ? 'Fill the frame with the nutrition panel' : 'Capture the whole plate from above'}</Text>
        </View>
      </View>
      <View className="absolute left-0 right-0 flex-row items-center justify-between px-8" style={{ bottom: insets.bottom + 24 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close camera" onPress={() => router.back()} hitSlop={16}>
          <Text className="text-[16px] font-semibold text-white">Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          onPress={shoot}
          className="h-20 w-20 items-center justify-center rounded-full border-4 border-white"
        >
          {busy ? <ActivityIndicator color="#fff" /> : <View className="h-16 w-16 rounded-full bg-white" />}
        </Pressable>
        <View className="w-12" />
      </View>
    </View>
  );
}
