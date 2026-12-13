import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockStorage.set(k, v);
    },
    removeItem: async (k: string) => {
      mockStorage.delete(k);
    },
  }),
}));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (k: string, v?: Record<string, unknown>) => (v ? `${k} ${JSON.stringify(v)}` : k),
    language: 'ru',
  }),
  UI_LANGUAGES: ['ru', 'uk', 'en'],
  UI_LANGUAGE_ENDONYMS: { ru: 'Русский', uk: 'Українська', en: 'English' },
  isUiLanguage: (v: unknown) => ['ru', 'uk', 'en'].includes(v as string),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').darkColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
const mockToast = jest.fn();
jest.mock('../../components/ui', () => {
  const actual = jest.requireActual('../../components/ui');
  return { ...actual, useToast: () => ({ show: mockToast }), Icon: () => null };
});
jest.mock('../../store/settingsStore', () => ({ settingsStore: { set: jest.fn() } }));
jest.mock('../../store/accountPrefsStore', () => ({ accountPrefsStore: { refresh: jest.fn(async () => undefined) } }));
const mockSave = jest.fn();
const mockFillZone = jest.fn(async (_zone: string) => undefined);
jest.mock('../../api/intake', () => ({
  saveMyIntake: (...a: unknown[]) => mockSave(...a),
  fillTimezone: (z: string) => mockFillZone(z),
}));

import { IntakeFlow } from './IntakeFlow';
import { draftFromIntake } from '../../lib/intake/rules';

let r: ReactTestRenderer.ReactTestRenderer;

function byId(id: string, prop = 'onPress') {
  return r.root.findAll((n) => n.props.testID === id && typeof n.props[prop] === 'function')[0]!;
}
async function tap(id: string) {
  await act(async () => {
    byId(id).props.onPress();
  });
}
/** The footer's main button, by its label key. */
async function pressButton(labelKey: string) {
  const button = r.root.findAll((n) => n.props.label === labelKey && typeof n.props.onPress === 'function')[0]!;
  await act(async () => {
    button.props.onPress();
  });
}
const shown = () => JSON.stringify(r.toJSON());

async function mount(
  onSaved = jest.fn(),
  mode: 'onboarding' | 'edit' = 'onboarding',
  initialDraft = draftFromIntake(null, { displayName: '', uiLocale: 'ru' }),
) {
  await act(async () => {
    r = ReactTestRenderer.create(
      <IntakeFlow
        mode={mode}
        userId="u1"
        initialDraft={initialDraft}
        catalog={['nb']}
        onSaved={onSaved}
        onCancel={mode === 'edit' ? jest.fn() : undefined}
      />,
    );
  });
  return onSaved;
}

