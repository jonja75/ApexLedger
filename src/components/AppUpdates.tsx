import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert } from 'react-native';
import { haptic } from '../lib/haptics';
import { Card, Row } from './ui';

/** Settings card: shows the running version and lets you pull the latest over-the-air update on demand. */
export function AppUpdatesCard() {
  const { currentlyRunning, isUpdatePending, isDownloading, downloadProgress } = Updates.useUpdates();
  const [busy, setBusy] = useState<null | 'checking' | 'downloading'>(null);
  // Update checks only work in installed preview / store builds, not the dev build or Expo Go.
  const supported = Updates.isEnabled && !__DEV__;

  async function restart() {
    try {
      await Updates.reloadAsync();
    } catch (e) {
      Alert.alert('Could not restart', e instanceof Error ? e.message : 'Close and reopen the app to finish updating.');
    }
  }

  async function check() {
    if (isUpdatePending) return restart();
    if (!supported) {
      Alert.alert('Updates', 'Checking for updates works in installed builds of ApexLedger. In the development build, reload from the dev server instead.');
      return;
    }
    setBusy('checking');
    try {
      const res = await Updates.checkForUpdateAsync();
      if (!res.isAvailable) {
        haptic.success();
        Alert.alert("You're up to date", 'You already have the latest version of ApexLedger.');
        return;
      }
      setBusy('downloading');
      await Updates.fetchUpdateAsync();
      haptic.success();
      Alert.alert('Update ready', 'Restart ApexLedger now to use the new version? Your ledger is saved.', [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart', onPress: restart },
      ]);
    } catch (e) {
      haptic.error();
      Alert.alert('Update check failed', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  const version = Constants.expoConfig?.version ?? '';
  const updatedOn =
    !currentlyRunning.isEmbeddedLaunch && currentlyRunning.createdAt
      ? ` · updated ${currentlyRunning.createdAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
      : '';
  const label = isUpdatePending
    ? 'Restart to finish updating'
    : busy === 'checking'
      ? 'Checking…'
      : busy === 'downloading' || isDownloading
        ? `Downloading${downloadProgress ? ` ${Math.round(downloadProgress * 100)}%` : '…'}`
        : 'Check for updates';

  return (
    <Card className="py-1">
      <Row label="Version" value={`${version}${updatedOn}`} />
      <Row label={label} onPress={busy ? undefined : check} />
    </Card>
  );
}
