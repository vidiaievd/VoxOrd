import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, BackHandler, ToastAndroid, ActivityIndicator } from 'react-native';
import { useTranslation } from '../i18n';
import { TodayScreen } from '../screens/TodayScreen';
import { GrammarReviewScreen } from '../screens/GrammarReviewScreen';
import { PracticeScreen } from '../screens/PracticeScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { CardScreen } from '../screens/CardScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { DeleteAccountScreen } from '../screens/DeleteAccountScreen';
import { EditNameScreen } from '../screens/EditNameScreen';
import { IntakeEditScreen } from '../screens/OnboardingScreen/IntakeEditScreen';
import { SchoolScreen } from '../screens/SchoolScreen';
import { SubscriptionScreen } from '../screens/SubscriptionScreen';
import { AppLanguageScreen } from '../screens/AppLanguageScreen';
import { ExperimentsScreen } from '../screens/ExperimentsScreen';
import { ModeSelector } from '../screens/LearningScreen/ModeSelector';
import { MatchingExercise } from '../screens/LearningScreen/exercises/MatchingExercise';
import { QuizExercise } from '../screens/LearningScreen/exercises/QuizExercise';
import { SpellingExercise } from '../screens/LearningScreen/exercises/SpellingExercise';
import { ListeningExercise } from '../screens/LearningScreen/exercises/ListeningExercise';
import { Deck } from '../repositories/DeckRepository';
import { useTheme } from '../providers/ThemeProvider';
import { ColorScheme } from '../theme/colors';
import { SessionResultsScreen } from '../screens/LearningScreen/SessionResultsScreen';
import { ContextExercise } from '../screens/LearningScreen/exercises/ContextExercise';
import { DeepSessionScreen } from '../screens/LearningScreen/DeepSessionScreen';
import { PronunciationExercise } from '../screens/LearningScreen/exercises/pronunciation/PronunciationExercise';
import { CoursesScreen } from '../screens/CoursesScreen';
import { CourseHomeScreen } from '../screens/CourseHomeScreen';
import { CatalogCourseScreen } from '../screens/CatalogCourseScreen';
import { FindSchoolScreen } from '../screens/FindSchoolScreen';
import { SchoolPublicScreen } from '../screens/SchoolPublicScreen';
import { UnitContentsScreen } from '../screens/UnitContentsScreen';
import { LessonReaderScreen } from '../screens/LessonReaderScreen';
import { ExerciseRunnerScreen } from '../screens/ExerciseRunner';
import { VocabularyListScreen } from '../screens/VocabularyListScreen';
import { GrammarRuleReaderScreen } from '../screens/GrammarRuleReaderScreen';
import { ReviewSessionScreen } from '../screens/ReviewSessionScreen';
import { MyWordsScreen } from '../screens/MyWordsScreen';
import { SubmissionScreen } from '../screens/SubmissionScreen';
import { AssistantScreen } from '../screens/AssistantScreen';
import { SoundSessionScreen } from '../screens/SoundSessionScreen';
import { SoundCardScreen } from '../screens/SoundSessionScreen/SoundCardScreen';
import { TAB_ROOT, backTarget, showsTabBar, tabOf, type Screen, type Tab } from './screens';
import { TabBar } from './TabBar';
import { TabScrollProvider, useScrollTabToTop } from './tabScroll';
import { BackInterceptProvider } from './backIntercept';
import { TrainSoundProvider } from './trainSound';
import { AuthScreen } from '../screens/AuthScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { useOnboardingGate } from '../hooks/useOnboardingGate';
import { OfflineSessionBanner } from '../components/OfflineSessionBanner';
import { useAuth } from '../hooks/useAuth';
import { rememberOpenedCourse } from './rememberOpenedCourse';
import { useDueCount } from '../hooks/useDueCount';
import { useKeepUnreadFresh, useUnreadCount } from '../hooks/useUnreadCount';
import { setCurrentScreen } from '../lib/crashReport';

/** How long a second Back on Today has to follow the first to leave the app. */
const EXIT_WINDOW_MS = 2000;

export function RootNavigator() {
  return (
    <TabScrollProvider>
      <Navigator />
    </TabScrollProvider>
  );
}

