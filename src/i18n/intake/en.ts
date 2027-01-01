/*
 * The questionnaire's words (plan 97, §4). Taken from ssz-platform-web
 * `messages/en/Onboarding.json` (`intake`), so the web and the phone ask alike, plus the
 * phone's own (the reminder, the questionnaire row).
 */
export const intakeEn = {
  "progress": "Question {current} of {total}",
  "back": "Back",
  "next": "Next",
  "later": "Later",
  "finish": "Finish",
  "save": "Save",
  "saved": "Saved",
  "saveFailed": "Could not save — please try again",
  "about": {
    "title": "About you",
    "subtitle": "So we know how to address you and which language to explain in.",
    "displayName": "What should we call you?",
    "displayNamePlaceholder": "Your name",
    "uiLocale": "Interface language",
    "explanationLanguage": "Explain rules and mistakes in",
    "explanationHint": "The AI tutor and the hints use this language. A school may set its own.",
    "nativeLanguage": "Native language",
    "nativeHint": "Helps explain what is hard for speakers of your language.",
    "languagePlaceholder": "Choose a language",
    "uiLocaleHint": "The app switches to it at once."
  },
  "languages": {
    "title": "What do you want to learn?",
    "subtitle": "Choose one or more — these languages have courses already.",
    "studyLabel": "Languages to learn",
    "catalogUnavailable": "We couldn't load the course list. Pick your language:",
    "pickLanguage": "Choose a language",
    "otherTitle": "Another language?",
    "otherHint": "There is no course for it yet. Tell us — we'll let you know when one appears.",
    "addOther": "Add a language",
    "removeOther": "Remove {language}",
    "pickTitle": "Choose a language"
  },
  "level": {
    "title": "How well do you know {language}?",
    "subtitle": "Your own estimate is enough — a placement test can refine it later.",
    "label": "Level",
    "options": {
      "A0": {
        "title": "Starting from zero",
        "description": "I don't know the language yet."
      },
      "A1": {
        "title": "A few words",
        "description": "I can greet, introduce myself and understand simple phrases."
      },
      "A2": {
        "title": "Everyday basics",
        "description": "I manage in a shop or at the doctor's with short sentences."
      },
      "B1": {
        "title": "I get by",
        "description": "I can talk about familiar things and follow slow speech."
      },
      "B2": {
        "title": "Confident",
        "description": "I follow the news and discuss work topics without much effort."
      },
      "C1": {
        "title": "Fluent",
        "description": "I read and speak freely, polishing nuances and style."
      }
    },
    "unknown": {
      "title": "I don't know",
      "description": "We'll find out as you study."
    }
  },
  "goal": {
    "title": "Why are you learning {language}?",
    "subtitle": "Pick as many as apply. The first is the main one — we choose your course by it.",
    "label": "Goal",
    "main": "main",
    "options": {
      "exam": "An exam",
      "work": "Work",
      "life": "Living in the country",
      "study": "Studies",
      "personal": "For myself"
    },
    "exams": {
      "label": "Which exam?",
      "otherPlaceholder": "Name of the exam",
      "options": {
        "norskproven_a2_b1": "Norskprøven A2–B1",
        "norskproven_b1_b2": "Norskprøven B1–B2",
        "norskproven_c1": "Norskprøven C1 (høyere akademisk nivå)",
        "bergenstesten": "Bergenstesten",
        "ielts": "IELTS",
        "cambridge_b2_first": "Cambridge B2 First",
        "cambridge_c1_advanced": "Cambridge C1 Advanced",
        "other": "Another exam"
      }
    },
    "fields": {
      "label": "In which field?",
      "otherPlaceholder": "Your field",
      "options": {
        "it": "IT",
        "health": "Healthcare",
        "construction": "Construction",
        "care": "Care work",
        "other": "Something else"
      }
    },
    "deadline": {
      "label": "By when? (optional)",
      "hint": "Leave it empty if there is no deadline.",
      "clear": "No deadline",
      "inMonths": "In {n} months",
      "inYear": "In a year",
      "chosen": "By {date}"
    }
  },
  "interests": {
    "title": "What do you like to talk about?",
    "subtitle": "The first three are your main topics — texts and conversations lean on them. Tick more if they interest you too.",
    "label": "Interests",
    "counter": "Main: {used} of {max}",
    "extraCounter": "extra: {count}",
    "options": {
      "work": "Work",
      "family": "Family and home",
      "travel": "Travel",
      "news": "News",
      "sport": "Sport",
      "technology": "Technology",
      "cooking": "Cooking",
      "culture": "Culture and films",
      "nature": "Nature",
      "books": "Books"
    },
    "own": "Your own topic",
    "ownPlaceholder": "E.g. chess",
    "ownMain": "Among your main topics",
    "ownExtra": "Among your extra topics"
  },
  "rhythm": {
    "title": "How much time a day?",
    "subtitle": "A little every day works better than a lot once a week.",
    "label": "Minutes a day",
    "option": "{minutes} min",
    "optionPlus": "{minutes}+ min",
    "hint": "You can change it any time in the settings.",
    "reminderTitle": "Remind me every day",
    "reminderHint": "At the time you pick. Only on this phone.",
    "reminderAt": "At",
    "permissionDenied": "Notifications are off for Voxamica. Turn them on in the phone settings — the time is kept.",
    "notScheduled": "The time is saved. Reminders start working in an app update.",
    "inexact": "Android may send the reminder up to an hour late.",
    "allowExact": "Turn on exact time",
    "notificationTitle": "Time to practise",
    "notificationBody": "{minutes} minutes today — a little every day works best.",
    "channelName": "Study reminders"
  },
  "done": {
    "title": "All set, {name}!",
    "body": "We've saved your answers. You can change them any time in the settings.",
    "cta": "Start learning"
  },
  "problem": {
    "DISPLAY_NAME_REQUIRED": "Tell us what to call you",
    "DISPLAY_NAME_TOO_LONG": "40 characters at most",
    "EXPLANATION_LANGUAGE_REQUIRED": "Choose a language",
    "NATIVE_LANGUAGE_REQUIRED": "Choose your native language",
    "LANGUAGES_REQUIRED": "Choose at least one language",
    "LANGUAGE_REPEATED": "Each language once",
    "LEVEL_REQUIRED": "Choose a level — or «I don't know»",
    "LEVEL_UNKNOWN": "Choose a level from the list",
    "GOALS_REQUIRED": "Choose at least one goal",
    "GOAL_REPEATED": "Each goal only once",
    "GOAL_UNKNOWN": "Choose a goal from the list",
    "GOAL_DETAIL_REQUIRED": "Choose one of the options",
    "GOAL_DETAIL_NOT_ALLOWED": "This goal needs no details",
    "GOAL_DETAIL_UNKNOWN": "Choose one of the options",
    "GOAL_NOTE_REQUIRED": "Write a few words",
    "GOAL_NOTE_NOT_ALLOWED": "No text is needed here",
    "GOAL_NOTE_TOO_LONG": "60 characters at most",
    "DEADLINE_INVALID": "Pick a date from the calendar",
    "INTERESTS_UNKNOWN": "Choose topics from the list",
    "INTEREST_REPEATED": "Each topic only once",
    "INTERESTS_TOO_MANY": "No more than three main topics",
    "INTEREST_NOTE_TOO_LONG": "40 characters at most",
    "DAILY_GOAL_REQUIRED": "Choose how much time a day"
  },
  "edit": {
    "title": "Questionnaire",
    "row": "Questionnaire",
    "rowHint": "Languages, goals, interests, minutes a day",
    "loadFailed": "Could not load the questionnaire.",
    "retry": "Try again"
  },
  "loading": "Loading…"
};

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Every locale words every key of the English one. */
export type IntakeTranslations = Widen<typeof intakeEn>;
