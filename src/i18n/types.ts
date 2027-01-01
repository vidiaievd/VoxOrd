import type { PluralForms } from './pluralize';
import type { IntakeTranslations } from './intake/en';

export interface Translations {
  /** The pronunciation theory pop-up (platform plan 91-pronunciation, phase 9, T3). */
  pronunciationTheory: {
    open: string;
    openTab: string; // '{tab}'
    card: string;
    close: string;
    missing: string;
  };
  /** The learner's onboarding questionnaire and its editing (plan 97, steps 16–17). */
  intake: IntakeTranslations;
  /** The screen before the app: signing in, or waiting for the connection. */
  auth: {
    /** Signing in with the fingerprint (or the device PIN) instead of the password. */
    biometric: {
      promptTitle: string;
      lockedTitle: string;
      lockedBody: string;
      unlock: string;
      usePassword: string;
      offerTitle: string;
      offerMessage: string;
      offerConfirm: string;
      offerLater: string;
      settingLabel: string;
    };
    /** Signing in, from the screen before the app (plan 97: links to the other ways in). */
    signIn: {
      forgotPassword: string;
      noAccount: string;
      createAccount: string;
      notVerified: string; // '{email}'
      /** Sign-in got no answer from the server (1.8-177). */
      offline: string;
    };
    /** Creating a learner's account in the app (plan 97, step 14). */
    register: {
      title: string;
      email: string;
      password: string;
      showPassword: string;
      hidePassword: string;
      passwordHint: string;
      acceptTerms: string; // '{terms}', '{privacy}' — the two links' words below
      terms: string;
      privacy: string;
      ageConfirmed: string;
      submit: string;
      haveAccount: string;
      signIn: string;
      teacherNote: string;
      problem: {
        emailInvalid: string;
        passwordWeak: string;
        termsRequired: string;
        ageRequired: string;
        emailTaken: string;
        refused: string;
        offline: string;
      };
    };
    /** «Check your email»: the six-digit code from the letter (plan 97, step 15). */
    verify: {
      title: string;
      sentTo: string; // '{email}'
      codeLabel: string;
      submit: string;
      resend: string;
      resendIn: string; // '{seconds}'
      resent: string;
      changeEmail: string;
      backToSignIn: string;
      linkFallback: string;
      invalid: PluralForms; // '{count}' tries left
      expired: string;
      unavailable: string;
      signInRequired: string;
      offline: string;
    };
    subtitle: string;
    offlineTitle: string;
    offlineBody: string;
    /** Sign-in screen after the server ended the session (OQ-52). */
    sessionEndedTitle: string;
    sessionEndedBody: string;
    sessionEndedUnsent: string;
    sessionEndedUnsentNoEmail: string;
    /** Above the tab bar while the app works from the stored session, without the server. */
    offlineSessionBanner: string;
    offlineSessionPending: string; // '{count}'
    /** A sync queue near its cap: the oldest answers are about to be dropped. */
    offlineQueueNearlyFull: string;
  };
  /** The screen shown instead of the app when a screen crashes (`ErrorBoundary`). */
  crash: {
    title: string;
    body: string;
    share: string;
    retry: string;
  };
  nav: {
    pressAgainToExit: string;
    today: string;
    courses: string;
    practice: string;
    notifications: string;
    profile: string;
    /** The Practice badge in words, for screen readers: «Practice, 18 due». */
    practiceDue: PluralForms; // '{count}'
    /** The Notifications badge in words. */
    notificationsUnread: PluralForms; // '{count}'
  };

  /** The Notifications tab (plan 06 fills in the feed). */
  notifications: {
    title: string;
    empty: string;
    emptyBody: string;
    readAll: string;
    filter: { all: string; work: string; course: string };
    offline: string;
    emptyFilter: string;
    emptyWork: string;
    emptyCourse: string;
    loadError: string;
    retry: string;
    loadMore: string;
    footer: string; // text before the link
    footerLink: string;
    unreadLabel: string;
    openWork: string;
    /** «on Monday» — the preposition is part of the word, it differs by language and day. */
    weekday: {
      mon: string;
      tue: string;
      wed: string;
      thu: string;
      fri: string;
      sat: string;
      sun: string;
    };
    row: {
      workFallback: string;
      passed: string; // '{title}'
      returned: string; // '{title}'
      passedItems: string; // '{approved}' '{total}'
      score: string; // '{percent}'
      returnedHint: string;
      hasComment: string;
      aiReviewed: string;
      aiPassed: string;
      assignment: string;
      assignmentDue: string;
      classMoved: string;
      examMoved: string;
      classCancelled: string;
      examCancelled: string;
      classRestored: string;
      examRestored: string;
      class: string; // '{weekday}' '{time}'
      exam: string; // '{weekday}' '{time}'
      classRange: string; // '{start}' '{end}'
      enrollmentApproved: string;
      enrollmentRejected: string;
      groupJoined: string;
      groupJoinedNamed: string; // '{group}'
      tutorJoined: string;
      groupWithTutor: string; // '{tutor}'
    };
  };