function Navigator() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const [screen, setScreen] = useState<Screen>({ name: 'Today' });
  // Written while rendering, not in an effect: a screen that throws on its first render
  // never reaches an effect, and the crash report must still name it.
  setCurrentScreen(screen.name);
  const { status: authStatus, user: authUser, offline: authOffline } = useAuth();
  // The questionnaire a new learner answers before the app (plan 97, step 16).
  const onboarding = useOnboardingGate(authStatus === 'signedIn' ? authUser : null, authOffline);
  const scrollTabToTop = useScrollTabToTop();

  // The Practice badge, fetched again on arrival at a screen when over a minute old.
  const due = useDueCount(screen.name);
  // The Notifications badge, kept fresh the same way.
  useKeepUnreadFresh(screen.name);
  const unread = useUnreadCount();

  // Signed out — by the Settings button or by a session the server dropped — the next
  // sign-in starts from Today, not from wherever the last one left off.
  useEffect(() => {
    if (authStatus !== 'signedOut') return;
    setScreen({ name: 'Today' });
  }, [authStatus]);

  // The lit tab is the screen's own — derived, so no way of reaching a screen can leave
  // another tab lit.
  const activeTab = tabOf(screen);

  const navigateTo = useCallback((s: Screen) => {
    rememberOpenedCourse(s);
    setScreen(s);
  }, []);

  /*
    A number per arrival, for a screen that must start afresh even when the screen before it
    was the same kind — a runner opened from a runner's results («try again», «Next» to a set).
    Every navigation sets a new screen object, so the number moves with each one.
  */
  const seq = useRef(0);
  const screenSeq = useMemo(() => {
    seq.current += 1;
    return seq.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  /** Go to `target` — what Back does everywhere. */
  const goTo = navigateTo;

  /** The current screen's way back, for its own arrow. */
  const goBack = useCallback(() => {
    const target = backTarget(screen);
    if (target !== null) goTo(target);
  }, [goTo, screen]);

  /** A screen's own handler for Back, if it registered one — see `useBackIntercept`. */
  const interceptRef = useRef<(() => boolean) | null>(null);
  const lastTodayBack = useRef(0);

  /*
    The phone's Back button. Without this every press left the app, wherever it was pressed.
    A screen with work in progress is asked first; otherwise Back goes where the screen's own
    arrow goes. On Today it takes two presses to leave, with a toast between them. An open
    sheet never gets here: React Native's Modal takes Back itself and closes.
  */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (interceptRef.current?.()) return true;

      const target = backTarget(screen);
      if (target !== null) {
        goTo(target);
        return true;
      }

      const now = Date.now();
      if (now - lastTodayBack.current < EXIT_WINDOW_MS) return false;
      lastTodayBack.current = now;
      ToastAndroid.show(t('nav.pressAgainToExit'), ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [goTo, screen, t]);

  const navigateToResults = useCallback(
    (sessionId: number, deck: Deck) => {
      navigateTo({ name: 'SessionResults', sessionId, deck });
    },
    [navigateTo],
  );

  // Navigate back to ModeSelector if we came from there
  const navigateBackToSelector = useCallback((deck: Deck) => {
    setScreen({ name: 'ModeSelector', deck });
  }, []);

  /** Open a course — `navigateTo` remembers it. */
  const openCourse = useCallback(
    (courseId: string) => {
      goTo({ name: 'CourseHome', courseId });
    },
    [goTo],
  );

  /**
   * A tab opens its root. Tapped again while already at its root, it scrolls the root to the
   * top instead; tapped from deeper in the tab, it goes back to the root.
   */
  const handleTabPress = useCallback(
    (tab: Tab) => {
      if (screen.name === TAB_ROOT[tab].name) {
        scrollTabToTop(tab);
        return;
      }
      setScreen(TAB_ROOT[tab]);
    },
    [screen.name, scrollTabToTop],
  );

  const handleModeSelect = useCallback(
    (modeId: string, deck: Deck) => {
      switch (modeId) {
        case 'flashcard':
          navigateTo({ name: 'Card', deck });
          break;
        case 'assessment':
          navigateTo({ name: 'Card', deck, mode: 'assessment' });
          break;
        case 'matching':
          navigateTo({ name: 'Matching', deck });
          break;
        case 'quiz':
          navigateTo({ name: 'Quiz', deck });
          break;
        case 'spelling':
          navigateTo({ name: 'Spelling', deck });
          break;
        case 'listening':
          navigateTo({ name: 'Listening', deck });
          break;
        case 'pronunciation':
          navigateTo({ name: 'Pronunciation', deck });
          break;
        case 'context':
          navigateTo({ name: 'Context', deck });
          break;
        case 'deep':
          navigateTo({ name: 'DeepSession', deck });
          break;
        case 'review':
          navigateTo({ name: 'ReviewSession', deck });
          break;
        default:
          console.warn('[Nav] unknown mode:', modeId);
      }
    },
    [navigateTo],
  );

  const renderScreen = () => {
    switch (screen.name) {
      case 'ModeSelector':
        return (
          <ModeSelector
            deck={screen.deck}
            onSelectMode={handleModeSelect}
            onBack={goBack}
          />
        );

      case 'Card':
        return (
          <CardScreen
            deck={screen.deck}
            mode={screen.mode ?? 'assessment'}
            onBack={() => navigateBackToSelector(screen.deck)}
          />
        );

      case 'Matching':
        return (
          <MatchingExercise
            deck={screen.deck}
            onBack={() =>
              setScreen(prev =>
                prev.name === 'Matching' ? (backTarget(prev) ?? prev) : prev,
              )
            }
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'Quiz':
        return (
          <QuizExercise
            deck={screen.deck}
            onBack={goBack}
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'Spelling':
        return (
          <SpellingExercise
            deck={screen.deck}
            onBack={goBack}
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'Listening':
        return (
          <ListeningExercise
            deck={screen.deck}
            onBack={goBack}
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'Pronunciation':
        return (
          <PronunciationExercise
            deckId={screen.deck.id}
            onBack={goBack}
            // It shows its own result and has no stored session to open.
            onSessionDone={goBack}
          />
        );

      case 'Context':
        return (
          <ContextExercise
            deck={screen.deck}
            onBack={goBack}
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'DeepSession':
        return (
          <DeepSessionScreen
            deck={screen.deck}
            onBack={goBack}
            onSessionDone={sid => navigateToResults(sid, screen.deck)}
          />
        );

      case 'SessionResults':
        return (
          <SessionResultsScreen
            sessionId={screen.sessionId}
            onContinue={goBack}
            onRepeat={() => {
              navigateTo({ name: 'ModeSelector', deck: screen.deck });
            }}
          />
        );

      case 'Courses':
        return (
          <CoursesScreen
            segment={screen.segment}
            onCoursePress={openCourse}
            onNavigate={navigateTo}
          />
        );

      case 'CatalogCourse':
        return (
          <CatalogCourseScreen
            containerId={screen.containerId}
            onBack={goBack}
            onOpenCourse={openCourse}
          />
        );

      case 'FindSchool':
        return (
          <FindSchoolScreen
            parentLabel={screen.returnTo?.name === 'Today' ? t('nav.today') : t('coursesTab.catalog')}
            onBack={goBack}
            onOpen={school => navigateTo({ name: 'SchoolPublic', slug: school.slug, returnTo: screen })}
          />
        );

      case 'SchoolPublic':
        return (
          <SchoolPublicScreen
            slug={screen.slug}
            onBack={goBack}
            onOpenCourses={() => navigateTo({ name: 'Courses', segment: 'mine' })}
          />
        );

      case 'CourseHome':
        return (
          <CourseHomeScreen
            courseId={screen.courseId}
            onBack={goBack}
            onUnitPress={unitId =>
              navigateTo({ name: 'UnitContents', unitId, courseId: screen.courseId })
            }
            onReviewPress={() =>
              navigateTo({
                name: 'ReviewSession',
                courseId: screen.courseId,
                from: 'CourseHome',
              })
            }
          />
        );

      case 'UnitContents':
        return (
          <UnitContentsScreen
            unitId={screen.unitId}
            courseId={screen.courseId}
            onBack={goBack}
            onOpen={navigateTo}
          />
        );

      case 'ExerciseRunner': {
        const backToUnit = goBack;
        // The text these exercises are about, when the unit has one. This navigator holds
        // one screen and no stack, so opening the lesson leaves the runner exactly as
        // tapping Back would — and the way back from the lesson is the unit, which is
        // also the way back from the runner (plan 54 phase 7).
        const sourceLessonId = screen.sourceLessonId;
        const openSourceLesson =
          sourceLessonId === undefined
            ? undefined
            : () =>
                navigateTo({
                  name: 'LessonReader',
                  lessonId: sourceLessonId,
                  unitId: screen.unitId,
                  courseId: screen.courseId,
                });
        return (
          <ExerciseRunnerScreen
            key={screenSeq}
            exerciseIds={screen.exerciseIds}
            startIndex={screen.startIndex}
            onBack={backToUnit}
            onComplete={backToUnit}
            onOpenSourceLesson={openSourceLesson}
            unitId={screen.unitId}
            courseId={screen.courseId}
            sourceLessonId={sourceLessonId}
            onOpen={navigateTo}
          />
        );
      }

      case 'ReviewSession':
        return (
          <ReviewSessionScreen deck={screen.deck} onBack={goBack} />
        );

      case 'MyWords':
        return (
          <MyWordsScreen
            onBack={goBack}
            onOpenDeck={deck => navigateTo({ name: 'ModeSelector', deck })}
          />
        );

      case 'VocabularyList':
        return (
          <VocabularyListScreen
            listId={screen.listId}
            unitId={screen.unitId}
            courseId={screen.courseId}
            onBack={goBack}
            onLearn={deck => navigateTo({ name: 'ModeSelector', deck })}
            onOpen={navigateTo}
          />
        );

      case 'LessonReader': {
        // The text's exercises, as its unit worked them out. None — a text opened from the
        // runner's «To the text», or one with nothing after it — and the reader just closes.
        const lessonId = screen.lessonId;
        const practiceIds = screen.exerciseIds ?? [];
        return (
          <LessonReaderScreen
            lessonId={lessonId}
            courseId={screen.courseId}
            unitId={screen.unitId}
            onBack={goBack}
            alreadyRead={screen.alreadyRead === true}
            practiceIds={screen.exerciseIds}
            onOpen={navigateTo}
            onOpenRule={(ruleId, unitId) =>
              navigateTo({
                name: 'GrammarRuleReader',
                ruleId,
                unitId,
                courseId: screen.courseId,
                returnTo: screen,
              })
            }
            onOpenExercises={exerciseIds =>
              navigateTo({
                name: 'ExerciseRunner',
                exerciseIds,
                startIndex: 0,
                unitId: screen.unitId,
                courseId: screen.courseId,
                sourceLessonId: lessonId,
              })
            }
            onPractice={
              practiceIds.length === 0
                ? undefined
                : () =>
                    navigateTo({
                      name: 'ExerciseRunner',
                      exerciseIds: practiceIds,
                      startIndex: 0,
                      unitId: screen.unitId,
                      courseId: screen.courseId,
                      sourceLessonId: lessonId,
                    })
            }
          />
        );
      }

      case 'GrammarRuleReader':
        return (
          <GrammarRuleReaderScreen
            ruleId={screen.ruleId}
            courseId={screen.courseId}
            unitId={screen.unitId}
            onBack={goBack}
            onPracticePress={exerciseIds =>
              navigateTo({
                name: 'ExerciseRunner',
                exerciseIds,
                startIndex: 0,
                unitId: screen.unitId,
                courseId: screen.courseId,
              })
            }
          />
        );

      case 'Settings':
        return (
          <SettingsScreen
            onBack={goBack}
            onOpenLanguage={() => navigateTo({ name: 'AppLanguage' })}
            onOpenAccount={() => navigateTo({ name: 'Account' })}
            onOpenExperiments={() => navigateTo({ name: 'Experiments' })}
          />
        );

      case 'AppLanguage':
        return <AppLanguageScreen onBack={goBack} />;

      case 'Experiments':
        return <ExperimentsScreen onBack={goBack} />;

      case 'Account':
        return (
          <AccountScreen
            onBack={goBack}
            onEditName={() => navigateTo({ name: 'EditName' })}
            onEditIntake={() => navigateTo({ name: 'Intake' })}
            onDeleteAccount={() => navigateTo({ name: 'DeleteAccount' })}
          />
        );

      case 'EditName':
        return <EditNameScreen onBack={goBack} />;

      case 'Intake':
        return <IntakeEditScreen onBack={goBack} />;

      case 'DeleteAccount':
        return <DeleteAccountScreen onBack={goBack} />;

      case 'Subscription':
        return (
          <SubscriptionScreen
            onBack={goBack}
            onOpenCourse={courseId => navigateTo({ name: 'CourseHome', courseId })}
          />
        );

      case 'School':
        return (
          <SchoolScreen
            schoolId={screen.schoolId}
            groupId={screen.groupId}
            onBack={goBack}
            onOpenCourse={courseId => navigateTo({ name: 'CourseHome', courseId })}
            onLeft={() => navigateTo({ name: 'Profile' })}
          />
        );

      case 'Profile':
        return (
          <ProfileScreen
            onOpenSettings={() => navigateTo({ name: 'Settings' })}
            onOpenAccount={() => navigateTo({ name: 'Account' })}
            onOpenSubscription={() => navigateTo({ name: 'Subscription' })}
            onOpenSchool={(schoolId, groupId) =>
              navigateTo({ name: 'School', schoolId, ...(groupId ? { groupId } : {}) })
            }
          />
        );

      case 'Practice':
        return (
          <PracticeScreen
            due={due}
            onStartReview={() =>
              navigateTo({ name: 'ReviewSession', from: 'Practice' })
            }
            onOpenMyWords={() => navigateTo({ name: 'MyWords' })}
            onOpenSoundSession={() => navigateTo({ name: 'SoundSession' })}
            onOpenDeck={deck => navigateTo({ name: 'ModeSelector', deck })}
            onOpenMistake={row =>
              navigateTo({
                name: 'ExerciseRunner',
                exerciseIds: [row.exerciseId],
                startIndex: 0,
                unitId: row.unitId,
                courseId: row.courseId,
                origin: 'practice',
              })
            }
            onOpenDueExercise={row =>
              navigateTo({
                name: 'ExerciseRunner',
                exerciseIds: [row.exerciseId],
                startIndex: 0,
                unitId: row.unitId,
                courseId: row.courseId,
                origin: 'practice',
              })
            }
            onOpenGrammar={row =>
              navigateTo({
                name: 'GrammarReview',
                ruleId: row.ruleId,
                courseId: row.courseId,
                unitId: row.unitId,
              })
            }
          />
        );

      case 'GrammarReview':
        return (
          <GrammarReviewScreen
            ruleId={screen.ruleId}
            courseId={screen.courseId}
            unitId={screen.unitId}
            onBack={goBack}
            onOpenRule={() =>
              navigateTo({
                name: 'GrammarRuleReader',
                ruleId: screen.ruleId,
                unitId: screen.unitId,
                courseId: screen.courseId,
                returnTo: screen,
              })
            }
            onStart={exerciseIds =>
              navigateTo({
                name: 'ExerciseRunner',
                exerciseIds,
                startIndex: 0,
                unitId: screen.unitId,
                courseId: screen.courseId,
                origin: 'practice',
              })
            }
          />
        );

      case 'Notifications':
        return <NotificationsScreen onNavigate={navigateTo} />;

      case 'Submission':
        return (
          <SubmissionScreen
            submissionId={screen.submissionId}
            exerciseId={screen.exerciseId}
            parentLabel={
              screen.returnTo?.name === 'Today' ? t('nav.today') : t('nav.notifications')
            }
            onBack={goBack}
            onOpenAssistant={(context, title) =>
              navigateTo({
                name: 'Assistant',
                context,
                ...(title ? { contextLabel: title } : {}),
                returnTo: screen,
              })
            }
          />
        );

      case 'SoundSession':
        return (
          <SoundSessionScreen
            atomId={screen.atomId}
            onBack={goBack}
            onOpenCard={atomId => navigateTo({ name: 'SoundCard', atomId })}
          />
        );

      case 'SoundCard':
        return (
          <SoundCardScreen
            atomId={screen.atomId}
            onBack={goBack}
            onTrain={atomId => navigateTo({ name: 'SoundSession', atomId })}
          />
        );

      case 'Assistant':
        return <AssistantScreen route={screen} onBack={goBack} onNavigate={navigateTo} />;

      case 'Today':
        return (
          <TodayScreen
            due={due}
            onNavigate={navigateTo}
            onOpenTab={handleTabPress}
          />
        );
    }
  };

  const showTabBar = showsTabBar(screen);

  // Every screen past this point is the learner's own; without a session there is only
  // the way in.
  if (authStatus !== 'signedIn') return <AuthScreen />;
  if (onboarding.status === 'checking') {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.accent300} />
      </View>
    );
  }
  if (onboarding.status === 'needed' && authUser) {
    return (
      <OnboardingScreen
        userId={authUser.id}
        intake={onboarding.intake}
        onFinished={() => {
          onboarding.complete();
          setScreen({ name: 'Today' });
        }}
      />
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        <BackInterceptProvider handlerRef={interceptRef}>
          <TrainSoundProvider onTrain={atomId => navigateTo({ name: 'SoundSession', atomId })}>
            {renderScreen()}
          </TrainSoundProvider>
        </BackInterceptProvider>
      </View>
      {/* Today shows the same news in its own card, so it takes no second banner. */}
      {showTabBar && screen.name !== 'Today' && <OfflineSessionBanner />}
      {showTabBar && (
        <TabBar
          activeTab={activeTab}
          onTabPress={handleTabPress}
          badges={{ Practice: due.count, Notifications: unread }}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
