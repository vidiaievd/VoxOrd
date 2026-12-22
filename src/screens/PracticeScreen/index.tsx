import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from '../../components/OfflineBanner';
import { Overline, PressableScale, Skeleton } from '../../components/ui';
import type { DueCount } from '../../hooks/useDueCount';
import { useDueSplit } from '../../hooks/useDueSplit';
import { usePracticeHome } from '../../hooks/usePracticeHome';
import { useRefreshOnForeground } from '../../hooks/useRefreshOnForeground';
import { useTranslation } from '../../i18n';
import { useTabScrollToTop } from '../../navigation/tabScroll';
import { useTheme } from '../../providers/ThemeProvider';
import type { Deck } from '../../repositories/DeckRepository';
import type { ColorScheme } from '../../theme/colors';
import type { Typography } from '../../theme/typography';
import type { GrammarDueRowData } from '../../lib/grammarDue';
import { DeckRow } from './DeckRow';
import { GrammarDueRow } from './GrammarDueRow';
import { DueExerciseRow } from './DueExerciseRow';
import { MistakeRow } from './MistakeRow';
import type { MistakeRowData } from '../../lib/mistakes';
import { MyWordsCard } from './MyWordsCard';
import { ReviewHeroCard } from './ReviewHeroCard';
import { SoundSessionCard } from './SoundSessionCard';

/** Sets shown before «All N» opens the rest in place. */
const DECKS_COLLAPSED = 3;

interface PracticeScreenProps {
  /** The app's one due number (decision D3) — the same the tab badge shows. */
  due: DueCount;
  onStartReview: () => void;
  onOpenMyWords: () => void;
  onOpenSoundSession: () => void;
  onOpenDeck: (deck: Deck) => void;
  onOpenGrammar: (row: GrammarDueRowData) => void;
  onOpenMistake: (row: MistakeRowData) => void;
  /** An exercise of the due queue, opened in the runner (platform plan 91, 1.8-75). */
  onOpenDueExercise: (row: { exerciseId: string; courseId: string; unitId: string }) => void;
}

/**
 * The Practice tab's root (Practice 6a): the review card, the rules due, the exercises with
 * mistakes, the word sets and «My words». Each part
 * loads on its own, and a section with no data is not drawn.
 */
export function PracticeScreen({
  due,
  onStartReview,
  onOpenMyWords,
  onOpenSoundSession,
  onOpenDeck,
  onOpenGrammar,
  onOpenMistake,
  onOpenDueExercise,
}: PracticeScreenProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const styles = makeStyles(colors, typography);
  const scrollRef = useRef<ScrollView>(null);
  useTabScrollToTop('Practice', scrollRef);

  const home = usePracticeHome();
  const split = useDueSplit(due);
  const [allDecks, setAllDecks] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { reload } = home;
  const { refresh: refreshDue } = due;
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    reload();
    await refreshDue().catch(() => undefined);
    setRefreshing(false);
  }, [reload, refreshDue]);

  // The phone waking with Practice still up remounts nothing — fetch again, without the spinner.
  useRefreshOnForeground(() => {
    reload();
    void refreshDue().catch(() => undefined);
  });

  const overview = home.overview;
  // «My words» has its own row below; its set is not listed again among the sets (1.8-180).
  const allSets = home.decks ?? [];
  const decks = allSets.filter(deck => !deck.isMyWords);
  const myWordsDue = allSets
    .filter(deck => deck.isMyWords)
    .reduce((sum, deck) => sum + deck.repeatWords, 0);
  const shownDecks = allDecks ? decks : decks.slice(0, DECKS_COLLAPSED);
  const grammar = home.grammar?.rows ?? [];
  const mistakes = home.mistakes?.rows ?? [];
  const dueExercises = home.dueExercises?.rows ?? [];
  const waitingExercises = home.dueExercises?.waiting ?? 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {overview?.fromReplica ? <OfflineBanner /> : null}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accentBase}
          />
        }
      >
        <Text style={styles.title} accessibilityRole="header">
          {t('practice.title')}
        </Text>

        <ReviewHeroCard
          due={due}
          dailyLimit={overview?.dailyLimit ?? 0}
          reviewedToday={overview?.reviewedToday ?? due.reviewedToday ?? 0}
          // Words and exercise cards add up to the big number, as on Today; rules sit in the
          // breakdown but not in the number (Practice §10.2). Exercises with mistakes have their
          // own section below — counting them here read as the due exercise cards (1.8-77).
          sources={{
            // The server's word count only (1.8-179): the words of the sets on the phone are a
            // part of it, and beside the big number they read as a sum that does not add up.
            courseWords: split?.words ?? null,
            rules: home.grammar?.total ?? null,
            exercises: split?.exercises ?? null,
          }}
          forecast={null}
          onStart={onStartReview}
          onRetry={() => {
            reload();
            void refreshDue();
          }}
        />

        {dueExercises.length > 0 || waitingExercises > 0 ? (
          <View style={styles.section}>
            <Overline>{t('practice.dueExercisesSection')}</Overline>
            {dueExercises.map(row => (
              <DueExerciseRow
                key={row.exerciseId}
                row={row}
                onPress={() => onOpenDueExercise(row)}
              />
            ))}
            {waitingExercises > 0 ? (
              <Text style={styles.waiting}>
                {t('practice.dueExercisesWaiting', { count: waitingExercises })}
              </Text>
            ) : null}
          </View>
        ) : null}

        {grammar.length > 0 ? (
          <View style={styles.section}>
            <Overline>{t('practice.grammarSection')}</Overline>
            {grammar.map(row => (
              <GrammarDueRow key={row.ruleId} row={row} onPress={() => onOpenGrammar(row)} />
            ))}
          </View>
        ) : null}

        {mistakes.length > 0 ? (
          <View style={styles.section}>
            <Overline>{t('practice.mistakesSection')}</Overline>
            {mistakes.map(row => (
              <MistakeRow key={row.exerciseId} row={row} onPress={() => onOpenMistake(row)} />
            ))}
          </View>
        ) : null}

        {decks.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Overline>{t('practice.decksSection')}</Overline>
              {decks.length > DECKS_COLLAPSED && !allDecks ? (
                <PressableScale
                  accessibilityRole="button"
                  onPress={() => setAllDecks(true)}
                  hitSlop={8}
                >
                  <Text style={styles.all}>{t('practice.decksAll', { count: decks.length })}</Text>
                </PressableScale>
              ) : null}
            </View>
            <View>
              {shownDecks.map(deck => (
                <DeckRow key={deck.id} deck={deck} onPress={() => onOpenDeck(deck)} />
              ))}
            </View>
          </View>
        ) : null}

        {home.decksLoading ? (
          <View
            style={styles.section}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Skeleton width={80} height={12} />
            <Skeleton height={56} radius={12} />
            <Skeleton height={56} radius={12} />
          </View>
        ) : null}

        <MyWordsCard summary={home.myWords} due={myWordsDue} onPress={onOpenMyWords} />
        <SoundSessionCard onPress={onOpenSoundSession} />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ColorScheme, typography: Typography) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    scroll: {
      paddingTop: 14,
      paddingHorizontal: 18,
      paddingBottom: 24,
      gap: 14,
    },
    title: { ...typography.h1, color: colors.text },
    section: { gap: 8, marginTop: 4 },
    sectionHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    all: { ...typography.meta, color: colors.accent300 },
    waiting: { ...typography.meta, color: colors.neutral500 },
  });