  /** Home — «Today»: carry on with a course, review what is due, open another course. */
  today: {
    greeting: string; // '{name}'
    greetingPlain: string;
    subtitle: string;
    continue: string;
    continueCta: string;
    unitProgress: string; // '{done}', '{total}'
    reviewTitle: string;
    reviewDue: PluralForms; // '{count}'
    reviewNone: string;
    reviewedToday: string; // '{count}'
    reviewStart: string;
    noCourses: string;
    noCoursesDesc: string;
    /** The third header line: the one thing that is on today, in order of priority. */
    dayLine: {
      offline: string;
      welcome: string;
      reviewsAndClassToday: PluralForms; // '{count}'
      reviewsAndClassOn: PluralForms; // '{count}', '{weekday}' — a `weekdayOn` value
      classToday: string; // '{time}'
      reviewsOnly: PluralForms; // '{count}'
    };
    /** «в понедельник» — a weekday as the time of something, keyed like `Date.getDay()`. */
    weekdayOn: {
      sun: string;
      mon: string;
      tue: string;
      wed: string;
      thu: string;
      fri: string;
      sat: string;
    };
    minutes: string; // '{min}'
    onPhone: string;
    needsNetwork: string;
    nextInUnit: string;
    courseDone: string;
    courseDoneHint: string;
    courseDoneCta: string;
    unlockOnline: string;
    continueA11y: string; // '{title}', '{meta}'
    reviewDueNow: string; // '{min}'
    reviewSplit: string; // '{words}', '{exercises}'
    reviewStartShort: string;
    reviewOffline: string;
    reviewUnavailableHint: string;
    first: {
      title: string;
      bodyCatalogue: string;
      bodySchool: string;
      cta: string;
      offlineHint: string;
    };
    /** Block 3: a group opened a course to the learner. */
    groupAccess: string; // '{group}', '{school}', '{course}'
    groupAccessNoCourse: string; // '{group}', '{school}' — the course's name could not be read
    openCourse: string;
    dismiss: string;
    /** Block 6: the latest review, and what is still waiting. */
    /** Block 2 (C): the assistant's line in the flow. */
    assist: {
      ask: string; // '{unit}'
      askPlain: string;
      voice: string;
    };
    teacher: {
      title: string;
      /** C: the latest review, talked over with the assistant. */
      discuss: string;
      waiting: string; // '{count}'
      offline: string;
      aiDrafted: string;
      /** A model's word on the school's behalf (plan 80): waiting for the teacher, counted at the term, or given. */
      aiProvisional: string;
      aiAcceptedAtTerm: string;
      aiVerdict: string;
      aiQuote: string; // '{comment}'
    };
    /** Block 6b (D): the latest work a model reviewed on its own. */
    aiReviewed: {
      title: string;
      open: string;
      rewrite: string;
    };
    /** Work nobody reviews, waiting for the learner's own rating (plan 96, П-15). */
    selfCheck: {
      title: string;
      body: string;
      more: string; // '{count}'
      rate: string;
      /** Rows a model has read in advisory mode (platform plan 91, 1.8-91). */
      advisoryTitle: string;
      advisoryBody: string;
      suggested: string;
      reading: string;
      confirm: string;
    };
    /** Block D2: prompts for the assistant, made on the phone. */
    suggest: {
      title: string;
      unit: string; // '{unit}'
      topic: string; // '{topic}'
      work: string; // '{title}'
    };
    /** Block D3: the period's AI-review credits — credits, never a count of reviews. */
    aiCredits: {
      line: string; // '{used}', '{total}'
      until: string; // '{date}'
      more: string;
    };
    /** Block 10. */
    soloWriting: {
      title: string;
      /** Before the body, when the plan has «Check» (`ai.practice`). */
      precheck: string;
      /** The same on a paid plan (Student+): no «free, a few times a month». */
      precheckPlan: string;
      body: string;
      /** The body when a model reviews the hand-in and suggests the rating (`ai.review_advisory`). */
      bodyAdvisory: string;
      findSchool: string;
    };
    /** A submission's state, as a tag. The engine has two verdicts, so no «partial» or «failed». */
    status: {
      passed: string;
      rewrite: string;
      atTeacher: string;
      selfCheck: string;
    };
    /** Block 7. */
    nextClass: {
      title: string;
      /** C: get ready for the class with the assistant. */
      prepare: string;
      today: string;
      tomorrow: string;
      inDays: PluralForms; // '{count}'
      room: string; // '{room}'
    };
    /** «пн» — a weekday on a date tile, keyed like `Date.getDay()`. */
    weekdayShort: {
      sun: string;
      mon: string;
      tue: string;
      wed: string;
      thu: string;
      fri: string;
      sat: string;
    };
    /** Block 8. */
    assignment: {
      title: string; // '{title}'
      due: string; // '{date}'
    };
    /** Block 11: what the profile says is weak — topics only, never numbers. */
    workOnThis: {
      title: string;
      body: string;
      cta: string;
      skill: {
        listening: string;
        reading: string;
        spoken: string;
        written: string;
      };
      focus: {
        vocabulary: string;
        grammar: string;
        orthography: string;
        pronunciation: string;
        phonology: string;
        pragmatics: string;
      };
    };
  };
  /** One piece of work handed to a reviewer, opened from Today or a notification. */
  submission: {
    fallbackTitle: string;
    waiting: string;
    commentBy: string; // '{teacher}'
    commentUnsigned: string;
    approvedNoComment: string;
    returnedNoComment: string;
    marks: string;
    mark: string; // '{mark}'
    loadFailed: string;
    discuss: string;
  };
  /** The learner's assistant (mobile redesign 03; platform plan 83). */
  assistant: {
    title: string;
    subtitleCourse: string; // '{course}'
    subtitleAll: string;
    close: string;
    /** Always at the top of the thread, not dismissible. */
    aiLabel: string;
    empty: string;
    contextUnit: string; // '{label}'
    contextUnitUnnamed: string;
    contextSubmission: string; // '{label}'
    contextSubmissionUnnamed: string;
    contextClass: string; // '{label}'
    contextClassUnnamed: string;
    contextWord: string; // '{label}'
    /** For screen readers: what tapping the chip does. */
    contextRemoveHint: string;
    contextRemoved: string;
    contextRestore: string;
    citeGrammarRule: string; // '{title}'
    citeLesson: string; // '{title}'
    citeUnit: string; // '{title}'
    citeWord: string; // '{title}'
    citeMyWord: string; // '{title}'
    addWord: string; // '{lemma}'
    placeholder: string;
    listening: string;
    mic: string;
    micStop: string;
    micUnavailable: string;
    send: string;
    needsNetwork: string;
    typing: string;
    refused: string;
    refusedFree: string;
    refusedQuota: string;
    silent: string;
    rateLimited: string;
    unreachable: string;
    retry: string;
    helpful: string;
    notHelpful: string;
    feedbackFailed: string;
  };
  /** What kind of material an item is, for «Lesson · 5 min». */
  itemType: {
    lesson: string;
    vocabulary_list: string;
    grammar_rule: string;
    exercise: string;
  };
  /** The type of an untitled exercise, by its template code (plan 91, 1.8-72). */
  templateName: Record<string, string>;
  home: {
    appSubtitle: string;
    learned: string;
    wordCount: string; // '{learned}/{total} learned'
    myDecks: string;
    deckWords: string; // '{count} words'
    studyNow: {
      title: string;
      courseDue: PluralForms; // '{count} course words due'
      localDue: PluralForms; // '{count} words due in your decks'
    };
  };

  deckCard: {
    new: string;
    repeat: string;
    done: string;
    noDecksYet: string;
  };

  card: {
    /** Before the answer: the button, and what the covered half asks. */
    showTranslation: string;
    showWord: string;
    recallMeaning: string;
    word: string;
    translation: string;
    allDone: string;
    allDoneDesc: string; // '{deckTitle}'
    backToDecks: string;
    repeat: string;
    learned: string;
    sayInNorwegian: string;
    sayInLanguage: string;
    sessionDone: string;
    sessionDoneDesc: string; // '{count}'
    /** The microphone on the back (platform plan 106, К4). */
    say: {
      listening: string;
      sayAndCheck: string;
      sayIt: string;
      score: string;
      weakSound: string;
      train: string;
      wordLimit: string;
      checksSpent: string;
    };
    bucket: {
      new: string;
      learning: string;
      learned: string;
    };
  };

  account: {
    kicker: string;
    groupData: string;
    name: string;
    nameEmpty: string;
    email: string;
    editNameTitle: string;
    editNameHint: string;
    nameSaveFailed: string;
    delete: string;
    deleteTitle: string;
    deleteBody: string;
    deleteContinue: string;
    needsNetwork: string;
    deletePasswordTitle: string;
    deletePasswordHint: string;
    password: string;
    deleteConfirm: string;
    wrongPassword: string;
    contactSupport: string;
    locked: string;
    deleteFailed: string;
    deleteDone: string;
    deletionCancelled: string;
  };

  /** «Download my data» on the Account screen (ssz-platform plan 96, step 19). */
  dataExport: {
    group: string;
    request: string;
    requestSub: string;
    requested: string;
    preparing: string;
    preparingSub: string;
    download: string;
    availableUntil: string;
    next: string;
    soonerSupport: string;
    lastFailed: string;
    requestFailed: string;
    openFailed: string;
    loadFailed: string;
  };
  subscription: {
    title: string;
    kicker: string;
    free: string;
    included: string;
    aiReview: string;
    ofTotal: string;
    assistant: string;
    practice: string;
    nothingIncluded: string;
    untilDate: string;
    schoolAccess: string;
    paidBy: string;
    schoolNote: string;
  };

  school: {
    kicker: string;
    group: string;
    classes: string;
    nextClass: string;
    courses: string;
    sees: string;
    seesProgress: string;
    seesWork: string;
    leave: string;
    leaveTitle: string;
    leaveBody: string;
    leaveFailed: string;
    notFound: string;
  };

  profile: {
    viaEmail: string;
    sub: {
      kicker: string;
      free: string;
      trial: string;
      until: string;
      credits: string;
      manage: string;
      details: string;
    };
    schools: string;
    schoolMeta: string;
    schoolGroup: string;
    schoolNoGroup: string;
    progress: string;
    skills: {
      vocabulary: string;
      grammar: string;
      reading: string;
      listening: string;
      speaking: string;
      writing: string;
    };
  };
  experiments: {
    title: string;
    note: string;
    reverseCards: string;
    reverseCardsNote: string;
    cardPronunciation: string;
    cardPronunciationNote: string;
    cardHalves: string;
    cardHalvesNote: string;
  };
  settings: {
    title: string;
    statistics: string;
    languageRegion: string;
    appearance: string;
    learning: string;
    about: string;
    uiLanguage: string;
    learningLang: string;
    learningLangValNO: string;
    theme: string;
    designTheme: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
    cardsPerSession: string;
    showWordForms: string;
    showOrdboken: string;
    activeCount: string;
    version: string;
    feedback: string;
    sectionLearning: string;
    spellingHint: string;
    spellingHintAlways: string;
    spellingHintAfterMistake: string;
    spellingHintNever: string;
    account: string;
    signedInAs: string;
    signOut: string;
    signOutConfirmTitle: string;
    signOutConfirmMessage: string;
    signOutPendingMessage: string; // '{count}'
    signOutOfflineNote: string;
    /** What signing out takes off the phone (platform plan 91, 1.8-167). */
    signOutErasesNote: string;
    /** Downloading the courses for use without the network. */
    offline: string;
    offlineDownload: string;
    offlineDownloading: string;
    offlineNever: string;
    /** The last download skipped media: the phone had too little free space. */
    offlineLowStorage: string;
    offlineUnitsAhead: string;
    offlineUnitsAll: string;
    offlineMediaOnCellular: string;
    /** Media of the due grammar rules' review sets on the phone (platform plan 91, 1.8-169). */
    offlineReviewMedia: string;
    offlineMediaClear: string;
    offlineMediaClearMessage: string;
    developer: string;
    apiBaseUrl: string;
    apiBaseUrlSave: string;
    apiBaseUrlSaved: string;
    notificationsGroup: string;
    dailyGoal: string;
    minutesValue: string;
    translationLanguage: string;
    autoplayAudio: string;
    reviewReminder: string;
    reviewReminderEvery: string;
    reviewReminderTime: string;
    notifWork: string;
    notifSchool: string;
    downloadAhead: string;
    wifiOnly: string;
    onThisPhone: string;
    appLanguage: string;
    /** «As on the phone»: the interface follows the phone's language. */
    appLanguageSystem: string;
    appLanguageNote: string;
    /** A language's name in the interface language — the line under its endonym. */
    languageNames: { ru: string; uk: string; en: string };
  };

