import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import { useTranslation, useUiLanguage } from '../../../i18n';
import { useSwrResource } from '../../../hooks/useSwrResource';
import { grammarRuleResource } from '../../../lib/courseResources';
import { parseInlines, plainText } from '../../../lib/text/readerBlocks';
import type { LessonTextSpan } from '../../../api/lessons';
import type { GrammarRuleExplanation } from '../../../api/grammarRules';
import { withAlpha } from '../../ui/color';
import { Button } from '../../ui';

export interface AnnotationSheetProps {
  span: LessonTextSpan;
  courseId: string;
  /** Opens the rule; absent when the course has no page for it from here. */
  onOpenRule?: () => void;
  onClose: () => void;
}

/** The rule's summary, else the first paragraph of its text — a glance, not the lesson. */
function gistOf(explanation: GrammarRuleExplanation): string {
  if (explanation.displaySummary?.trim()) return explanation.displaySummary.trim();
  const first = explanation.bodyMarkdown
    .split(/\n\s*\n/)
    .map(part => part.trim())
    .find(part => part !== '' && !part.startsWith('#') && !part.startsWith('|'));
  return first ? plainText(parseInlines(first.replace(/\s*\n\s*/g, ' '))) : '';
}

/** The rule a grammar note points at; nothing while it cannot be read. */
function RuleGist({ ruleId, courseId }: { ruleId: string; courseId: string }) {
  const { colors, typography } = useTheme();
  const uiLanguage = useUiLanguage();
  const resource = useMemo(
    () => grammarRuleResource(ruleId, courseId, uiLanguage),
    [ruleId, courseId, uiLanguage],
  );
  const { data } = useSwrResource<GrammarRuleExplanation>(
    resource.key,
    resource.load,
    resource.fallbackKeys,
  );
  if (!data) return null;
  const gist = gistOf(data);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[typography.cardTitleMedium, { color: colors.text }]}>{data.displayTitle}</Text>
      {gist ? (
        <Text style={[typography.body, { lineHeight: 21, color: colors.neutral400 }]}>{gist}</Text>
      ) : null}
    </View>
  );
}

/** What the author wrote on a phrase of a text, and the grammar rule behind it. */
export function AnnotationSheet({ span, courseId, onOpenRule, onClose }: AnnotationSheetProps) {
  const { colors, typography } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        accessibilityLabel={t('common.close')}
        onPress={onClose}
        style={{ flex: 1, backgroundColor: withAlpha(colors.neutral900, 0.55) }}
      />
      <View
        style={{
          maxHeight: '70%',
          backgroundColor: colors.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingTop: 18,
          paddingHorizontal: 20,
          paddingBottom: 14 + insets.bottom,
          gap: 12,
        }}
      >
        <ScrollView contentContainerStyle={{ gap: 12 }}>
          <Text style={[typography.meta, { color: colors.neutral500 }]}>
            {span.kind === 'grammar'
              ? t('lessonReader.annotationGrammar')
              : t('lessonReader.annotationPhrase')}
          </Text>
          <Text style={[typography.cardTitleMedium, { fontSize: 19, lineHeight: 26, color: colors.text }]}>
            {plainText(parseInlines(span.textSnapshot.replace(/\s*\n\s*/g, ' ')))}
          </Text>
          {span.note ? (
            <Text style={[typography.body, { lineHeight: 22, color: colors.neutral200 }]}>
              {span.note}
            </Text>
          ) : null}
          {span.kind === 'grammar' && span.refId ? (
            <RuleGist ruleId={span.refId} courseId={courseId} />
          ) : null}
        </ScrollView>
        {onOpenRule ? (
          <Button
            block
            size={48}
            variant="secondary"
            label={t('lessonReader.openRule')}
            onPress={onOpenRule}
          />
        ) : null}
      </View>
    </Modal>
  );
}
