import React from 'react';
import { Pressable, Text } from 'react-native';
import { useTranslation } from '../../i18n';
import { tabOfAtom, theoryNames, type TheoryTarget } from '../../lib/pronunciationTheory/theory';
import { typography } from '../../theme/typography';
import { useTheme } from '../../providers/ThemeProvider';
import { useTheory } from './TheoryModal';

/**
 * «Theory» (platform plan 91-pronunciation, phase 9, T3): opens the pop-up on the sound's tab, or where the
 * learner left it. `named` — the label names the tab («Theory: Tonemes»), for a sound card that has one sound.
 */
export function TheoryButton({
  atomId,
  named = false,
}: Pick<TheoryTarget, 'atomId'> & { named?: boolean }) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const theory = useTheory();
  const tab = tabOfAtom(atomId);
  const label =
    named && tab !== null
      ? t('pronunciationTheory.openTab', { tab: theoryNames(language).tabs[tab] ?? tab })
      : t('pronunciationTheory.open');
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => theory.open({ atomId })}
        testID="theory-button"
        style={{
          alignSelf: 'flex-start',
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.neutral700,
          paddingHorizontal: 14,
          paddingVertical: 6,
        }}
      >
        <Text style={[typography.secondary, { color: colors.text }]}>{label}</Text>
      </Pressable>
      {theory.element}
    </>
  );
}