  courses: {
    title: string;
    loginEmail: string;
    loginPassword: string;
    loginSubmit: string;
    loginSubmitting: string;
    loginMfaNotSupported: string;
    noCoursesYet: string;
    noCoursesYetDesc: string;
    loadError: string;
    retry: string;
  };

  coursesTab: {
    mine: string;
    catalog: string;
    nowStudying: string;
    schoolTag: string; // '{name}'
    unitN: string; // '{n}', '{title}'
    next: string; // '{title}'
    unitsDone: string; // '{done}', '{total}'
    continue: string;
    courseDone: string;
    repeatMaterial: string;
    moreCourses: string;
    history: string;
    historyFinished: string; // '{date}'
    historyUnavailable: string;
    historyUnavailableNote: string;
    historyUnavailableCount: PluralForms; // '{count}'
    historyUnavailableCountNote: string;
    selfStudy: string;
    school: string;
    notStarted: string;
    onPhone: PluralForms; // '{count}', '{size}'
    nextUnits: PluralForms; // '{count}'
    nextUnitsWifi: PluralForms; // '{count}'
    sizeMb: string;
    sizeGb: string;
    openCatalog: string;
  };

  /** The catalogue segment and a course before enrolment (plan 04 step 9, Courses spec §5.3, 5c). */
  catalog: {
    search: string;
    language: string;
    level: string;
    allLanguages: string;
    allLevels: string;
    skill: string;
    allSkills: string;
    group: string; // '{lang}', '{level}'
    mine: string;
    units: PluralForms; // '{count}'
    empty: string;
    reset: string;
    loadError: string;
    retry: string;
    learn: string;
    program: string;
    allUnits: PluralForms; // '{count}'
    fewerUnits: string;
    unitN: string; // '{n}'
    enroll: string;
    enrollNote: string;
    enrollFailed: string;
    enrollForbidden: string;
    openCourse: string;
    paidNote: string;
    schoolNote: string;
    offlineNote: string;
    picksTitle: string; // '{level}'
    picksTitleNoLevel: string;
    lang: {
      nb: string;
      nn: string;
      no: string;
      en: string;
      de: string;
      es: string;
      fr: string;
      uk: string;
      ru: string;
      ja: string;
    };
  };

  /** «Find a school» and a school's page (plan 04 step 9c). */
  findSchool: {
    title: string;
    intro: string;
    search: string;
    loadError: string;
    empty: string;
    none: string;
    clear: string;
    mine: string;
    open: string;
    rowTitle: string;
    rowBody: string;
    application: string;
    language: string;
    level: string;
    notSaying: string;
    levelUnknown: string;
    apply: string;
    reapply: string;
    applyNote: string;
    offlineNote: string;
    sent: string;
    applyFailed: string;
    applyGone: string;
    openCourses: string;
    statePending: string;
    stateAccepted: string;
    stateMember: string;
    stateClosed: string;
    stateRejected: string;
    tagPending: string;
    tagAccepted: string;
  };

  /** A school that is blocked or closed by the platform (plan 90, phase 5). */
  schoolLifecycle: {
    suspendedTitle: string;
    suspended: string;
    suspendedDays: string; // '{days}'
    closedTitle: string;
    closed: string;
    unmaintained: string;
    unmaintainedNote: string;
    obsolete: string;
    obsoleteNote: string;
    obsoleteHistoryNote: string;
    schoolSuspended: string;
    schoolClosed: string;
    /** Answers given offline that the school refused on sync; kept until it reopens. */
    held: string; // '{count}'
    discarded: string; // '{count}'
    discardedDismiss: string;
    blockedStart: string;
    blockedBack: string;
  };
  courseHome: {
    loadError: string;
    noUnits: string;
    statusDone: string;
    statusActive: string;
    statusLocked: string;
    mastery: string;
    skillVocabulary: string;
    skillGrammar: string;
    skillReading: string;
    skillListening: string;
    skillSpeaking: string;
    skillWriting: string;
    reviewsDue: PluralForms; // '{count} reviews due'
    startReview: string;
    dueLabel: string;
    allReviewed: string;
    masteryLabel: string;
    bySkill: string;
    units: string;
    unitProgress: string; // '{done} of {total}'
    unitProgressNext: string; // '{done} of {total} · next: {title}'
    unitMaterials: PluralForms; // '{count} items'
    lockedReason: string;
    menu: string;
    downloadCourse: string;
    removeFromPhone: string;
    leaveCourse: string;
    downloadStarted: string;
    downloadFailed: string;
    removed: string;
    leaveTitle: string;
    leaveMessage: string; // '{course}'
    leaveConfirm: string;
    leaveFailed: string;
    unitNotSaved: string;
  };

  unitContents: {
    title: string;
    loadError: string;
    noItems: string;
    otherItems: string;
    untitled: string;
    duration: string; // '{minutes} min'
    statusCompleted: string;
    statusSubmitted: string;
    /** Under a row handed in offline: it goes to the server with the network (plan 91, 1.8-85). */
    queuedForSync: string;
    statusInProgress: string;
    statusMistakes: string;
    statusAvailable: string;
    statusLocked: string;
    masteryPercent: string; // 'Mastery: {percent}%'
    header: string; // 'Unit {n} · {done} of {total}'
    saved: string;
    notSaved: string;
    saving: string;
    savedSize: string; // '{size}'
    savingPct: string; // '{pct}'
    sizeMb: string; // '{mb}'
    sizeUnderMb: string;
    secTexts: string;
    secWordsGrammar: string;
    secExercises: string; // '{count}'
    continueItem: string; // '{item}'
    nextUnit: string; // '{unit}'
    kindText: string;
    kindAudio: string;
    kindGuide: string;
    kindDialogue: string;
    kindWords: string;
    kindRule: string;
    kindExercise: string;
    metaRule: string; // '{percent}'
    lockedToast: string;
    outsideWindowToast: string;
    itemNotSaved: string;
    needsNetwork: string;
    notOnPhone: string;
    needsNetworkToast: string;
  };

