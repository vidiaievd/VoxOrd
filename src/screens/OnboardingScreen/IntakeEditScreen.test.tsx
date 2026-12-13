import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'uk' }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').darkColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
jest.mock('../../components/ui', () => ({ Button: () => null, NavHeader: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', roles: ['student'] } }) }));
const mockIntake = jest.fn();
jest.mock('../../api/intake', () => ({
  getMyIntake: () => mockIntake(),
  getCatalogLanguages: async () => ['nb'],
}));
const mockFlow = jest.fn((_props: { initialDraft: { uiLocale: string } }) => null);
jest.mock('./IntakeFlow', () => ({ IntakeFlow: (props: { initialDraft: { uiLocale: string } }) => mockFlow(props) }));

import { IntakeEditScreen } from './IntakeEditScreen';

const intake = (over: Record<string, unknown>) => ({
  displayName: 'Olena',
  uiLocale: 'en',
  explanationLanguage: null,
  nativeLanguage: null,
  languages: [],
  languagesOfInterest: [],
  interests: [],
  extraInterests: [],
  interestNote: null,
  interestNoteExtra: false,
  dailyGoalMin: null,
  onboardingCompletedAt: null,
  ...over,
});

async function offered(saved: Record<string, unknown>): Promise<string> {
  mockIntake.mockResolvedValue(intake(saved));
  mockFlow.mockClear();
  await act(async () => {
    ReactTestRenderer.create(<IntakeEditScreen onBack={jest.fn()} />);
  });
  return mockFlow.mock.calls[mockFlow.mock.calls.length - 1]![0].initialDraft.uiLocale;
}

describe('IntakeEditScreen — the interface language it offers', () => {
  it('offers the language the app is in while the questionnaire was never completed (plan 91, 1.8-116)', async () => {
    // Registration's default `en` is not a choice: «Next» untouched must not switch the app to it.
    expect(await offered({ uiLocale: 'en', onboardingCompletedAt: null })).toBe('uk');
  });

  it('offers the saved language once the questionnaire is completed', async () => {
    expect(await offered({ uiLocale: 'en', onboardingCompletedAt: '2026-12-06T10:24:00.000Z' })).toBe('en');
  });
});
