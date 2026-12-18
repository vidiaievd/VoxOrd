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
const mockAgain = jest.fn();

jest.mock('../../api/soundSession', () => ({ getSoundCard: jest.fn() }));
jest.mock('../../hooks/useSoundSession', () => ({ useSoundSession: () => mockHook }));
jest.mock('./TakeButton', () => ({ TakeButton: () => null }));
jest.mock('./ClipButtons', () => ({ ClipButtons: () => null }));
jest.mock('./ToneSyllablesChart', () => ({ ToneSyllablesChart: () => null }));
jest.mock('./useTakeRecorder', () => ({
  useTakeRecorder: () => ({ recording: false, heard: false, levels: [], mic: null, silent: false }),
}));
let mockReference: unknown = null;
const mockWordClips = jest.fn((_attemptId: string | null, _words: readonly string[]) => ({}));
jest.mock('./useWordClips', () => ({
  useWordClips: (attemptId: string | null, words: readonly string[]) => mockWordClips(attemptId, words),
  useWordReference: () => mockReference,
}));
jest.mock('./TakeComparison', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { TakeComparison: ({ recording }: { recording: { word: string } | null }) => <T>{`comparison:${recording?.word}`}</T> };
});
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
  expiresAt: null,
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
    framed: true,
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
  recording: null,
  notice: null,
  refusal: null,
  result: null,
  againStatus: null,
  resumable: false,
  start: mockStart,
  again: mockAgain,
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
  mockAgain.mockReset();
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

  it('offers to go on with a session left open (1.8-110)', () => {
    mockHook = hook({ resumable: true });
    const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).not.toContain('soundSession.start.hint');
    const button = tree.root.find(n => n.props.label === 'soundSession.start.resume');
    act(() => button.props.onPress());
    expect(mockStart).toHaveBeenCalledWith(undefined);
  });

  it('with a sound chosen, a start begins that sound even when a session is open', () => {
    mockHook = hook({ resumable: true });
    const { tree } = draw(<SoundSessionScreen atomId="nb:kj" onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(tree.root.findAll(n => n.props.label === 'soundSession.start.resume')).toHaveLength(0);
  });

  it('the day spent and none open: no button that can only be refused', () => {
    mockHook = hook({ phase: 'refused', refusal: { status: 422, code: 'SESSION_LIMIT', retryAfterMs: null, takeIndex: null } });
    const { tree } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(tree.root.findAll(n => n.props.label === 'soundSession.refused.retry')).toHaveLength(0);
  });

  it('a spent pool names the day it renews and offers no retry until then (1.8-143)', () => {
    const periodEnd = new Date(Date.now() + 5 * 86_400_000).toISOString();
    mockHook = hook({ phase: 'refused', refusal: { status: 422, code: 'POOL_EMPTY', retryAfterMs: null, takeIndex: null, periodEnd } });
    const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.refused.POOL_EMPTY_UNTIL');
    expect(text).not.toContain('"date":"Invalid');
    expect(tree.root.findAll(n => n.props.label === 'soundSession.refused.retry')).toHaveLength(0);
  });

  it('a spent pool whose day is unknown or past keeps the plain line and the retry', () => {
    for (const periodEnd of [undefined, new Date(Date.now() - 86_400_000).toISOString()]) {
      mockHook = hook({ phase: 'refused', refusal: { status: 422, code: 'POOL_EMPTY', retryAfterMs: null, takeIndex: null, periodEnd } });
      const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
      expect(text).toContain('soundSession.refused.POOL_EMPTY');
      expect(text).not.toContain('POOL_EMPTY_UNTIL');
      expect(tree.root.findAll(n => n.props.label === 'soundSession.refused.retry').length).toBeGreaterThan(0);
    }
  });

  it('asks the word alone only of the word said now — not of the pair\'s other side (1.8-115)', () => {
    mockWordClips.mockClear();
    const step: SoundSession['step'] = {
      phase: 'drill',
      atomId: 'nb:tone',
      family: 'tone',
      elementIndex: 1,
      element: { kind: 'pair', words: ['gutten', 'jente'], judged: [0, 1] },
      say: 'jente',
      sentence: 'Nå sier jeg jente igjen.',
      framed: true,
      fails: 0,
    };
    mockHook = hook({
      phase: 'step',
      session: session({ step }),
      clips: [
        { word: 'gutten', url: 'u1', mimeType: 'audio/mpeg', expiresAt: null },
        { word: 'jente', url: 'u2', mimeType: 'audio/mpeg', expiresAt: null },
      ],
    });
    draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(mockWordClips).toHaveBeenLastCalledWith('a1', ['jente']);
  });

  // Platform plan 91, Ф4 / F2 / F3б and Ф5 / F1.
  it('names a toneme pair «toneme 1 / 2», asks a length pair for the long word only, says a sound is said alone', () => {
    const drillStep = (element: unknown, say: string, over: Record<string, unknown> = {}) =>
      session({
        step: {
          phase: 'drill',
          atomId: 'nb:x',
          family: 'x',
          elementIndex: 0,
          element,
          say,
          sentence: 'Nå sier jeg x igjen.',
          framed: true,
          fails: 0,
          ...over,
        } as SoundSession['step'],
      });
    const show = (step: SoundSession) => {
      mockHook = hook({ phase: 'step', session: step });
      return draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    };

    let drawn = show(drillStep({ kind: 'pair', words: ['fisken', 'fiske'], judged: [0, 1] }, 'fisken', { family: 'tone' }));
    expect(drawn.tree.root.findAllByProps({ testID: 'tone-pair' }).length).toBeGreaterThan(0);
    expect(drawn.text).toContain('soundSession.step.tone1');
    expect(drawn.text).toContain('soundSession.step.tone2');
    expect(drawn.text).toContain('soundSession.step.sayPairNow');
    expect(drawn.text).toContain('soundSession.step.frame');

    drawn = show(drillStep({ kind: 'pair', words: ['tak', 'takk'], judged: [0] }, 'tak', { family: 'vowel_length' }));
    expect(drawn.text).toContain('soundSession.step.sayLong');
    expect(drawn.text).toContain('soundSession.step.shortForCompare {"word":"takk"}');
    expect(drawn.text).not.toContain('soundSession.step.sayPairNow');
    expect(drawn.tree.root.findAllByProps({ testID: 'tone-pair' })).toHaveLength(0);

    mockReference = {
      status: 'ok',
      word: 'jente',
      clipUrl: 'u',
      durationMs: 500,
      peaks: [],
      sounds: [
        { symbol: 'j', startMs: 0, durationMs: 50, syllable: 0 },
        { symbol: 't', startMs: 50, durationMs: 50, syllable: 1 },
      ],
      tone: null,
    };
    drawn = show(drillStep({ kind: 'word', word: 'jente' }, 'jente', { framed: false }));
    expect(drawn.text).toContain('soundSession.step.alone');
    expect(drawn.text).not.toContain('soundSession.step.frame');
    expect(drawn.text).toContain('jen · te');
    mockReference = null;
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

  it('a take too quiet says so, and a word left says the session moved on (1.8-123)', () => {
    mockHook = hook({
      phase: 'verdict',
      session: session(),
      take: {
        outcome: 'judged',
        reason: null,
        verdict: { measured: false, passed: null, key: null, unmeasured: 'quiet' },
        feedback: null,
        toneme: null,
        events: [{ kind: 'element_skipped', atomId: 'nb:tone', reason: 'quiet' }],
        session: session(),
      },
    });
    const { text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.verdict.unmeasured');
    expect(text).toContain('soundSession.verdict.why.quiet');
    expect(text).toContain('soundSession.events.element_skipped');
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

  const verdictTake = (over: Record<string, unknown> = {}) => ({
    outcome: 'judged',
    reason: null,
    verdict: { measured: true, passed: false, key: 'KJ:major' },
    feedback: { summary: '', items: [], words: [] },
    toneme: null,
    events: [],
    session: session(),
    ...over,
  });
  const recording = { path: '/cache/take-1.m4a', totalMs: 2400, peaks: [0.1, 0.5], word: 'kyss' };

  it('sets the take against the word alone after a verdict (plan 91, П-24)', () => {
    mockHook = hook({ phase: 'verdict', session: session(), take: verdictTake(), recording });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).toContain('comparison:kyss');
  });

  it('leaves a toneme to its syllables, and a phrase without a comparison', () => {
    const syllables = { labels: null, reference: ['down', 'up'], learner: ['down', 'up'] };
    mockHook = hook({
      phase: 'verdict',
      session: session(),
      take: verdictTake({ toneme: { tone: 2, verdict: 'other_tone', syllables } }),
      recording,
    });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).not.toContain('comparison');
    mockHook = hook({ phase: 'verdict', session: session(), take: verdictTake(), recording: { ...recording, word: null } });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).not.toContain('comparison');
  });

  const result = {
    score: 80,
    doneReason: 'finished',
    sounds: [{ atomId: 'nb:kj', status: 'passed', passes: 2, fails: 0, rating: 'GOOD' }],
    diagnosticWeak: [],
    flagged: [],
  };

  it('says no percentage when no sound was rated (every word left unmeasured)', () => {
    const unrated = { ...result, score: 0, sounds: [{ atomId: 'nb:tone', status: 'skipped', passes: 0, fails: 0, rating: null }] };
    mockHook = hook({ phase: 'result', session: session(), result: unrated });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).not.toContain('soundSession.result.score');
    mockHook = hook({ phase: 'result', session: session(), result });
    expect(draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />).text).toContain('soundSession.result.score');
  });

  it('starts one more session straight from the result (plan 91, 1.8-102)', () => {
    mockHook = hook({ phase: 'result', session: session(), result });
    const { tree } = draw(<SoundSessionScreen atomId="nb:kj" onBack={() => undefined} onOpenCard={() => undefined} />);
    act(() => tree.root.find(n => n.props.label === 'soundSession.result.again').props.onPress());
    expect(mockAgain).toHaveBeenCalledWith('nb:kj');
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('says the day is done instead of the button once the day\'s sessions are spent', () => {
    const refusal = { status: 422, code: 'SESSION_LIMIT', retryAfterMs: null, takeIndex: null };
    mockHook = hook({ phase: 'result', session: session(), result, againStatus: { state: 'refused', refusal } });
    const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.result.dayDone');
    expect(tree.root.findAll(n => n.props.label === 'soundSession.result.again')).toHaveLength(0);
  });

  it('a spent pool on the result names the day and has no «one more session» until then (1.8-143)', () => {
    const periodEnd = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const refusal = { status: 422, code: 'POOL_EMPTY', retryAfterMs: null, takeIndex: null, periodEnd };
    mockHook = hook({ phase: 'result', session: session(), result, againStatus: { state: 'refused', refusal } });
    const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.refused.POOL_EMPTY_UNTIL');
    expect(tree.root.findAll(n => n.props.label === 'soundSession.result.again')).toHaveLength(0);
  });

  it('keeps the button under another refusal, with its reason', () => {
    const refusal = { status: 422, code: 'POOL_EMPTY', retryAfterMs: null, takeIndex: null };
    mockHook = hook({ phase: 'result', session: session(), result, againStatus: { state: 'refused', refusal } });
    const { tree, text } = draw(<SoundSessionScreen onBack={() => undefined} onOpenCard={() => undefined} />);
    expect(text).toContain('soundSession.refused.POOL_EMPTY');
    expect(tree.root.findAll(n => n.props.label === 'soundSession.result.again').length).toBeGreaterThan(0);
  });
});
