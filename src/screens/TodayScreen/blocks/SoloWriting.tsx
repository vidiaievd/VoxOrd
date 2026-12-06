import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Icon } from '../../../components/ui';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';
import { dismissSoloWriting, isSoloWritingDismissed } from '../../../store/soloWritingNoticeStore';

interface SoloWritingProps {
  /** The signed-in learner: the notice is closed per account, not per phone. */
  userId: string | null;
  /** The learner's own plan carries «Check» before hand-in (`ai.practice`). */
  precheck: boolean;
  /**
   * The plan has the model's advisory review (`ai.review_advisory`, Student+ only): the hand-in is
   * reviewed, and «Check» is part of a paid plan — not «free, a few times a month» (plan 91, 1.4.8).
   */
  advisory: boolean;
  /** The catalogue segment of Courses (it has no school filter — the web's school search is not ported). */
  onFindSchool: () => void;
}

/**
 * Block 10 (variants B and, without a model reviewing hand-ins, D): how writing and speaking end
 * without a teacher — «Check» before the hand-in where the plan has it, then the author's answer
 * and the learner's own rating (platform plan 91, 1a.5). A reference, not an offer: no button to
 * buy or connect anything (plan 91, phase 1a, point 7 — no paywall on the home screen). The spec
 * shows it only when the learner's courses hold such tasks; the phone's course list carries no
 * exercise templates, so a solo learner sees it until they close it.
 */
export function SoloWriting({ userId, precheck, advisory, onFindSchool }: SoloWritingProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    setDismissed(null);
    if (userId !== null) isSoloWritingDismissed(userId).then((d) => live && setDismissed(d));
    return () => {
      live = false;
    };
  }, [userId]);

  // Until the choice is read, say nothing rather than flash a notice that is about to go.
  if (dismissed !== false) return null;

  const link = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={[typography.secondary, { color: colors.accent300 }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Card variant="outline" style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="NotePencil" size={18} color={colors.neutral400} />
        <Text style={[typography.cardTitle, { color: colors.text, flex: 1 }]}>
          {t('today.soloWriting.title')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('today.dismiss')}
          onPress={() => {
            if (userId !== null) void dismissSoloWriting(userId);
            setDismissed(true);
          }}
          hitSlop={6}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', margin: -10 }}
        >
          <Icon name="XCircle" size={18} color={colors.neutral500} />
        </Pressable>
      </View>
      <Text style={[typography.secondary, { color: colors.neutral400 }]}>
        {soloWritingText(t, precheck, advisory)}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
        {link(t('today.soloWriting.findSchool'), onFindSchool)}
      </View>
    </Card>
  );
}

/** The notice's body: «Check» first when the plan has it, then how the hand-in ends. */
export function soloWritingText(
  t: (key: 'today.soloWriting.precheck' | 'today.soloWriting.precheckPlan' | 'today.soloWriting.body' | 'today.soloWriting.bodyAdvisory') => string,
  precheck: boolean,
  advisory: boolean,
): string {
  const body = t(advisory ? 'today.soloWriting.bodyAdvisory' : 'today.soloWriting.body');
  if (!precheck) return body;
  return `${t(advisory ? 'today.soloWriting.precheckPlan' : 'today.soloWriting.precheck')} ${body}`;
}
