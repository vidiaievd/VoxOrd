/*
 * The questionnaire's words (plan 97, §4). Taken from ssz-platform-web
 * `messages/ru/Onboarding.json` (`intake`), so the web and the phone ask alike, plus the
 * phone's own (the reminder, the questionnaire row).
 */
import type { IntakeTranslations } from './en';

export const intakeRu: IntakeTranslations = {
  "progress": "Вопрос {current} из {total}",
  "back": "Назад",
  "next": "Далее",
  "later": "Позже",
  "finish": "Готово",
  "save": "Сохранить",
  "saved": "Сохранено",
  "saveFailed": "Не удалось сохранить — попробуйте ещё раз",
  "about": {
    "title": "О вас",
    "subtitle": "Чтобы знать, как к вам обращаться и на каком языке объяснять.",
    "displayName": "Как к вам обращаться?",
    "displayNamePlaceholder": "Ваше имя",
    "uiLocale": "Язык интерфейса",
    "explanationLanguage": "Объяснять правила и ошибки на",
    "explanationHint": "На этом языке говорят ИИ-помощник и подсказки. Школа может задать свой.",
    "nativeLanguage": "Родной язык",
    "nativeHint": "Помогает объяснять то, что трудно именно носителям вашего языка.",
    "languagePlaceholder": "Выберите язык",
    "uiLocaleHint": "Приложение сразу переключится на него."
  },
  "languages": {
    "title": "Что вы хотите учить?",
    "subtitle": "Выберите один или несколько — по этим языкам уже есть курсы.",
    "studyLabel": "Языки для изучения",
    "catalogUnavailable": "Не удалось загрузить список курсов. Выберите язык:",
    "pickLanguage": "Выберите язык",
    "otherTitle": "Другой язык?",
    "otherHint": "Курса по нему пока нет. Скажите нам — сообщим, когда появится.",
    "addOther": "Добавить язык",
    "removeOther": "Убрать {language}",
    "pickTitle": "Выберите язык"
  },
  "level": {
    "title": "Как хорошо вы знаете {language}?",
    "subtitle": "Достаточно вашей оценки — позже её уточнит тест уровня.",
    "label": "Уровень",
    "options": {
      "A0": {
        "title": "С нуля",
        "description": "Пока не знаю язык."
      },
      "A1": {
        "title": "Несколько слов",
        "description": "Могу поздороваться, представиться и понять простые фразы."
      },
      "A2": {
        "title": "Бытовой минимум",
        "description": "Объяснюсь в магазине или у врача короткими фразами."
      },
      "B1": {
        "title": "Объясняюсь",
        "description": "Говорю о знакомом и понимаю неторопливую речь."
      },
      "B2": {
        "title": "Уверенно",
        "description": "Понимаю новости и обсуждаю рабочие темы без большого труда."
      },
      "C1": {
        "title": "Свободно",
        "description": "Свободно читаю и говорю, оттачиваю оттенки и стиль."
      }
    },
    "unknown": {
      "title": "Не знаю",
      "description": "Определим по ходу занятий."
    }
  },
  "goal": {
    "title": "Зачем вы учите {language}?",
    "subtitle": "Можно выбрать несколько. Первая — главная: под неё подберём курс.",
    "label": "Цель",
    "main": "главная",
    "options": {
      "exam": "Экзамен",
      "work": "Работа",
      "life": "Жизнь в стране",
      "study": "Учёба",
      "personal": "Для себя"
    },
    "exams": {
      "label": "Какой экзамен?",
      "otherPlaceholder": "Название экзамена",
      "options": {
        "norskproven_a2_b1": "Norskprøven A2–B1",
        "norskproven_b1_b2": "Norskprøven B1–B2",
        "norskproven_c1": "Norskprøven C1 (høyere akademisk nivå)",
        "bergenstesten": "Bergenstesten",
        "ielts": "IELTS",
        "cambridge_b2_first": "Cambridge B2 First",
        "cambridge_c1_advanced": "Cambridge C1 Advanced",
        "other": "Другой экзамен"
      }
    },
    "fields": {
      "label": "В какой сфере?",
      "otherPlaceholder": "Ваша сфера",
      "options": {
        "it": "IT",
        "health": "Здравоохранение",
        "construction": "Строительство",
        "care": "Уход и забота",
        "other": "Другое"
      }
    },
    "deadline": {
      "label": "К какому сроку? (необязательно)",
      "hint": "Оставьте пустым, если срока нет.",
      "clear": "Без срока",
      "inMonths": "Через {n} мес.",
      "inYear": "Через год",
      "chosen": "До {date}"
    }
  },
  "interests": {
    "title": "О чём вам интересно говорить?",
    "subtitle": "Первые три — главные: на них будут опираться тексты и разговоры. Остальные отметьте, если тоже интересно.",
    "label": "Интересы",
    "counter": "Главных: {used} из {max}",
    "extraCounter": "дополнительно: {count}",
    "options": {
      "work": "Работа",
      "family": "Семья и быт",
      "travel": "Путешествия",
      "news": "Новости",
      "sport": "Спорт",
      "technology": "Технологии",
      "cooking": "Кулинария",
      "culture": "Культура и кино",
      "nature": "Природа",
      "books": "Книги"
    },
    "own": "Своя тема",
    "ownPlaceholder": "Например, шахматы",
    "ownMain": "Среди главных тем",
    "ownExtra": "Среди дополнительных тем"
  },
  "rhythm": {
    "title": "Сколько времени в день?",
    "subtitle": "Понемногу каждый день лучше, чем много раз в неделю.",
    "label": "Минут в день",
    "option": "{minutes} мин",
    "optionPlus": "{minutes}+ мин",
    "hint": "Это можно изменить в настройках в любой момент.",
    "reminderTitle": "Напоминать каждый день",
    "reminderHint": "В выбранное время. Только на этом телефоне.",
    "reminderAt": "В",
    "permissionDenied": "Уведомления Voxamica выключены. Включите их в настройках телефона — время сохранено.",
    "notScheduled": "Время сохранено. Напоминания заработают с обновлением приложения.",
    "inexact": "Android может прислать напоминание с опозданием до часа.",
    "allowExact": "Включить точное время",
    "notificationTitle": "Пора позаниматься",
    "notificationBody": "{minutes} минут сегодня — понемногу каждый день лучше всего.",
    "channelName": "Напоминания о занятиях"
  },
  "done": {
    "title": "Всё готово, {name}!",
    "body": "Мы сохранили ваши ответы. Изменить их можно в настройках в любой момент.",
    "cta": "Начать учиться"
  },
  "problem": {
    "DISPLAY_NAME_REQUIRED": "Скажите, как к вам обращаться",
    "DISPLAY_NAME_TOO_LONG": "Не длиннее 40 символов",
    "EXPLANATION_LANGUAGE_REQUIRED": "Выберите язык",
    "NATIVE_LANGUAGE_REQUIRED": "Выберите родной язык",
    "LANGUAGES_REQUIRED": "Выберите хотя бы один язык",
    "LANGUAGE_REPEATED": "Каждый язык — один раз",
    "LEVEL_REQUIRED": "Выберите уровень — или «Не знаю»",
    "LEVEL_UNKNOWN": "Выберите уровень из списка",
    "GOALS_REQUIRED": "Выберите хотя бы одну цель",
    "GOAL_REPEATED": "Каждая цель — один раз",
    "GOAL_UNKNOWN": "Выберите цель из списка",
    "GOAL_DETAIL_REQUIRED": "Выберите один из вариантов",
    "GOAL_DETAIL_NOT_ALLOWED": "Для этой цели уточнять не нужно",
    "GOAL_DETAIL_UNKNOWN": "Выберите один из вариантов",
    "GOAL_NOTE_REQUIRED": "Напишите пару слов",
    "GOAL_NOTE_NOT_ALLOWED": "Здесь текст не нужен",
    "GOAL_NOTE_TOO_LONG": "Не длиннее 60 символов",
    "DEADLINE_INVALID": "Выберите дату в календаре",
    "INTERESTS_UNKNOWN": "Выберите темы из списка",
    "INTEREST_REPEATED": "Каждая тема — один раз",
    "INTERESTS_TOO_MANY": "Главных тем — не больше трёх",
    "INTEREST_NOTE_TOO_LONG": "Не длиннее 40 символов",
    "DAILY_GOAL_REQUIRED": "Выберите, сколько времени в день"
  },
  "edit": {
    "title": "Анкета",
    "row": "Анкета",
    "rowHint": "Языки, цели, интересы, минуты в день",
    "loadFailed": "Не удалось загрузить анкету.",
    "retry": "Попробовать снова"
  },
  "loading": "Загрузка…"
};
