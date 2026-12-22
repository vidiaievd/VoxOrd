import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, AppState } from 'react-native';
import { settingsStore } from './src/store/settingsStore';
import { watchDeviceLocales } from './src/i18n/deviceLocales';
import { apiSettingsStore } from './src/store/apiSettingsStore';
import { authService } from './src/api/auth';
import { sessionSync } from './src/services/sessionSync';
import { startConnectivity } from './src/services/connectivity';
import { installLocalAttempts } from './src/offline/engine';
import { biometricStore } from './src/store/biometricStore';
import { assistantThreadStore } from './src/store/assistantThreadStore';
import { accountData } from './src/services/accountData';
import { courseDownloader } from './src/services/courseDownload';
import { loadPrecheckMonth, resetPrecheckMonth } from './src/store/precheckMonthStore';
import { RootNavigator } from './src/navigation/RootNavigator';
import { AppProviders } from './src/providers/AppProviders';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { refreshReminder, setReminderScheduler } from './src/lib/reminder';
import { createNotifeeReminderScheduler } from './src/lib/notifeeReminder';

// The daily study reminder rings through notifee (plan 97, step 16b).
setReminderScheduler(createNotifeeReminderScheduler());
// Exact once the learner allows «Alarms & reminders», inexact again if they take it back — checked
// whenever the app comes to the front (platform plan 91, OQ-136 (b)).
refreshReminder().catch(() => undefined);
AppState.addEventListener('change', (state) => {
  if (state === 'active') refreshReminder().catch(() => undefined);
});

// The learner's data on the phone is their account's alone (platform plan 91, 1.8-167): what the
// app keeps of them in memory goes whenever that data is opened for another account or erased.
accountData.onReset(() => {
  resetPrecheckMonth();
  void loadPrecheckMonth();
  courseDownloader.forget();
});

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // The learner's database is opened — and brought to the current schema — by the
        // session: `authService` hands it to `accountData` before the app shows them anything.
        await settingsStore.load();
        // «As on the phone» follows a language changed in the phone's settings meanwhile.
        watchDeviceLocales();
        await apiSettingsStore.load();
        // Whether the server can be reached — read by screens before they send anything.
        startConnectivity();

        // Platform session restore is deliberately NOT awaited: it performs a
        // network call, and word learning is offline-first — a slow or
        // unreachable backend must never delay app start. Course screens read
        // authStore and render their own 'restoring' state until it settles.
        // Read before the session is: whether it is stored behind the fingerprint decides how
        // the next refresh is written.
        await biometricStore.load();
        authService.setAccountData(accountData);
        authService.install();
        // Exercises answered without the server go to the phone's copy of the engine.
        installLocalAttempts();
        void authService.restore();
        // A session that worked offline goes back to the server with the network, and what
        // was answered meanwhile goes with it.
        sessionSync.start();
        // The assistant's conversations belong to the learner who had them: gone at sign-out.
        assistantThreadStore.start();

        setReady(true);
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#6c63ff" />
      </View>
    );
  }

  return (
    <AppProviders>
      <ErrorBoundary>
        <RootNavigator />
      </ErrorBoundary>
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { color: 'red', padding: 16 },
});