  /** «My words» — words the student adds from a text (plan 75). */
  myWords: {
    /** The way to the «My words» set's page (1.8-180). */
    practice: string;
    practiceDue: PluralForms; // '{count} due'
    deck: string;
    noDeck: string;
    title: string;
    homeHint: string;
    deckTitle: string;
    empty: string;
    emptyHint: string;
    loadError: string;
    pendingSection: string;
    wordsSection: string;
    translationPlaceholderShort: string;
    saveTranslation: string;
    saveError: string;
    courseBadge: string;
    /** On a word of a unit's list that the student added themselves. */
    mineBadge: string;
    searchPlaceholder: string;
    searchOpen: string;
    noMatches: string;
    deleteHint: string;
    deleteTitle: string;
    deleteMessage: string;
    deleteConfirm: string;
    add: string;
    save: string;
    translationPlaceholder: string;
    /** Under the dictionary form when the text had another form: «in the text: {form}». */
    inText: string;
    fromCourse: string;
    alreadyAdded: string;
    waitingForTranslation: string;
    added: string;
    queued: string;
    refused: string;
    /** Shown over the kept list when the server cannot be reached. */
    offlineNote: string;
    /** Section of words added offline, still on their way: '{count}'. */
    queuedSection: string;
    queuedHint: string;
    needsNetwork: string;
  };
  /** Pronunciation under a text: what to show and the legend of each sign (platform plan 86). */
  /** The pronunciation session (platform plan 86, VoxOrd step 15). */
  soundSession: {
    title: string;
    back: string;
    start: {
      begin: string;
      resume: string;
      starting: string;
      hint: string;
      lowBudget: string;
      schoolPays: string;
      trainSound: string;
      chosen: string;
    };
    refused: {
      SESSION_LIMIT: string;
      POOL_EMPTY: string;
      POOL_EMPTY_UNTIL: string;
      NOT_AVAILABLE: string;
      generic: string;
      retry: string;
    };
    progress: {
      diagnostic: string;
      takes: string;
      sounds: string;
    };
    status: {
      pending: string;
      open: string;
      passed: string;
      failed: string;
      /** Its words could not be measured and nothing on it passed (platform plan 91, 1.8-123). */
      skipped: string;
    };
    step: {
      sayWord: string;
      sayPair: string;
      /** A length pair asks the long word only (F2). */
      sayLong: string;
      sayPhrase: string;
      sayPairNow: string;
      frame: string;
      /** A sound is said as the word alone; only the toneme keeps its phrase (F1). */
      alone: string;
      shortForCompare: string; // '{word}'
      tone1: string;
      tone2: string;
      slow: string;
      slowA11y: string; // '{word}'
      playing: string;
      noClip: string;
      wordAlone: string;
      wordAloneA11y: string; // '{word}'
      howTo: string;
      drill: string;
      commonError: string;
      listen: string;
    };
    record: {
      record: string;
      stop: string;
      recording: string;
      hearing: string;
      micDenied: string;
      micMissing: string;
      speak: string;
      listening: string;
      autoStop: string;
      nothingHeard: string;
    };
    compare: {
      reference: string;
      yours: string;
      hint: string;
    };
    /** The word's two views — W1, platform plan 91. */
    view: { label: string; sounds: string; wave: string };
    notice: {
      uploadFailed: string;
      notReady: string;
      inaudible: string;
      tryAgain: string;
      stale: string;
    };
    verdict: {
      passed: string;
      missed: string;
      unmeasured: string;
      tone: {
        like_reference: string;
        other_tone: string;
        unsure: string;
      };
      /** Why a take measured nothing (platform plan 91, 1.8-123). */
      why: {
        quiet: string;
        unreadable: string;
        not_heard: string;
        /** The same, for a word said alone (1.8-155). */
        not_heard_alone: string;
        melody_unclear: string;
      };
      next: string;
      toEnd: string;
    };
    events: {
      sound_passed: string;
      sound_failed: string;
      element_passed: string;
      /** The word measured nothing twice in a row; the session went on (1.8-123). */
      element_skipped: string;
      word_unavailable: string;
      side_passed: string;
      diagnostic_done: string;
    };
    ending: {
      title: string;
      body: string;
      stopped: string;
      take_limit: string;
      finish: string;
      submitting: string;
      retry: string;
    };
    result: {
      title: string;
      score: string;
      GOOD: string;
      HARD: string;
      AGAIN: string;
      none: string;
      passes: string;
      fails: string;
      weak: string;
      flagged: string;
      again: string;
      empty: string;
      cardsNote: string;
      dayDone: string;
    };
    broken: {
      title: string;
      body: string;
      reload: string;
      restart: string;
    };
    syllables: {
      caption: string;
      model: string;
      yours: string;
      syllable: string;
      up: string;
      down: string;
      level: string;
    };
    card: {
      train: string;
      ipa: string;
      description: string;
      howTo: string;
      drill: string;
      commonError: string;
      carriers: string;
      loading: string;
      failed: string;
      notFound: string;
      open: string;
    };
    practiceTitle: string;
    practiceSub: string;
  };
  prosody: {
    lensGroup: string;
    modeMeaning: string;
    modeSentences: string;
    modeText: string;
    lensStress: string;
    lensSounds: string;
    lensRespell: string;
    lensMelody: string;
    legendShow: string;
    legendTitle: string;
    legendStressed: string;
    legendLong: string;
    legendSilent: string;
    legendTie: string;
    legendWeak: string;
    legendRespell: string;
    legendRespellSigns: string;
    legendTone1: string;
    legendTone2: string;
    legendDot: string;
    legendAccent: string;
    legendFall: string;
    legendRise: string;
    /** The sentence card: one sentence of a reading, said and heard on its own (plan 86, step 7e.2). */
    drill: {
      group: string;
      position: string;
      previous: string;
      next: string;
      say: string;
      stop: string;
      sending: string;
      checking: string;
      micDenied: string;
      micMissing: string;
      failed: string;
      closed: string;
      busy: string;
    };
  };
  lessonReader: {
    title: string;
    loadError: string;
    noContent: string;
    unsupportedKind: string;
    noTranslation: string;
    /** The strip under the header that plays a text's recording. */
    narration: {
      label: string;
      play: string;
      pause: string;
      back: string;
      forward: string;
      speed: string;
      error: string;
    };
    /** The button at the end of a text that leads into its exercises. */
    annotationPhrase: string;
    annotationGrammar: string;
    showNote: string;
    showRule: string;
    openRule: string;
    toExercises: string;
    /** On to the unit's next step, whatever it is; `nextStep` names it. */
    next: string;
    nextStep: string; // '{item}'
    /** The same button when the text leads into none: it closes the reader. */
    finish: string;
    /** Parent label of the header: 'Unit {n}'. */
    back: string;
    textSize: string;
    textSizeSmall: string;
    textSizeMedium: string;
    textSizeLarge: string;
    addToMyWords: string;
    inMyWords: string;
    addedNote: string;
    showTranslation: string;
    hideTranslation: string;
    /** The word under a dialogue line that opens its translation. */
    lineTranslation: string;
    showLineTranslation: string;
    hideLineTranslation: string;
    listenToWord: string;
    /** Before the grammar a text is there to show, each name a link to its rule. */
    inThisText: string;
    textExercises: { one: string; few: string; many: string };
  };

  grammarRuleReader: {
    title: string;
    loadError: string;
    noContent: string;
    goToPractice: string;
    goToPracticeN: PluralForms; // 'Go to practice · {count} exercises'
    meta: string; // 'Grammar · mastery {pct}%'
    noPracticeExercises: string;
    practiceLoadError: string;
  };

  vocabulary: {
    title: string;
    loadError: string;
    noItems: string;
    noTranslation: string;
    wordCount: string; // '{count} words'
    meta: PluralForms; // '{count} words · {mine} in My words'
    learnCards: string;
    addAll: string;
    addedAll: string;
    search: string;
    searchPlaceholder: string;
    noMatches: string;
    addToMyWords: string;
    removeFromMyWords: string;
    cardsEmpty: string;
    forms: string;
    examples: string;
    register: string; // 'Register: {register}'
    posNoun: string;
    posVerb: string;
    posAdjective: string;
    posAdverb: string;
    posPronoun: string;
    posPreposition: string;
    posConjunction: string;
    posInterjection: string;
    posNumeral: string;
    posParticle: string;
    posPhrase: string;
    posOther: string;
    saveToDeck: string;
    updateDeck: string;
    updateDeckTitle: string;
    updateDeckMessage: string;
    updateDeckConfirm: string;
    importDone: string; // '{imported} added, {updated} updated'
    importRemoved: string; // '{removed} removed'
    importSkipped: string; // '{skipped} without translation'
    importError: string;
    coursesGroup: string;
  };

