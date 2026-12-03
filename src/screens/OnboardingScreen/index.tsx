import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../providers/ThemeProvider';
import { useTranslation } from '../../i18n';
import { getCatalogLanguages, type StudentIntake } from '../../api/intake';
import { onboardingStore, type StoredDraft } from '../../store/onboardingStore';
import { draftFromIntake } from '../../lib/intake/rules';
import { IntakeFlow } from './IntakeFlow';

interface Props {
  userId: string;
  /** The questionnaire as the server holds it (empty on a new account). */
  intake: StudentIntake;
  /** Saved and «Start learning» pressed: into the app (Today until plan 97, Q5 is decided). */
  onFinished: () => void;
}

/**
 * The learner's first onboarding (plan 97, step 16): the questionnaire after the first sign-in,
 * before any screen of the app. Resumes on the screen the learner stopped at.
 */
export function OnboardingScreen({ userId, intake, onFinished }: Props) {
  const { colors } = useTheme();
  const { language } = useTranslation();
  const [ready, setReady] = useState<{ catalog: string[] | null; stored: StoredDraft | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCatalogLanguages().catch(() => null), onboardingStore.loadDraft(userId)]).then(
      ([catalog, stored]) => {
        if (!cancelled) setReady({ catalog, stored });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {ready === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent300} />
        </View>
      ) : (
        <IntakeFlow
          mode="onboarding"
          userId={userId}
          initialDraft={
            ready.stored?.draft ??
            draftFromIntake(intake, { displayName: intake.displayName, uiLocale: intake.uiLocale || language })
          }
          initialStep={ready.stored?.stepIndex ?? 0}
          catalog={ready.catalog}
          onSaved={onFinished}
        />
      )}
    </SafeAreaView>
  );
}
