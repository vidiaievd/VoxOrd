import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import type { UiLanguagePref } from '../i18n/uiLanguage';
import type { ExperimentKey } from '../lib/experiments';

export type ThemeMode = 'light' | 'dark' | 'system';
export type SpellingHintMode = 'always' | 'after_mistake' | 'never';

/** The sizes a text can be read at, in points (Courses §8.1). */
export const READER_FONT_SIZES = [15, 17, 20] as const;
export type ReaderFontSize = (typeof READER_FONT_SIZES)[number];

/**
 * How the learner reads pronunciation under a text (platform plan 86, §4i.2): «meaning» draws
 * nothing and fetches nothing, `sentences` takes one sentence at a time, `text` draws one lens
 * over the whole text.
 */
export type ProsodyMode = 'meaning' | 'sentences' | 'text';
/** The one layer drawn at a time: stress, sounds, how it is heard, melody. */
export type ProsodyLens = 'stress' | 'sounds' | 'respell' | 'melody';

/** `offlineUnitsAhead` meaning the whole course rather than a number of units. */
export const ALL_UNITS = -1;

export interface AppSettings {
  /**
   * The interface language as chosen; read it through `useUiLanguage()` /
   * `currentUiLanguage()`, which turn «as on the phone» into a language. Fresh installs
   * start on `'system'`; a value saved by an older build (always a language) is kept.
   */
  uiLanguage: UiLanguagePref;
  learningLanguage: string;
  theme: ThemeMode;
  cardsPerSession: number;
  showWordForms: boolean;
  showOrdbokenLink: boolean;
  spellingHintMode: SpellingHintMode;
  /**
   * Units kept on the phone beyond the one the learner is on (offline plan, B3) — text and
   * media alike. `ALL_UNITS` for the whole course.
   */
  offlineUnitsAhead: number;
  /** Course media may be downloaded over mobile data too, not only Wi-Fi. */
  offlineMediaOnCellular: boolean;
  /**
   * Media of the due grammar rules' review sets are downloaded (by the same Wi-Fi / room rules as
   * the units') and kept — platform plan 91, 1.8-169. On by default: a few exercises' clips.
   */
  offlineReviewMedia: boolean;
  /** The size of a text in the reader. */
  readerFontSize: ReaderFontSize;
  prosodyMode: ProsodyMode;
  prosodyLens: ProsodyLens;
  /** «Show the legend» — the signs of the lens in use, under the text or the sentence card. */
  showProsodyLegend: boolean;
  /** Words are spoken when a card or a word list shows them. */
  autoplayAudio: boolean;
  /** The switches of «Experimental features» the learner has touched; the rest keep their default. */
  experiments: Partial<Record<ExperimentKey, boolean>>;
  // Notification choices: on the phone only, and their rows are hidden — the platform has no
  // push yet (plan 07, step 8). Daily goal and translation language live in `accountPrefsStore`.
  notifReviewReminder: boolean;
  /** «HH:mm», local time. */
  notifReviewReminderTime: string;
  notifWork: boolean;
  notifSchool: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  uiLanguage: 'system',
  learningLanguage: 'no',
  theme: 'system',
  cardsPerSession: 20,
  showWordForms: true,
  showOrdbokenLink: true,
  spellingHintMode: 'after_mistake',
  offlineUnitsAhead: 2,
  offlineMediaOnCellular: false,
  offlineReviewMedia: true,
  readerFontSize: 17,
  prosodyMode: 'meaning',
  prosodyLens: 'stress',
  showProsodyLegend: true,
  autoplayAudio: true,
  experiments: {},
  notifReviewReminder: false,
  notifReviewReminderTime: '19:00',
  notifWork: true,
  notifSchool: true,
};

const storage = createAsyncStorage('voxord_settings');

class SettingsStore {
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private listeners: Set<() => void> = new Set();

  async load(): Promise<void> {
    try {
      const raw = await storage.getItem('settings');
      if (raw) {
        this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch (e) {
      console.warn('[Settings] Failed to load:', e);
    }
  }

  async save(): Promise<void> {
    try {
      await storage.setItem('settings', JSON.stringify(this.settings));
      this.notify();
    } catch (e) {
      console.warn('[Settings] Failed to save:', e);
    }
  }

  get<K extends keyof AppSettings>(key: K): AppSettings[K] {
    return this.settings[key];
  }

  async set<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ): Promise<void> {
    this.settings[key] = value;
    await this.save();
  }

  getAll(): AppSettings {
    return { ...this.settings };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tell listeners something they derive from settings changed — the phone's language. */
  notify(): void {
    this.listeners.forEach(l => l());
  }
}

export const settingsStore = new SettingsStore();
