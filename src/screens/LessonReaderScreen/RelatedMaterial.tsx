import React from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { useTextRelated } from '../../hooks/useTextRelated';
import { sameExercises } from '../../lib/textRelated';
import { Button } from '../../components/ui';

export interface RelatedMaterialProps {
  lessonId: string;
  unitId: string;
  courseId: string;
  /** What «To the exercises» already opens — the same set is not offered twice. */
  practiceIds: readonly string[];
  onOpenRule: (ruleId: string, unitId: string) => void;
  onOpenExercises: (exerciseIds: string[]) => void;
}

/** The grammar of a text and its own exercises, under it. Nothing when there is neither. */
export function RelatedMaterial({
  lessonId,
  unitId,
  courseId,
  practiceIds,
  onOpenRule,
  onOpenExercises,
}: RelatedMaterialProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const { grammar, exerciseIds } = useTextRelated(lessonId, unitId, courseId);
  const ownSet = exerciseIds.length > 0 && !sameExercises(exerciseIds, practiceIds);

  if (grammar.length === 0 && !ownSet) return null;

  return (
    <View
      style={{ gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.neutral800 }}
    >
      {grammar.length > 0 && (
        <Text style={{ ...typography.body, lineHeight: 26, color: colors.neutral400 }}>
          {t('lessonReader.inThisText')}{' '}
          {grammar.map(({ atomId, title, rule }, index) => (
            <Text key={atomId}>
              {index > 0 ? ', ' : ''}
              {rule ? (
                <Text
                  accessibilityRole="link"
                  onPress={() => onOpenRule(rule.ruleId, rule.unitId)}
                  style={{ color: colors.accent300, textDecorationLine: 'underline' }}
                >
                  {title}
                </Text>
              ) : (
                <Text style={{ color: colors.text }}>{title}</Text>
              )}
            </Text>
          ))}
        </Text>
      )}
      {ownSet && (
        <Button
          block
          size={44}
          variant="secondary"
          label={t('lessonReader.textExercises', { count: exerciseIds.length })}
          onPress={() => onOpenExercises(exerciseIds)}
        />
      )}
    </View>
  );
}