  exerciseRunner: {
    /**
     * Offline, the exercise cannot be checked on the phone: its key was never downloaded (it lies
     * outside the units kept ahead). Shown instead of the network error's own words.
     */
    notOnPhone: string;
    /** Leaving a set mid-way, by the arrow or the phone's Back. */
    /**
     * Offline, the rest of the set is nothing the phone can work and nothing was answered
     * (platform plan 91, 1.8-170): the runner closes on this instead of its results.
     */
    offlineRest: {
      title: string;
      desc: string;
      toUnit: string;
    };
    leave: {
      title: string;
      message: string;
      messageDraft: string;
      confirm: string;
      stay: string;
    };
    /**
     * The listening layer — plan 56 phase 7. One player, one gate and one transcript,
     * shared by every template that carries a clip, so the strings live here rather
     * than under any one type.
     */
    audio: {
      play: string;
      pause: string;
      back10: string;
      speed: string; // '{rate}×'
      speedLabel: string;
      position: string;
      playsLeft: string; // '{left} of {limit} left'
      playsNone: string;
      transcript: string;
      fragment: string; // 'Play {from}–{to}'
      lockNote: string;
      lockNoteNamed: string; // '{items}'
      lockNoteOwn: string; // '{item}'
      status: {
        idle: string;
        playing: string;
        paused: string;
        spent: string;
        failed: string;
        /** The clip is not saved on the phone and the server is out of reach. */
        offline: string;
      };
      gate: {
        title: string;
        ledeLocked: string;
        ledeOpen: string;
        listenFirst: string;
        toItems: string;
      };
      itemNoun: {
        questions: string;
        gaps: string;
        statements: string;
        sentence: string;
        sentences: string;
        pairs: string;
        pieces: string;
        lines: string;
        items: string;
        cells: string;
      };
    };
    loadError: string;
    progress: string; // '{current} / {total}'
    check: string;
    /** Footer label for work handed in rather than checked — `writing_task` (Courses §8.5). */
    send: string;
    /** Footer label of the hand-in when a check with a model is offered beside it. */
    sendToTeacher: string;
    /** «Check» before hand-in — a rehearsal with a model (platform plan 84). */
    precheck: {
      button: string;
      /** Under «Check» while the model reads (plan 91, 1.8-15 / 1.8-67). */
      busy: string;
      offline: string;
      failed: string;
      title: string;
      subtitle: string;
      noScores: string;
      noRemarks: string;
      /** A sound remark's way to the sound's card (platform plan 91, 1.8-104). */
      soundHowTo: string;
      /** Rules the remarks point at (platform plan 85, step 7). */
      revisit: {
        title: string;
        marked: string;
        add: string;
        added: string;
        failed: string;
      };
      left: string; // '{count}'
      line: {
        keySettles: string;
        exerciseLimit: string;
        learnerLimit: string;
        poolEmpty: string;
        planEmpty: string;
        emptyAnswer: string;
        aiOff: string;
        notReady: string;
        sentenceLimit: string;
        inaudible: string;
        failed: string;
      };
      kind: {
        grammar: string;
        lexis: string;
        spelling: string;
        pronunciation: string;
        fluency: string;
        content: string;
      };
    };
    /** Accessibility label of the header's X. */
    close: string;
    continue: string;
    finish: string;
    /** The author's answer and the learner's own rating under closed free-form work (platform plan 91, 1a.5). */
    selfReview: {
      done: string;
      keyTitle: string;
      points: string;
      required: string;
      alsoRight: string;
      rubric: string;
      askWithKey: string;
      askWithoutKey: string;
      askWhy: string;
      ratingGood: string;
      ratingHard: string;
      ratingAgain: string;
      ratedAs: string; // '{rating}'
      ratedWhy: string;
      rateFailed: string;
      rateClosed: string;
      plusHint: string;
      plusHintClose: string;
      /** A live answer's review, prompt by prompt, and the disputes (platform plan 104). */
      speech: {
        task: string;
        taskYes: string;
        taskPartly: string;
        taskNo: string;
        disagree: string;
        agreeAgain: string;
        noted: string;
        saidOther: string;
        notMistake: string;
        restore: string;
        withdrawn: string;
        disputeRated: string;
        disputeFailed: string;
        points: PluralForms;
        reviewedCount: PluralForms;
        promptPoints: string;
        caveatStart: string;
        caveatDotted: string;
        caveatEnd: string;
        partner: string;
        heard: string;
        noRemarks: string;
        criterion: string;
        criterionTwice: string;
        example: string;
        collapse: string;
        expand: string;
        noScore: string;
        notMadeOutTitle: string;
        notMadeOutBody: string;
        unclearBody: string;
        recordAgain: string;
        listening: string;
        spentTitle: string;
        spentBody: string;
        notByEar: string;
        trainPronunciation: string;
        rulesSooner: string;
      };
      /** A model's advisory review of work the learner rates (platform plan 91, 1.8-91). */
      advisory: {
        label: string;
        caveat: string;
        reading: string;
        unavailable: string;
        ask: string;
        askWhy: string;
        suggested: string;
        ratedOther: string;
      };
    };
    handedIn: {
      title: string;
      again: string;
      /** A writing_task nobody reads, written anew (plan 91, 1.8-67). */
      rewriteUnread: string;
    };
    tryAgain: string;
    correct: string;
    incorrect: string;
    /** Over the pass mark with some items wrong: it counted (plan 90, OQ-S3 s11). */
    passedWithMistakes: string;
    submittedForReview: string;
    /** Feedback title once work goes to a teacher (Courses §8.5). */
    sentForReview: string;
    /** An answer for review graded on the phone: kept, handed in once online (no review promised yet). */
    keptForReview: string;
    /** A reopened hand-in sent from the phone since, read offline (1.4.8). */
    sentFromPhone: string;
    sentFromPhoneNote: string;
    expectedAnswer: string; // '{answer}'
    reviewNote: string;
    /** Free-form work a model reads — `reviewer: ai` (plan 79, step 2.3d). */
    aiHandedIn: string;
    aiHandedInNote: string;
    /** A model's review of the work of a learner nobody reviews (plan 79, step 2.3d). */
    aiReview: {
      reading: string;
      slow: string;
      /** A school's model reads first, before the teacher (plan 80; OQ-110). */
      readingFirst: string;
      slowFirst: string;
      provisionalApproved: string;
      provisionalReturned: string;
      /** The teacher answered before the model's provisional word reached the runner. */
      teacherAnswered: string;
      askAgain: string;
      dropped: string;
      approved: string;
      returned: string;
      label: string;
      caveat: string;
      failed: string;
      retry: string;
      noRemarks: string;
      sentence: string; // '{n}'
      question: string; // '{n}'
      wholeText: string;
      wholeAnswer: string;
      marksTitle: string;
      mark: string; // '{mark}'
      unnamed: string;
      dispute: string;
      reasonLabel: string;
      reasonPlaceholder: string;
      disputeNote: string;
      send: string;
      sending: string;
      sendFailed: string;
      disputed: string;
      /** A school's work under a model-first policy (plan 80). */
      provisionalTitle: string;
      provisionalNote: string; // '{date}'
      provisionalNoteNoTerm: string;
      acceptedAtTermTitle: string;
      acceptedAtTermNote: string;
      /** A reading aloud checked by the machine (plan 82). */
      caveatReading: string;
      caveatProvisional: string;
      caveatReadingProvisional: string;
      reasonPlaceholderReading: string;
      readingCheck: {
        prompt: string; // '{n}'
        passed: string;
        notPassed: string;
        count: string; // '{read}', '{total}', '{percent}'
        mark: string; // '{percent}'
        heard: string;
        nothingHeard: string;
        legend: {
          word: string;
          heard: string;
          missed: string;
          misread: string;
          extra: string;
        };
        carried: string; // '{label}'
        carriedCount: PluralForms; // '{count}'
        pace: string; // '{wpm}'
        pronunciation: {
          title: string;
          scores: string; // '{accuracy}', '{fluency}', '{completeness}'
          prosody: string; // '{prosody}'
          unclear: string;
          note: string;
          sounds: string;
          howTo: string;
        };
      };
      aspect: {
        grammar: string;
        order: string;
        lexis: string;
        register: string;
        meaning: string;
        alternative: string;
        task: string;
        structure: string;
        content: string;
      };
    };
    setComplete: string;
    setCompleteDesc: string;
    done: string;
    unsupportedTemplate: string;
    unsupportedTemplateDesc: string; // '{template}'
    translate: {
      selfCheck: {
        button: string;
        spent: string;
        failed: string;
        summary: string;
        exact: string;
        typo: string;
        near: string;
        off: string;
        noKey: string;
        empty: string;
        diverging: PluralForms;
        requires: string;
        avoid: string;
      };
      bothWays: string;
      direction: string; // '{from}', '{to}'
      numberedLang: string; // '{n}', '{lang}'
      numberedDirection: string; // '{n}', '{from}', '{to}'
      progress: string; // '{written}', '{total}'
      placeholder: string; // '{lang}'
      showHint: string;
      hideHint: string;
      itemApproved: string;
      itemWithTeacher: string;
    };
    gapFill: {
      hint: string;
      restored: string; // '{correct}', '{total}'
      startOver: string;
      remaining: string; // '{count}'
      check: string;
      checkFailed: string;
      revealFailed: string;
      showAnswers: string;
      wrong: string;
      emptyGap: string; // '{label}'
      showHint: string;
      hideHint: string;
      showWhy: string;
      summary: string; // '{correct}', '{total}'
    };
    errorCorrection: {
      yours: string; // '{text}'
      askAi: string;
      selfCheck: {
        button: string;
        spent: string;
        failed: string;
        summary: string;
        itemClean: string;
        itemAll: string;
        itemNone: string;
        itemSome: string;
        remaining: PluralForms;
        stray: PluralForms;
      };
      toFind: PluralForms;
      inThis: PluralForms;
      changes: PluralForms;
      progress: string;
      howTo: string;
      wordLabel: string;
      insertBeforeLabel: string;
      insertEnd: string;
      insertedLabel: string;
      strikePlaceholder: string;
      done: string;
      strike: string;
      restore: string;
      insertBefore: string;
      removeInsert: string;
      cancel: string;
      addAtEnd: string;
      noChanges: string;
      reset: string;
      types: string;
      showHint: string;
      hideHint: string;
      type: Record<'form' | 'order' | 'extra' | 'missing' | 'spelling' | 'function', string>;
    };
    textOrder: {
      howTo: string;
      pickPlace: string;
      lineLabel: string; // '{n}', '{text}'
      up: string;
      down: string;
      placed: string; // '{placed}', '{total}'
    };
    matchPairsHint: string;
    matchPairsRemaining: string; // '{count}'
    matchPairsEmptySlot: string;
    matchPairsCorrect: string;
    matchPairsWrong: string;
    shortAnswerPlaceholder: string;
    modelAnswer: string;
    writingTaskPlaceholder: string;
    /** Which kind of text this is — the badge above the task. */
    writingTaskMode: {
      letter: string;
      essay: string;
      picture: string;
      retell: string;
      free: string;
    };
    writingTaskRegister: {
      formal: string;
      informal: string;
    };
    writingTaskLetterLine: string; // '{recipient}', '{register}'
    writingTaskImageMissing: string;
    writingTaskChecklist: string;
    writingTaskRubric: string;
    writingTaskPassLine: string; // '{pass}', '{max}'
    writingTaskTopLevel: string; // '{descriptor}'
    writingTaskPhrases: string;
    writingTaskWordRange: string; // '{count}', '{min}', '{max}'
    writingTaskWordRangeOpen: string; // '{count}', '{min}'
    writingTaskPasteOff: string;
    /** Why Check is still greyed out. */
    writingTaskNeedMore: PluralForms; // '{count}'
    writingTaskTooLong: string; // '{max}'
    writingTaskUnavailable: string;
    writingTaskUnavailableDesc: string;
    /**
     * The new plan-51 form: a set of open questions, handed in one at a time and
     * graded on the server (the anchors it is matched against are the answer).
     */
    shortAnswer: {
      position: string; // '{n}', '{total}'
      placeholder: string;
      handIn: string;
      sending: string;
      irreversible: string;
      next: string;
      last: string;
      /** The last button of one's own set: nobody reviews it (plan 91, 1.8-67). */
      finishOwn: string;
      /** Pass over a question and come back to it — nothing is sent. */
      skip: string;
      backToSkipped: string; // '{count}'
      /** Every question answered or skipped, some skipped: the screen before sending. */
      reviewTitle: string;
      reviewDesc: string; // '{answered}', '{total}'
      /** Sending a set with questions left unanswered. */
      confirmTitle: string;
      confirmMessage: PluralForms; // '{count}'
      confirmSend: string;
      doneSkipped: string; // '{count}'
      covered: string; // '{covered}', '{total}'
      tooShort: string;
      modelLabel: string;
      /** `wait` is a handed-in answer with no readable verdict — never a fourth outcome. */
      verdict: {
        pass: string;
        partial: string;
        fail: string;
        wait: string;
      };
      routing: string;
      routingIfUnclear: string;
      doneTitle: string;
      doneTally: string; // '{pass}', '{partial}', '{fail}'
      doneTeacher: string;
      doneAi: string;
      /** Nobody reviews the set: compare with the model answers below and rate it (platform plan 91, 1a.5). */
      doneSelf: string;
      doneAdvised: string;
      sendFailed: string;
      handedInAlready: string;
      empty: string;
      unavailable: string;
      unavailableDesc: string;
    };
    /**
     * The plan-52 form: a set of sentences over one field schema, checked a sentence at a
     * time on the server — which field a piece belongs in is the answer key.
     */
    sentenceSchema: {
      defaultInstruction: string;
      bankLabel: string;
      /** What the one nameless slot of a sequence-only set is called out loud. */
      slot: string;
      fieldDropLabel: string; // '{field}'
      takeBack: string; // '{word}'
      sourceLabel: string;
      remaining: string; // '{count}'
      position: string; // '{index}', '{total}'
      attemptNo: string; // '{count}'
      check: string; // '{placed}', '{total}'
      fix: string; // '{count}'
      reveal: string;
      skip: string;
      skippedEarlier: string;
      nextSentence: string;
      finishSet: string;
      /** The defaults the kernel sends as a code rather than as prose (plan 52 §5). */
      wrongOrder: string;
      notInSentence: string;
      setDone: string; // '{count}'
      setTally: string; // '{solved}', '{revealed}'
      setTallySkipped: string; // '{solved}', '{revealed}', '{skipped}'
      handIn: string;
      sendFailed: string;
      nothingToSolve: string;
      checkFailed: string;
      closedAlready: string;
      unavailable: string;
      unavailableDesc: string;
      clause: {
        main: string;
        sub: string;
        yesno: string;
        hv: string;
        imp: string;
      };
    };
    /**
     * The plan-53 form: a set of questions answered one at a time, each with its own
     * budget of tries, judged on the server so the key can be dosed — `keyOptionId` and
     * the rule behind it arrive only once a question is closed.
     */
    multipleChoice: {
      position: string; // '{n}', '{total}'
      check: string;
      /** Shown instead of a Check button when the author made the tap the hand-in. */
      tapAnswer: string;
      tryAgain: string;
      showAnswer: string;
      next: string;
      finish: string;
      attempt: string; // '{n}'
      right: string;
      /** Stands in when a wrong pick has no rebuttal written against it. */
      generic: string;
      sendFailed: string;
      closedAlready: string;
      doneTitle: string;
      doneScore: string; // '{score}', '{total}'
      handIn: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
    };
    /** The plan-54 form: a table of statements sharing one set of answer columns. */
    multipleChoiceGroup: {
      answered: string; // '{n}', '{total}'
      /** The way back to the lesson the statements are about, in `link` mode. */
      toText: string;
      check: string;
      remaining: string; // '{n}'
      retryWrong: string;
      showKey: string;
      attempt: string; // '{n}'
      /** The heading of the score card while checks are left. */
      wrongCount: string; // '{n}'
      allRight: string;
      lookAgain: string;
      passed: string;
      notPassed: string;
      scoreLine: string; // '{pct}', '{threshold}'
      doneHint: string;
      sendFailed: string;
      closedAlready: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
      /** The old `items[]` form, which this app has never been able to play. */
      unavailableLegacyDesc: string;
    };
    /** Plan 66: tiles put into zones, the whole board checked as one block. */
    sortIntoBuckets: {
      check: string;
      checkCount: string; // '{n}'
      checking: string;
      retryWrong: string; // '{n}'
      showKey: string;
      attempt: string; // '{n}'
      attemptOf: string; // '{n}', '{max}'
      score: string; // '{correct}', '{total}'
      remaining: string; // '{n}'
      poolTitle: string;
      zoneLabel: string; // '{label}', '{n}'
      zoneIdle: string;
      zoneTap: string;
      /** Shown, and announced, while a tile is in hand. */
      selected: string; // '{text}'
      putBack: string;
      tilePlaced: string; // '{text}', '{bucket}'
      tileLocked: string; // '{text}', '{bucket}'
      tileWrong: string; // '{text}', '{bucket}'
      tileKey: string; // '{text}', '{bucket}'
      rule: string;
      /** The tile's own recording, under the per-item audio source. */
      listen: string; // '{text}'
      passed: string;
      notPassed: string;
      firstScore: string; // '{score}', '{total}', '{threshold}'
      doneHint: string;
      sendFailed: string;
      closedAlready: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
    };
    /** Plan 67: words marked in a passage, a question at a time on one attempt. */
    highlightInText: {
      check: string;
      checkCount: string; // '{n}'
      retry: string;
      showKey: string;
      next: string;
      clear: string;
      attempt: string; // '{n}'
      attemptOf: string; // '{n}', '{max}'
      tapWords: string;
      tapOrDrag: string;
      count: string; // '{n}'
      marked: string; // '{n}'
      markedOf: string; // '{n}', '{total}'
      verdict: string; // '{correct}', '{total}'
      verdictExtra: string; // '{correct}', '{total}', '{fp}'
      score: string; // '{pct}'
      /** When extra marks cost something and the percentage is after the deduction. */
      scoreAfter: string; // '{pct}'
      near: PluralForms; // '{count}'
      /** The live region: counts first and alone (AC-X8). */
      announce: string; // '{correct}', '{total}'
      announceExtra: string; // '{correct}', '{total}', '{fp}'
      rail: string; // '{n}', '{total}', '{done}'
      legendRight: string;
      legendExtra: string;
      legendMissed: string;
      legendKey: string;
      /** Read out on a word the student has marked. */
      stateMarked: string;
      /** Read out on a word of a partial hit. */
      stateNear: string;
      sendFailed: string;
      closedAlready: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
    };
    /** Plan 69: a paradigm table of lemmas × forms, checked as one block. */
    inflectionTable: {
      defaultInstruction: string;
      check: string;
      retryWrong: string; // '{n}', '{max}'
      progress: string;
      bankLabel: string;
      bankHint: string;
      bankSelected: string; // '{form}'
      cellFor: string; // '{lemma}', '{slot}'
      cellRight: string;
      cellWrong: string;
      /** Bank mode: a filled cell with nothing in hand. */
      cellClear: string;
      rowAll: string;
      rowPart: string; // '{ok}', '{n}'
      score: PluralForms; // '{k}', '{count}'
      passed: string;
      below: string; // '{pct}'
      wrote: string;
      blank: string;
      allRight: PluralForms; // '{count}'
      nearDiacritic: string;
      nearEnding: string;
      doneHint: string;
      sendFailed: string;
      closedAlready: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
    };
    /** `read_aloud` — speech, recorded on the phone and graded by a teacher (plan 70). */
    readAloud: {
      defaultTitle: string;
      unavailable: string;
      unavailableDesc: string;
      loadFailed: string;
      noPrompts: string;
      promptN: string; // '{n}'
      imagePlaceholder: string;
      rubricGuide: string;
      progress: string; // '{n}', '{total}'
      mic: {
        head: string;
        hint: string;
        ok: string;
        silent: string;
        ready: string;
        denied: string;
        noDevice: string;
      };
      retry: string;
      prep: {
        head: string;
        subRead: string;
        subMonologue: string;
        subDialogue: string;
        startNow: string;
      };
      countSub: string;
      rec: {
        head: string;
        max: string; // '{time}'
        stop: string;
      };
      idle: {
        head: string; // '{n}', '{total}'
        range: string; // '{min}', '{max}'
      };
      interrupted: string;
      takeLabel: string; // '{n}'
      play: string; // '{label}'
      pause: string;
      uploadingTake: string;
      uploadFailed: string;
      noListenBack: string;
      short: string; // '{min}'
      start: string;
      again: string; // '{left}'
      spent: PluralForms; // '{count}'
      chosenNote: string;
      chosenNoteOwn: string;
      prev: string;
      next: string;
      submit: string;
      /** The hand-in of a learner on their own: no teacher reads it, it is only finished. */
      done: string;
      sending: string;
      left: PluralForms; // '{count}'
      missing: string; // '{labels}'
      gotoMissing: string; // '{label}'
      tooShort: string; // '{labels}'
      uploading: string;
      readByTeacher: string;
      steps: {
        atTeacher: string;
        /** The machine checks the reading by itself (plan 82). */
        atAi: string;
        graded: string;
      };
      sentTitle: string;
      sentBody: string;
      /** Handed in with nobody to listen (plan 79, 2.1c). */
      unreadTitle: string;
      /** Handed in to the machine (plan 82). */
      aiTitle: string;
      aiBody: string;
      aiSlow: string;
      /** The machine was asked and could not check it. */
      droppedBody: string;
      carried: { title: string; inAttempt: string }; // '{count}' / '{attempt}'
      submittedTake: string; // '{label}'
      refused: {
        retake: string; // '{labels}'
        notReady: string; // '{labels}'
        length: string; // '{labels}'
      };
      mediaUnavailable: string;
      sendFailed: string;
      graded: {
        outcome: {
          passed: string;
          rewrite: string;
          failed: string;
        };
        points: string; // '{score}', '{max}'
        passedCount: string; // '{k}', '{n}'
        promptPassed: string;
        promptAgain: string;
        hidden: string;
        mark: string; // '{mark}'
        model: string;
        redo: string;
        skip: string;
      };
      card: {
        facts: PluralForms; // '{mode}', '{count}'
        modeRead: string;
        modeMonologue: string;
        modeDialogue: string;
        rules: PluralForms; // '{count}'
        rulesListen: PluralForms; // '{count}'
        /** The learner's own work: nobody grades it, nobody answers in 48 hours (plan 91, 1.8-67). */
        factsOwn: PluralForms; // '{mode}', '{count}'
        rulesOwn: PluralForms; // '{count}'
        rulesListenOwn: PluralForms; // '{count}'
        start: string;
      };
      /** Plan 95, phase 2: the pronunciation trainer, word by word. */
      trainer: {
        open: string;
        title: string;
        close: string;
        position: string;
        weak: string;
        previous: string;
        next: string;
        listen: string;
        slower: string;
        say: string;
        stop: string;
        sending: string;
        checking: string;
        reference: string;
        yours: string;
        tapHint: string;
        refLoading: string;
        refFailed: string;
        retry: string;
        noRefTone: string;
        noRefLexicon: string;
        noRefAmbiguous: string;
        noRef: string;
        noRefHint: string;
        score: string;
        notTimed: string;
        nothingHeard: string;
        offline: string;
        offlineNoRef: string;
        offlineNoWords: string;
        loadFailed: string;
        empty: string;
        closed: string;
        micDenied: string;
        micMissing: string;
        failed: string;
      };
    };
    /** Plan 73: a blank filled in from a text or a recording, checked as one block. */
    informationTransfer: {
      defaultTitle: string;
      defaultInstruction: string;
      form: string;
      fieldN: string; // '{n}'
      stepOf: string; // '{k}', '{n}'
      next: string;
      check: string;
      checking: string;
      retry: PluralForms; // '{count}', '{k}', '{max}'
      retryUnlimited: PluralForms; // '{count}'
      noKey: string;
      progress: string;
      passed: string;
      tryAgain: string;
      scoreLine: string; // '{pct}', '{need}'
      requiredMissed: string;
      doneHint: string;
      sendFailed: string;
      closedAlready: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
      mark: {
        ok: string;
        typo: string;
        unread: string;
        empty: string;
        wrong: string;
      };
      hint: {
        format: string; // '{form}'
        answer: string;
        unreadTime: string;
        unreadDate: string;
        unreadNumber: string;
        unreadMoney: string;
        unreadPhone: string;
      };
    };
    /** `minimal_pairs` — one word heard, the two or three it could have been (plan 72). */
    minimalPairs: {
      defaultTitle: string;
      defaultInstruction: string;
      progress: string;
      play: string;
      pause: string;
      playWord: string;
      playsLeft: string;
      noPlaysLeft: string;
      freePlay: string;
      synthetic: string;
      retry: string;
      right: string;
      wrong: string;
      compare: string;
      chosen: string;
      heard: string;
      next: string;
      seeResult: string;
      empty: {
        title: string;
        body: string;
      };
      failure: {
        media: string;
        probe: string;
        answer: string;
        finish: string;
        start: string;
        emptySet: string;
        tryAgain: string;
      };
      summary: {
        passed: string;
        again: string;
        score: string;
        hearPair: string;
        wordsReturn: string;
        contrastScheduled: string;
        contrastNotHere: string;
        allRight: string;
        newRound: string;
        sittingsSpent: PluralForms;
      };
      card: {
        probes: PluralForms;
        minutes: string;
        defaultInstruction: string;
        plays: string;
        freePlay: string;
        answerAtOnce: string;
        hearDifference: string;
        start: string;
      };
      unavailable: string;
      unavailableDesc: string;
    };
    /** `dictation` — a recording written down a sentence at a time (plan 68). */
    dictation: {
      check: string;
      retry: string;
      showKey: string;
      next: string;
      finish: string;
      attempt: string; // '{n}'
      attemptOf: string; // '{n}', '{max}'
      fieldSentence: string; // '{n}'
      fieldWhole: string;
      words: PluralForms; // '{count}'
      /** Typed of expected, under `showWordCount`. */
      wordsOf: PluralForms; // '{n}', '{count}'
      placeholder: string;
      placeholderGated: string;
      corrected: string;
      key: string;
      passed: string;
      /** The verdict's head; the typo count and the half-credit note follow it. */
      verdictHead: PluralForms; // '{correct}', '{count}'
      typos: PluralForms; // '{count}'
      halfCredit: string;
      focusDefault: string;
      lockNote: string;
      rail: string; // '{n}', '{total}'
      summaryCount: PluralForms; // '{n}', '{count}'
      summarySub: string;
      tally: {
        eq: string; // '{n}'
        near: string; // '{n}'
        wrong: string; // '{n}'
        missing: string; // '{n}'
        extra: string; // '{n}'
      };
      legend: {
        eq: string;
        near: string;
        wrong: string;
        missing: string;
        extra: string;
      };
      /** Read out for one deviation in the corrected line (AC-X11). */
      sr: {
        sub: string; // '{wrote}', '{expected}'
        missing: string; // '{expected}'
        extra: string; // '{wrote}'
      };
      sendFailed: string;
      closedAlready: string;
      tooFast: string;
      empty: string;
      emptyDesc: string;
      unavailable: string;
      unavailableDesc: string;
    };
    resultsExcellentTitle: string;
    resultsExcellentMessage: string;
    resultsGoodTitle: string;
    resultsGoodMessage: string;
    resultsOkayTitle: string;
    resultsOkayMessage: string;
    resultsKeepGoingTitle: string;
    resultsKeepGoingMessage: string;
    resultsHandedInTitle: string;
    resultsHandedInMessage: string;
    resultsNeedsReview: string;
    /** Work nobody reads, compared with the author's answer (plan 91, 1.8-69). */
    resultsSelfChecked: string;
    resultsSelfCheckedMessage: string;
    resultsKicker: string; // '{n}'
    resultsKickerNoUnit: string;
    resultsWaiting: PluralForms; // '{count}'
    resultsWaitingAi: PluralForms; // '{count}'
    resultsOnPhone: PluralForms; // '{count}'
    resultsOnPhoneRow: string;
    /** Work sent from the phone since, reopened offline (platform plan 91, 1.4.8). */
    resultsSent: PluralForms; // '{count}'
    resultsSentRow: string;
    statAccuracy: string;
    statCounted: string;
    statCountedValue: string; // '{counted}', '{total}'
    statTime: string;
    outCorrect: string;
    outCorrectSub: string;
    outWrong: string;
    outRetry: string; // '{title}'
    outRetryUntitled: string;
    nextItem: string; // '{item}'
    toUnit: string;
  };

