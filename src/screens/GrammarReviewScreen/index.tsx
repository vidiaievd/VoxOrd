import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GrammarRuleReview } from '../../api/grammarReview';
import { getGrammarRuleReviewOrCopy } from '../../lib/grammarReviewCopy';
import { canWorkOffline } from '../../offline/engine';
import { courseDownloader } from '../../services/courseDownload';
import { useConnectivity } from '../../hooks/useConnectivity';
import { Button, NavHeader, Overline, PressableScale, ProgressTrack, Skeleton, useToast } from '../../components/ui';
import { useGrammarRuleReader } from '../../hooks/useGrammarRuleReader';
import { useUnitNumber } from '../../hooks/useUnitNumber';
import { useTranslation } from '../../i18n';
import { idleDays, reviewMinutes } from '../../lib/grammarDue';
import { useTheme } from '../../providers/ThemeProvider';
import { radii } from '../../theme/spacing';

interface GrammarReviewScreenProps {
  ruleId: string;
  courseId: string;
  unitId: string;
  onBack: () => void;
  onOpenRule: () => void;
  /** Runs the review's exercises; Back from the runner returns to Practice. */
  onStart: (exerciseIds: string[]) => void;
}

type Load =
  | { status: 'loading' }
  | {
      status: 'loaded';
      review: GrammarRuleReview;
      /**
       * The exercises of the set that can be played now — all of them online; offline (or read
       * from the phone's copy) only those the phone can work (1.8-169).
       */
      playable: string[];
      fromCopy: boolean;
    }
  | { status: 'error' };

/**
 * A rule's review (Practice 6l): where the learner stands with it, its summary, and the
 * pinned «Repeat» over up to eight exercises — lapsed first, then the longest unpractised,
 * as learning-service orders them. There is no «was {peak}%» (no mastery history is kept),
 * no «where the mistakes are» (no per-subtopic data) and no list of exercise types in the
 * note (the pool is ids only) — see plan 05, step 7.
 */
export function GrammarReviewScreen({
  ruleId,
  courseId,
  unitId,
  onBack,
  onOpenRule,
  onStart,
}: GrammarReviewScreenProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const unitNumber = useUnitNumber(courseId, unitId);
  const rule = useGrammarRuleReader(ruleId, courseId).data;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const net = useConnectivity();
  const toast = useToast();

  const fetchReview = useCallback(() => {
    let live = true;
    setLoad({ status: 'loading' });
    getGrammarRuleReviewOrCopy(ruleId)
      .then(async ({ review, fromCopy }) => {
        let playable = review.reviewPool;
        if (fromCopy) {
          const works = await Promise.all(playable.map(canWorkOffline));
          playable = playable.filter((_, i) => works[i]);
        } else {
          // Online: the set goes to the phone, so it plays offline next time (offline plan, B3.7).
          void courseDownloader.keepReviewSet(review.reviewPool);
        }
        if (live) setLoad({ status: 'loaded', review, playable, fromCopy });
      })
      .catch(() => live && setLoad({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [ruleId]);
  useEffect(fetchReview, [fetchReview]);
  // The network came back while a copy (or an error) is shown: read the server's set.
  const wasNet = useRef(net);
  useEffect(() => {
    const cameOnline = net === 'online' && wasNet.current !== 'online';
    wasNet.current = net;
    if (cameOnline && load.status !== 'loading' && (load.status === 'error' || load.fromCopy)) fetchReview();
  }, [net, fetchReview, load]);

  const review = load.status === 'loaded' ? load.review : null;
  const pool = review?.reviewPool ?? [];
  const playable = load.status === 'loaded' ? load.playable : [];
  // Offline, the review's set cannot be read or none of it is on the phone: the button stays
  // inactive and a tap only explains — the runner is never opened on nothing (owner, 20.12).
  const needsNetwork =
    net === 'offline' && (load.status === 'error' || (pool.length > 0 && playable.length === 0));
  const start = () => {
    if (needsNetwork) {
      toast.show(t('grammarReview.needsNetwork'));
      return;
    }
    if (playable.length < pool.length) toast.show(t('grammarReview.someNeedNetwork'));
    onStart(playable);
  };

  const lastPractice = (() => {
    if (!review) return null;
    const days = idleDays(review.lastPracticedAt, new Date());
    if (days === null) return t('grammarReview.neverPracticed');
    const when =
      days === 0
        ? t('practice.whenToday')
        : days === 1
          ? t('practice.whenYesterday')
          : t('grammarReview.daysAgo', { count: days });
    return t('grammarReview.lastPractice', { when });
  })();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <NavHeader parentLabel={t('practice.title')} onBack={onBack} />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 24, gap: 18 }}>
        <View style={{ gap: 6 }}>
          <Overline style={{ color: colors.accent300 }}>
            {unitNumber ? t('grammarReview.kicker', { unit: unitNumber }) : t('grammarRuleReader.title')}
          </Overline>
          {rule ? (
            <Text style={[typography.resumeTitle, { color: colors.text }]} accessibilityRole="header">
              {rule.displayTitle}
            </Text>
          ) : (
            <Skeleton width={220} height={22} />
          )}
          {lastPractice ? (
            <Text style={[typography.secondary, { color: colors.neutral400 }]}>{lastPractice}</Text>
          ) : null}
        </View>

        {review ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[typography.meta, { color: colors.neutral400 }]}>{t('grammarReview.mastery')}</Text>
              <Text style={[typography.meta, { color: colors.neutral400 }]}>{`${review.masteryPercent}%`}</Text>
            </View>
            <ProgressTrack value={review.masteryPercent / 100} />
          </View>
        ) : null}

        {rule ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radii.card, padding: 16, gap: 12 }}>
            {rule.displaySummary ? (
              <Text style={[typography.body, { lineHeight: 21, color: colors.neutral200 }]}>
                {rule.displaySummary}
              </Text>
            ) : null}
            <PressableScale accessibilityRole="link" onPress={onOpenRule} hitSlop={8}>
              <Text style={[typography.secondary, { color: colors.accent300 }]}>{t('grammarReview.openRule')}</Text>
            </PressableScale>
          </View>
        ) : null}

        {pool.length > 0 ? (
          <Text style={[typography.secondary, { color: colors.neutral500 }]}>
            {t('grammarReview.poolNote', { count: pool.length })}
          </Text>
        ) : null}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: 20,
          paddingVertical: 12,
          gap: 8,
          borderTopWidth: 1,
          borderTopColor: colors.neutral800,
        }}
      >
        {needsNetwork ? (
          <Button
            block
            size={48}
            variant="secondary"
            icon="CloudSlash"
            label={t('grammarReview.needsNetworkButton')}
            style={{ opacity: 0.6 }}
            onPress={start}
          />
        ) : load.status === 'error' ? (
          <>
            <Text style={[typography.secondary, { color: colors.neutral400, textAlign: 'center' }]}>
              {t('grammarReview.loadError')}
            </Text>
            <Button block size={48} variant="secondary" label={t('courses.retry')} onPress={fetchReview} />
          </>
        ) : review && pool.length === 0 ? (
          <Text style={[typography.secondary, { color: colors.neutral400, textAlign: 'center' }]}>
            {t('grammarReview.emptyPool')}
          </Text>
        ) : (
          <Button
            block
            size={48}
            variant="primary"
            icon="Play"
            label={
              playable.length > 0
                ? t('grammarReview.cta', { count: playable.length, min: reviewMinutes(playable.length) })
                : t('grammarRuleReader.goToPractice')
            }
            disabled={load.status === 'loading'}
            onPress={start}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
