import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCatalogLanguages, getMyIntake, type StudentIntake } from '../../api/intake';
import { Button, NavHeader } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { draftFromIntake } from '../../lib/intake/rules';
import { IntakeFlow } from './IntakeFlow';

type Loaded = { intake: StudentIntake; catalog: string[] | null };

/**
 * Account → «Questionnaire» (plan 97, step 17): the onboarding's screens over what is saved,
 * «Save» on the last one, then back to Account. Online only — the row is hidden offline.
 */
export function IntakeEditScreen({ onBack }: { onBack: () => void }) {
  const { t, language } = useTranslation();
  const { colors, typography } = useTheme();
  const { user } = useAuth();
  const [state, setState] = useState<Loaded | 'loading' | 'failed'>('loading');

  const load = useCallback(() => {
    setState('loading');
    Promise.all([getMyIntake(), getCatalogLanguages().catch(() => null)])
      .then(([intake, catalog]) => setState({ intake, catalog }))
      .catch(() => setState('failed'));
  }, []);

  useEffect(load, [load]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavHeader parentLabel={t('settings.account')} onBack={onBack} />
      {state === 'loading' ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent300} />
        </View>
      ) : state === 'failed' || !user ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
          <Text style={[typography.body, { color: colors.text, textAlign: 'center' }]}>{t('intake.edit.loadFailed')}</Text>
          <Button label={t('intake.edit.retry')} variant="secondary" onPress={load} />
        </View>
      ) : (
        <IntakeFlow
          mode="edit"
          userId={user.id}
          initialDraft={draftFromIntake(state.intake, {
            displayName: state.intake.displayName,
            // The app's language: `draftFromIntake` takes the saved one only after a completed
            // questionnaire — a learner let in past the gate may still have registration's `en` (1.8-116).
            uiLocale: language,
          })}
          catalog={state.catalog}
          onSaved={onBack}
          onCancel={onBack}
        />
      )}
    </SafeAreaView>
  );
}