  review: {
    title: string;
    showAnswer: string;
    again: string;
    hard: string;
    good: string;
    easy: string;
    noTranslation: string;
    sessionDone: string;
    nothingDue: string;
    reviewedCount: string; // '{count} words reviewed'
    pendingSync: string; // '{count} answers waiting to sync'
    loadError: string;
    offlineLoad: string;
    submitting: string;
    stillDue: string; // '{count} words left for next time'
    notImported: string; // '{count} due words are not in a saved list'
    quotaMetTitle: string;
    quotaMetBody: string;
    quotaMetFinish: string;
    quotaMetCarryOn: string;
    phasePreview: string;
    phaseListening: string;
    phaseQuiz: string;
    phaseSpelling: string;
  };

  // Practice tab (mobile redesign 05, Practice §11).
  practice: {
    title: string;
    reviewKicker: string;
    todayOf: string; // 'Today {done} of {limit}'
    dueNow: string;
    srcCourseWords: PluralForms; // '{count} words from courses'
    srcMyWords: PluralForms; // '{count} from My words'
    srcRules: PluralForms;
    srcExercises: PluralForms;
    reviewCta: string; // 'Review · ~{min} min'
    forecast: string; // 'Next: {first} · {second}'
    forecastOne: string; // 'Next: {first}'
    forecastTomorrow: string; // 'tomorrow {count}'
    forecastWeekday: string; // '{weekday} {count}'
    weekdayIn: {
      sun: string;
      mon: string;
      tue: string;
      wed: string;
      thu: string;
      fri: string;
      sat: string;
    };
    queueEmpty: string;
    loadError: string;
    grammarSection: string;
    grammarRowSub: PluralForms; // 'Unit {unit} · {count} days without practice'
    grammarRowNever: string; // 'Unit {unit} · not practised yet'
    dueExercisesSection: string;
    dueExerciseSub: string;
    dueExercisesWaiting: string;
    mistakesSection: string;
    mistakeRowSub: string; // 'Unit {unit} · mistake {when}'
    mistakeUntitled: string;
    whenToday: string;
    whenYesterday: string;
    decksSection: string;
    decksAll: string; // 'All {count}'
    deckMeta: PluralForms; // '{course} · unit {unit} · {count} words'
    deckMetaPersonal: PluralForms; // '{count} words'
    myWordsTitle: string;
    myWordsRow: PluralForms; // '{count} words'
    myWordsPending: PluralForms; // '{count} waiting for translation'
  };

