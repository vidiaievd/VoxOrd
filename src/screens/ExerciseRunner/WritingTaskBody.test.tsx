import React from 'react';
import { AppState, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { ExerciseDisplay } from '../../api/types';
import type { ExerciseBodyProps } from './ExerciseBody';
import { WritingTaskBody } from './WritingTaskBody';

/**
 * A written answer survives the app being unloaded (platform plan 91, finding 1.8-84): it is kept
 * on the attempt as it is typed, and the exercise opens on it again.
 */

jest.mock('../../api/media', () => ({ getMediaAsset: jest.fn() }));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));
jest.mock('../../hooks/useExerciseAudio', () => ({
  useExerciseAudio: () => ({ audio: { enabled: false }, segments: {}, gated: false }),
}));
jest.mock('./audio', () => ({ ExerciseAudioPlayer: () => null }));

const display = (settings: Record<string, unknown> = {}): ExerciseDisplay =>
  ({
    id: 'ex-1',
    templateCode: 'writing_task',
    targetLanguage: 'nb',
    content: {
      mode: 'letter',
      instruction: 'Skriv et brev.',
      prompt: 'Skriv til utleieren.',
      points: [{ id: 'p1', text: 'Beskriv problemet', required: true }],
      phrases: [],
      rubricMax: 15,
      settings: { minWords: 3, maxWords: 50, ...settings },
    },
  }) as unknown as ExerciseDisplay;

let appStateListener: ((s: string) => void) | null = null;
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
    appStateListener = fn;
    return { remove: () => (appStateListener = null) };
  }) as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function mount(over: Partial<ExerciseBodyProps> = {}, settings?: Record<string, unknown>) {
  const saveDraft = jest.fn().mockResolvedValue(undefined);
  const onAnswerChange = jest.fn();
  const props = {
    display: display(settings),
    phase: 'answering',
    disabled: false,
    verdict: null,
    onAnswerChange,
    answerQuestion: jest.fn(),
    checkRow: jest.fn(),
    checkTable: jest.fn(),
    finishTable: jest.fn(),
    openAttempt: jest.fn(),
    saveDraft,
    ...over,
  } as ExerciseBodyProps;
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<WritingTaskBody {...props} />);
  });
  const input = () => r.root.findByType(TextInput);
  return { r, input, saveDraft, onAnswerChange };
}

describe('WritingTaskBody — the draft (1.8-84)', () => {
  it('keeps the text on the attempt once the typing stops, in the web’s shape', () => {
    const m = mount();
    act(() => m.input().props.onChangeText('Kjære utleier, vannet'));
    act(() => jest.advanceTimersByTime(2000));
    expect(m.saveDraft).toHaveBeenCalledTimes(1);
    expect(m.saveDraft.mock.calls[0][0]).toMatchObject({ text: 'Kjære utleier, vannet', ticked: [] });
    expect(typeof m.saveDraft.mock.calls[0][0].elapsedSeconds).toBe('number');
  });

  it('keeps it at once when the app goes to the background', () => {
    const m = mount();
    act(() => m.input().props.onChangeText('Kjære utleier'));
    act(() => appStateListener?.('background'));
    expect(m.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('opens on the draft it was left with, and does not send it straight back', () => {
    const m = mount({ resumedDraft: { text: 'Kjære utleier, vannet lekker', ticked: ['p1'], elapsedSeconds: 90 } });
    expect(m.input().props.value).toBe('Kjære utleier, vannet lekker');
    expect(m.onAnswerChange).toHaveBeenLastCalledWith({ text: 'Kjære utleier, vannet lekker', ticked: ['p1'] }, true);
    act(() => jest.advanceTimersByTime(5000));
    expect(m.saveDraft).not.toHaveBeenCalled();
  });

  it('an exercise opened and left untouched opens no attempt', () => {
    const m = mount();
    act(() => jest.advanceTimersByTime(5000));
    act(() => m.r.unmount());
    expect(m.saveDraft).not.toHaveBeenCalled();
  });

  it('a draft of another shape is a clean field', () => {
    const m = mount({ resumedDraft: { takes: {} } });
    expect(m.input().props.value).toBe('');
  });

  it('keeps nothing where the author switched autosave off', () => {
    const m = mount({}, { autosave: false });
    act(() => m.input().props.onChangeText('Kjære utleier'));
    act(() => jest.advanceTimersByTime(5000));
    expect(m.saveDraft).not.toHaveBeenCalled();
  });
});
