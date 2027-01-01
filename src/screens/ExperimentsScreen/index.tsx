import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SettingsGroup, SettingsRow, SubScreen } from '../../components/ui';
import { useSettings } from '../../hooks/useSettings';
import { useTranslation } from '../../i18n';
import { EXPERIMENTS, isExperimentOn } from '../../lib/experiments';
import { useTheme } from '../../providers/ThemeProvider';
import { settingsStore } from '../../store/settingsStore';

/** «Experimental features» (platform plan 106, Р5): one switch per feature on trial. */
export function ExperimentsScreen({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { experiments } = useSettings();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <SubScreen backLabel={t('settings.title')} onBack={onBack} title={t('experiments.title')}>
        <SettingsGroup note={t('experiments.note')}>
          {EXPERIMENTS.map((experiment, index) => (
            <SettingsRow
              key={experiment.key}
              isFirst={index === 0}
              type="toggle"
              icon="Sparkle"
              label={t(experiment.title)}
              sub={t(experiment.note)}
              value={isExperimentOn(experiment.key, experiments)}
              onChange={on =>
                settingsStore.set('experiments', {
                  ...settingsStore.get('experiments'),
                  [experiment.key]: on,
                })
              }
            />
          ))}
        </SettingsGroup>
      </SubScreen>
    </SafeAreaView>
  );
}
