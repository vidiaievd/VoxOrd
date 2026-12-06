import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SoundSessionScreen } from './index';
import { getSoundCard, type SoundSession } from '../../api/soundSession';
import { resetSoundNames } from './useSoundNames';

/**
 * What the pronunciation session puts on screen, per phase (platform plan 86, VoxOrd step 15.3).
 * The hook is the engine's walker and has its own tests; the microphone and the clip player are
 * the phone's and are stood in for here.
 */

let mockHook: Record<string, unknown>;
const mockStart = jest.fn();

jest.mock('../../api/soundSession', () => ({ getSoundCard: jest.fn() }));
jest.mock('../../hooks/useSoundSession', () => ({ useSoundSession: () => mockHook }));
jest.mock('./TakeButton', () => ({ TakeButton: () => null }));
jest.mock('./ClipButtons', () => ({ ClipButtons: () => null }));
jest.mock('./MelodyChart', () => ({ MelodyChart: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars === undefined ? key : `${key} ${JSON.stringify(vars)}`,
    language: 'uk',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));

const session = (over: Partial<SoundSession> = {}): SoundSession => ({
  attemptId: 'a1',
  resumed: false,
  language: 'nb',
  basis: 'chosen',
  phase: 'drill',
  doneReason: null,
  takes: 2,
  maxTakes: 40,
  takeIndex: 2,
  sounds: [{ atomId: 'nb:kj', family: 'kj', status: 'open' }],
  diagnostic: null,
  step: {
    phase: 'drill',
    atomId: 'nb:kj',
    family: 'kj',
    elementIndex: 0,
    element: { kind: 'word', word: 'kyss' },
    say: 'kyss',
    sentence: 'Nå sier jeg kyss igjen.',
    fails: 0,
  },
  ...over,
});

const hook = (over: Record<string, unknown> = {}) => ({
  phase: 'idle',
  session: null,
  budget: null,
  clips: [],
  instruction: null,
  take: null,
  notice: null,
  refusal: null,
  result: null,
  start: mockStart,
  sendTake: jest.fn(),
  next: jest.fn(),
  finish: jest.fn(),
  reload: jest.fn(),
  reset: jest.fn(),
  ...over,
});

function draw(element: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    tree = ReactTestRenderer.create(element);
  });
  const text = tree.root
    .findAllByType(Text)
    .map(n => [n.props.children].flat(Infinity).join(''))
    .join('|');
  return { tree, text };
}

const mockCard = getSoundCard as jest.Mock;
const CARDS: Record<string, { title: string; ipa: string }> = {
  'nb:kj': { title: 'Звук kj', ipa: 'ç' },
  'nb:oe': { title: 'Звук ø', ipa: 'ø œ' },
};

beforeEach(() => {
  mockStart.mockReset();
  resetSoundNames();
  mockCard.mockReset();
  // A card stays on its way unless a test answers it (`answerCards`): no update lands after a test.
  mockCard.mockImplementation(() => new Promise(() => undefined));
});

function answerCards() {
  mockCard.mockImplementation(async (atomId: string) => {
    const card = CARDS[atomId];
    if (!card) {
      throw new Error('404');
    }
    return { atomId, family: atomId.split(':')[1], ...card };
  });
}

/** Lets the card reads resolve and the screen draw their names. */
async function settle(tree: ReactTestRenderer.ReactTestRenderer) {
  await act(async () => {
    await Promise.resolve();
  });
  return tree.root
    .findAllByType(Text)
    .map(n => [n.props.children].flat(Infinity).join(''))
    .join('|');
}

describe('SoundSessionScreen', () => {
  it('offers the start, and starts the chosen sound — named by its card (plan 91, 1.8-100)', async () => {
    answerCards();
    mockHook = hook();
    const { text: before, tree } = draw(<SoundSessionScreen atomId="nb:kj" onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(before).toContain('soundSession.start.hint');
    // Until the card answers, the family stands in — without the code's brackets.
    expect(before).toContain('soundSession.start.chosen {"sound":"kj"}');
    const text = await settle(tree);
    expect(mockCard).toHaveBeenCalledWith('nb:kj', 'uk');
    expect(text).toContain('soundSession.start.chosen {"sound":"Звук kj [ç]"}');
    const button = tree.root.find(n => n.props.label === 'soundSession.start.trainSound {"sound":"Звук kj [ç]"}');
    act(() => button.props.onPress());
    expect(mockStart).toHaveBeenCalledWith('nb:kj');
  });

  it('says what the door refused in its own words', () => {
    mockHook = hook({ phase: 'refused', refusal: { status: 422, code: 'SESSION_LIMIT', retryAfterMs: null, takeIndex: null } });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).toContain('soundSession.refused.SESSION_LIMIT');
    mockHook = hook({ phase: 'refused', refusal: { status: 500, code: 'X', retryAfterMs: null, takeIndex: null } });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).toContain('soundSession.refused.generic');
  });

  it('draws a step: the target, the frame, progress and the notice', async () => {
    answerCards();
    mockHook = hook({ phase: 'step', session: session(), notice: 'inaudible' });
    const text = await settle(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).tree);
    expect(text).toContain('kyss');
    expect(text).toContain('Nå sier jeg kyss igjen.');
    expect(text).toContain('soundSession.progress.takes {"n":3,"max":40}');
    expect(text).toContain('Звук kj [ç] · soundSession.status.open');
    expect(text).not.toContain('[kj]');
    expect(text).toContain('soundSession.notice.inaudible');
  });

  it('warns about a low budget only for a metered learner', () => {
    const budget = { payer: 'learner', metered: true, remainingCredits: 10, estimatedCredits: 35 };
    mockHook = hook({ phase: 'step', session: session(), budget });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).toContain('soundSession.start.lowBudget');
    mockHook = hook({ phase: 'step', session: session(), budget: { ...budget, payer: 'school' } });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).not.toContain('soundSession.start.lowBudget');
  });

  it('draws the verdict with the strongest event line and a way to the end', () => {
    mockHook = hook({
      phase: 'verdict',
      session: session({ phase: 'done', step: null }),
      take: {
        outcome: 'judged',
        reason: null,
        verdict: { measured: true, passed: false, key: 'KJ:major' },
        feedback: { summary: 'Close.', items: [{ explanation: 'Tongue higher.' }] },
        toneme: null,
        events: [{ kind: 'sound_failed', atomId: 'nb:kj' }],
        session: session(),
      },
    });
    const { text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.verdict.missed');
    expect(text).toContain('Tongue higher.');
    expect(text).toContain('soundSession.events.sound_failed');
  });

  it('draws the ratings after the hand-in, sounds by name', async () => {
    answerCards();
    mockHook = hook({
      phase: 'result',
      session: session(),
      result: {
        score: 66.6,
        doneReason: 'finished',
        sounds: [{ atomId: 'nb:kj', status: 'passed', passes: 2, fails: 1, rating: 'HARD' }],
        diagnosticWeak: ['nb:oe', 'nb:y'],
        flagged: [],
      },
    });
    const text = await settle(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).tree);
    expect(text).toContain('soundSession.result.score {"score":67}');
    expect(text).toContain('soundSession.result.HARD');
    expect(text).toContain('Звук kj [ç]');
    // A card that failed leaves the family.
    expect(text).toContain('soundSession.result.weak: Звук ø [ø œ], y');
  });
});