describe('IntakeFlow (plan 97, step 16)', () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
  });
  afterEach(() => act(() => r.unmount()));

  it('walks the screens, holds each until answered and saves once at the end', async () => {
    mockSave.mockImplementation(async (input) => ({ ...input, onboardingCompletedAt: '2026-12-03T10:00:00Z' }));
    const onSaved = await mount();

    await pressButton('intake.next');
    expect(shown()).toContain('intake.problem.DISPLAY_NAME_REQUIRED');

    await act(async () => byId('intake-name', 'onChangeText').props.onChangeText('Olena'));
    await pressButton('intake.next'); // explanation: ru, native: ru (suggested)
    expect(shown()).toContain('intake.languages.title');

    await pressButton('intake.next');
    expect(shown()).toContain('intake.problem.LANGUAGES_REQUIRED');
    await tap('intake-study-nb');
    await pressButton('intake.next');

    await tap('intake-level-unknown');
    await pressButton('intake.next');

    await pressButton('intake.next');
    expect(shown()).toContain('intake.problem.GOALS_REQUIRED');
    // Several goals (plan 91, П-22): the first chosen is the main one and says so
    await tap('intake-goal-exam');
    await tap('intake-goal-life');
    expect(shown()).toContain('intake.goal.options.exam · intake.goal.main');
    expect(shown()).not.toContain('intake.goal.options.life · intake.goal.main');
    await pressButton('intake.next');
    expect(shown()).toContain('intake.problem.GOAL_DETAIL_REQUIRED');
    await tap('intake-detail-norskproven_a2_b1');
    await pressButton('intake.next');

    // Interests: nothing chosen offers «Later»; the first three chosen are main, the rest extra
    expect(r.root.findAll((n) => n.props.label === 'intake.later').length).toBeGreaterThan(0);
    for (const tag of ['travel', 'news', 'nature', 'books']) await tap(`intake-interest-${tag}`);
    await act(async () => byId('intake-interest-note', 'onChangeText').props.onChangeText('sjakk'));
    expect(shown()).toContain('intake.interests.ownExtra');
    await pressButton('intake.next');

    await tap('intake-minutes-10');
    expect(mockSave).not.toHaveBeenCalled();
    await pressButton('intake.finish');

    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      displayName: 'Olena',
      uiLocale: 'ru',
      explanationLanguage: 'ru',
      nativeLanguage: 'ru',
      languages: [
        {
          code: 'nb',
          level: null,
          goals: [
            { goal: 'exam', goalDetail: 'norskproven_a2_b1', goalNote: null },
            { goal: 'life', goalDetail: null, goalNote: null },
          ],
          deadline: null,
        },
      ],
      interests: ['travel', 'news', 'nature'],
      extraInterests: ['books'],
      interestNote: 'sjakk',
      interestNoteExtra: true,
      dailyGoalMin: 10,
    });
    expect(mockFillZone).toHaveBeenCalledWith('Europe/Oslo');
    // The done screen, and onboarding remembered for offline starts.
    expect(shown()).toContain('intake.done.title');
    expect(mockStorage.get('done:u1')).toBe('1');
    expect(mockStorage.has('draft:u1')).toBe(false);
    await pressButton('intake.done.cta');
    expect(onSaved).toHaveBeenCalled();
  });

  it('keeps the answers so far for a restart', async () => {
    await mount();
    await act(async () => byId('intake-name', 'onChangeText').props.onChangeText('Olena'));
    await pressButton('intake.next');

    const stored = JSON.parse(mockStorage.get('draft:u1')!);
    expect(stored.stepIndex).toBe(1);
    expect(stored.draft.displayName).toBe('Olena');
  });

  it('a draft kept in the older shape (one goal, interests unordered) is dropped (plan 91, П-22)', async () => {
    const old = draftFromIntake(null, { displayName: 'Olena', uiLocale: 'ru' }) as unknown as Record<string, unknown>;
    delete old.interestOrder;
    mockStorage.set('draft:u1', JSON.stringify({ draft: { ...old, interests: ['travel'] }, stepIndex: 3 }));
    const { onboardingStore } = jest.requireActual('../../store/onboardingStore') as typeof import('../../store/onboardingStore');
    await expect(onboardingStore.loadDraft('u1')).resolves.toBeNull();
  });

  it('says so when the save fails, and stays on the screen', async () => {
    mockSave.mockRejectedValue(new Error('500'));
    await mount();
    await act(async () => byId('intake-name', 'onChangeText').props.onChangeText('Olena'));
    await pressButton('intake.next');
    await tap('intake-study-nb');
    await pressButton('intake.next');
    await tap('intake-level-A1');
    await pressButton('intake.next');
    await tap('intake-goal-personal');
    await pressButton('intake.next');
    await pressButton('intake.later');
    await tap('intake-minutes-5');
    await pressButton('intake.finish');

    expect(mockToast).toHaveBeenCalledWith('intake.saveFailed');
    expect(shown()).toContain('intake.rhythm.title');
    expect(mockStorage.has('done:u1')).toBe(false);
  });

  it('edits a saved questionnaire from the profile: «Save» at the end, no done screen (step 17)', async () => {
    const saved = {
      onboardingCompletedAt: '2026-12-01T10:00:00Z',
      displayName: 'Olena',
      uiLocale: 'uk',
      explanationLanguage: 'uk',
      nativeLanguage: 'uk',
      languages: [
        { code: 'nb', level: 'A2' as const, goals: [{ goal: 'life' as const, goalDetail: null, goalNote: null }], deadline: null },
      ],
      languagesOfInterest: [],
      interests: ['travel'],
      extraInterests: [],
      interestNote: null,
      interestNoteExtra: false,
      dailyGoalMin: 15,
    };
    mockSave.mockImplementation(async (input) => ({ ...saved, ...input }));
    const onSaved = await mount(jest.fn(), 'edit', draftFromIntake(saved, { displayName: '', uiLocale: 'ru' }));

    for (let i = 0; i < 5; i++) await pressButton('intake.next');
    // The settings' 15 minutes stay on offer.
    expect(shown()).toContain('intake.rhythm.option {\\"minutes\\":15}');
    await pressButton('intake.save');

    expect(mockSave.mock.calls[0][0]).toMatchObject({ dailyGoalMin: 15, interests: ['travel'] });
    expect(onSaved).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('intake.saved');
    expect(shown()).not.toContain('intake.done.title');
    // Editing keeps no draft of its own.
    expect(mockStorage.has('draft:u1')).toBe(false);
  });
});

// Platform plan 91, 1.8-73 / OQ-136 (b): an inexact reminder may ring up to an hour late.
describe('RhythmScreen — exact time of the reminder', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RhythmScreen } = require('./IntakeScreens') as typeof import('./IntakeScreens');
  const draft = draftFromIntake(null, { displayName: '', uiLocale: 'ru' });

  async function render(props: { enabled: boolean; inexact: boolean; note?: string | null }) {
    const onAllowExact = jest.fn();
    await act(async () => {
      r = ReactTestRenderer.create(
        <RhythmScreen
          draft={draft}
          patch={jest.fn()}
          problem={null}
          reminder={{ enabled: props.enabled, hour: 19, minute: 0 }}
          onReminderChange={jest.fn()}
          reminderNote={props.note ?? null}
          inexact={props.inexact}
          onAllowExact={onAllowExact}
        />,
      );
    });
    return onAllowExact;
  }

  it('offers exact time in one quiet line that opens the system screen', async () => {
    const onAllowExact = await render({ enabled: true, inexact: true });
    expect(shown()).toContain('intake.rhythm.inexact');
    await tap('intake-reminder-exact');
    expect(onAllowExact).toHaveBeenCalled();
  });

  it('says nothing when exact, when off, or when another note is due', async () => {
    await render({ enabled: true, inexact: false });
    expect(shown()).not.toContain('intake.rhythm.inexact');
    await render({ enabled: false, inexact: true });
    expect(shown()).not.toContain('intake.rhythm.inexact');
    await render({ enabled: true, inexact: true, note: 'intake.rhythm.permissionDenied' });
    expect(shown()).not.toContain('intake.rhythm.inexact');
  });
});