  reviewSession: {
    newWord: string;
    tapToFlip: string;
    next: string;
    check: string;
    dontKnow: string;
    pickTranslation: string;
    listenPick: string;
    writeIn: string; // 'Write {langIn}'
    langIn: { nb: string; de: string; en: string };
    langInOther: string;
    correct: string;
    almost: string; // 'Almost: {answer}'
    correctIs: string; // 'Correct: {answer}'
    todayOfLeft: string;
    done: string;
    nextSession: PluralForms; // 'Next: {when}, {count} cards'
    statCards: string;
    statTime: string;
    statHard: string;
    byPhase: string;
    hardWords: string;
    hardWordsToday: string;
    hardWordsLater: string;
    queuedOffline: PluralForms;
    unresolvedRowSub: PluralForms; // 'Unit {unit} · {count} words waiting'
    saveList: string;
    exitTitle: string;
    exitBody: string;
    exitConfirm: string;
    phaseOf: string; // 'Phase {i} of {n}'
    phaseCorrect: string; // '{correct} of {total} correct'
    tomorrow: string;
    unresolvedWaiting: PluralForms; // '{count} words waiting'
    unnamedList: string;
    listNoAccess: string;
    retryList: string;
    listen: string;
    tryAgain: string;
    ttsMissing: string;
    ttsMissingBody: string;
    ttsInstall: string;
    ttsError: string;
    /** «Ще N · Продовжити» — the next round of the same review (1.8-162, Б). */
    continueMore: PluralForms; // 'Continue · {count} more words'
    /** Rated words in learning steps, due again within the hour. */
    returningSoon: PluralForms; // '{count} words come back in a few minutes'
    /** Due words whose list is not on the phone, offline (1.8-162, В). */
    missingListsOffline: PluralForms;
  };

