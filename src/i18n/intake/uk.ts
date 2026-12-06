/*
 * The questionnaire's words (plan 97, §4). Taken from ssz-platform-web
 * `messages/uk/Onboarding.json` (`intake`), so the web and the phone ask alike, plus the
 * phone's own (the reminder, the questionnaire row).
 */
import type { IntakeTranslations } from './en';

export const intakeUk: IntakeTranslations = {
  "progress": "Питання {current} з {total}",
  "back": "Назад",
  "next": "Далі",
  "later": "Пізніше",
  "finish": "Готово",
  "save": "Зберегти",
  "saved": "Збережено",
  "saveFailed": "Не вдалося зберегти — спробуйте ще раз",
  "about": {
    "title": "Про вас",
    "subtitle": "Щоб знати, як до вас звертатися і якою мовою пояснювати.",
    "displayName": "Як до вас звертатися?",
    "displayNamePlaceholder": "Ваше ім’я",
    "uiLocale": "Мова інтерфейсу",
    "explanationLanguage": "Пояснювати правила й помилки",
    "explanationHint": "Цією мовою говорять ШІ-помічник і підказки. Школа може задати свою.",
    "nativeLanguage": "Рідна мова",
    "nativeHint": "Допомагає пояснювати те, що важко саме носіям вашої мови.",
    "languagePlaceholder": "Оберіть мову",
    "uiLocaleHint": "Застосунок одразу перемкнеться на неї."
  },
  "languages": {
    "title": "Що ви хочете вивчати?",
    "subtitle": "Оберіть одну чи кілька — з цих мов уже є курси.",
    "studyLabel": "Мови для вивчення",
    "catalogUnavailable": "Не вдалося завантажити список курсів. Оберіть мову:",
    "pickLanguage": "Оберіть мову",
    "otherTitle": "Інша мова?",
    "otherHint": "Курсу з неї поки немає. Скажіть нам — повідомимо, коли з’явиться.",
    "addOther": "Додати мову",
    "removeOther": "Прибрати {language}",
    "pickTitle": "Оберіть мову"
  },
  "level": {
    "title": "Як добре ви знаєте {language}?",
    "subtitle": "Досить вашої оцінки — пізніше її уточнить тест рівня.",
    "label": "Рівень",
    "options": {
      "A0": {
        "title": "З нуля",
        "description": "Поки не знаю мову."
      },
      "A1": {
        "title": "Кілька слів",
        "description": "Можу привітатися, представитися й зрозуміти прості фрази."
      },
      "A2": {
        "title": "Побутовий мінімум",
        "description": "Порозуміюся в магазині чи в лікаря короткими фразами."
      },
      "B1": {
        "title": "Порозуміваюся",
        "description": "Говорю про знайоме й розумію неквапливе мовлення."
      },
      "B2": {
        "title": "Упевнено",
        "description": "Розумію новини й обговорюю робочі теми без великих зусиль."
      },
      "C1": {
        "title": "Вільно",
        "description": "Вільно читаю й говорю, шліфую відтінки та стиль."
      }
    },
    "unknown": {
      "title": "Не знаю",
      "description": "Визначимо під час навчання."
    }
  },
  "goal": {
    "title": "Навіщо ви вивчаєте {language}?",
    "subtitle": "Можна обрати кілька. Перша — головна: під неї доберемо курс.",
    "label": "Мета",
    "main": "головна",
    "options": {
      "exam": "Іспит",
      "work": "Робота",
      "life": "Життя в країні",
      "study": "Навчання",
      "personal": "Для себе"
    },
    "exams": {
      "label": "Який іспит?",
      "otherPlaceholder": "Назва іспиту",
      "options": {
        "norskproven_a2_b1": "Norskprøven A2–B1",
        "norskproven_b1_b2": "Norskprøven B1–B2",
        "norskproven_c1": "Norskprøven C1 (høyere akademisk nivå)",
        "bergenstesten": "Bergenstesten",
        "ielts": "IELTS",
        "cambridge_b2_first": "Cambridge B2 First",
        "cambridge_c1_advanced": "Cambridge C1 Advanced",
        "other": "Інший іспит"
      }
    },
    "fields": {
      "label": "У якій сфері?",
      "otherPlaceholder": "Ваша сфера",
      "options": {
        "it": "IT",
        "health": "Охорона здоров’я",
        "construction": "Будівництво",
        "care": "Догляд і турбота",
        "other": "Інше"
      }
    },
    "deadline": {
      "label": "До якого терміну? (необов’язково)",
      "hint": "Залиште порожнім, якщо терміну немає.",
      "clear": "Без терміну",
      "inMonths": "Через {n} міс.",
      "inYear": "Через рік",
      "chosen": "До {date}"
    }
  },
  "interests": {
    "title": "Про що вам цікаво говорити?",
    "subtitle": "Перші три — головні: на них спиратимуться тексти й розмови. Решту позначте, якщо теж цікаво.",
    "label": "Інтереси",
    "counter": "Головних: {used} з {max}",
    "extraCounter": "додатково: {count}",
    "options": {
      "work": "Робота",
      "family": "Родина й побут",
      "travel": "Подорожі",
      "news": "Новини",
      "sport": "Спорт",
      "technology": "Технології",
      "cooking": "Кулінарія",
      "culture": "Культура й кіно",
      "nature": "Природа",
      "books": "Книжки"
    },
    "own": "Своя тема",
    "ownPlaceholder": "Наприклад, шахи",
    "ownMain": "Серед головних тем",
    "ownExtra": "Серед додаткових тем"
  },
  "rhythm": {
    "title": "Скільки часу на день?",
    "subtitle": "Потроху щодня краще, ніж багато раз на тиждень.",
    "label": "Хвилин на день",
    "option": "{minutes} хв",
    "optionPlus": "{minutes}+ хв",
    "hint": "Це можна змінити в налаштуваннях будь-коли.",
    "reminderTitle": "Нагадувати щодня",
    "reminderHint": "В обраний час. Лише на цьому телефоні.",
    "reminderAt": "О",
    "permissionDenied": "Сповіщення VoxOrd вимкнено. Увімкніть їх у налаштуваннях телефона — час збережено.",
    "notScheduled": "Час збережено. Нагадування запрацюють з оновленням застосунку.",
    "inexact": "Android може надіслати нагадування із запізненням до години.",
    "allowExact": "Увімкнути точний час",
    "notificationTitle": "Час позайматися",
    "notificationBody": "{minutes} хвилин сьогодні — потроху щодня найкраще.",
    "channelName": "Нагадування про заняття"
  },
  "done": {
    "title": "Усе готово, {name}!",
    "body": "Ми зберегли ваші відповіді. Змінити їх можна в налаштуваннях будь-коли.",
    "cta": "Почати навчання"
  },
  "problem": {
    "DISPLAY_NAME_REQUIRED": "Скажіть, як до вас звертатися",
    "DISPLAY_NAME_TOO_LONG": "Не довше за 40 символів",
    "EXPLANATION_LANGUAGE_REQUIRED": "Оберіть мову",
    "NATIVE_LANGUAGE_REQUIRED": "Оберіть рідну мову",
    "LANGUAGES_REQUIRED": "Оберіть хоча б одну мову",
    "LANGUAGE_REPEATED": "Кожна мова — один раз",
    "LEVEL_REQUIRED": "Оберіть рівень — або «Не знаю»",
    "LEVEL_UNKNOWN": "Оберіть рівень зі списку",
    "GOALS_REQUIRED": "Оберіть хоча б одну мету",
    "GOAL_REPEATED": "Кожна мета — один раз",
    "GOAL_UNKNOWN": "Оберіть мету зі списку",
    "GOAL_DETAIL_REQUIRED": "Оберіть один із варіантів",
    "GOAL_DETAIL_NOT_ALLOWED": "Для цієї мети уточнювати не треба",
    "GOAL_DETAIL_UNKNOWN": "Оберіть один із варіантів",
    "GOAL_NOTE_REQUIRED": "Напишіть кілька слів",
    "GOAL_NOTE_NOT_ALLOWED": "Тут текст не потрібен",
    "GOAL_NOTE_TOO_LONG": "Не довше за 60 символів",
    "DEADLINE_INVALID": "Оберіть дату в календарі",
    "INTERESTS_UNKNOWN": "Оберіть теми зі списку",
    "INTEREST_REPEATED": "Кожна тема — один раз",
    "INTERESTS_TOO_MANY": "Головних тем — не більше трьох",
    "INTEREST_NOTE_TOO_LONG": "Не довше за 40 символів",
    "DAILY_GOAL_REQUIRED": "Оберіть, скільки часу на день"
  },
  "edit": {
    "title": "Анкета",
    "row": "Анкета",
    "rowHint": "Мови, цілі, інтереси, хвилини на день",
    "loadFailed": "Не вдалося завантажити анкету.",
    "retry": "Спробувати ще"
  },
  "loading": "Завантаження…"
};