  modes: {
    deep: string;
    deepSub: string; // '… · ~{min} min'
    deepCooldown: string; // 'Available in {time}'
    assessment: string;
    assessmentSub: string;
    section: string;
    soon: string;
    /** A platform set's own review by the server's schedule (1.8-162, Г). */
    reviewDue: PluralForms; // 'Review · {count} words'
    reviewNone: string;
    reviewNext: string; // 'Next — {when}'
    reviewNextToday: string; // 'today at {time}'
    reviewNextTomorrow: string; // 'tomorrow at {time}'
    /** Under the deep session and the modes of a platform set. */
    freePractice: string;
    learned: string;
    new: string;
    repeat: string;
    wordList: string;
    deckMeta: PluralForms; // '{course} · unit {unit} · {count} words'
    flashcard: string;
    flashcardDesc: string;
    matching: string;
    matchingDesc: string;
    quiz: string;
    quizDesc: string;
    spelling: string;
    spellingDesc: string;
    listening: string;
    listeningDesc: string;
    pronunciation: string;
    pronunciationDesc: string;
    context: string;
    contextDesc: string;
    notEnoughWords: string;
    recordYourself: string;
    hearYourself: string;
    byEar: string;
    byEarOffline: string;
    nextWord: string;
    saidClearly: string;
  };

  grammarReview: {
    kicker: string; // 'Rule · unit {unit}'
    lastPractice: string; // 'Last practice {when}'
    neverPracticed: string;
    daysAgo: PluralForms; // '{count} days ago'
    loadError: string;
    needsNetwork: string;
    needsNetworkButton: string;
    someNeedNetwork: string;
    emptyPool: string;
    mastery: string;
    masteryWas: string; // '{now}% · was {peak}%'
    openRule: string;
    weakSection: string;
    weakRow: string; // '{wrong} of {total} wrong'
    poolNote: PluralForms; // '{count} tasks in the review. Tasks with mistakes come first.'
    cta: PluralForms; // 'Review · {count} tasks · ~{min} min'
  };

  results: {
    excellent: string;
    good: string;
    okay: string;
    keepGoing: string;
    accuracy: string;
    correct: string;
    byMode: string;
    again: string;
    done: string;
  };

  audioLesson: {
    stageListen: string;
    stageGapFill: string;
    stageComprehension: string;
    listenHeading: string;
    listenBody: string;
    listenCta: string;
    playError: string;
    gapFillHeading: string;
    gapFillBody: string;
    comprehensionHeading: string;
    comprehensionBody: string;
    doneTitle: string;
    doneBody: string;
    doneCta: string;
  };

  stats: {
    decks: string;
    words: string;
    learned: string;
    progress: string;
  };

  common: {
    back: string;
    cancel: string;
    save: string;
    close: string;
    offline: string;
  };
}
