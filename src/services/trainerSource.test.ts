import type { PrecheckResult } from '../api/precheck';
import { wordTrainerSource } from './trainerSource';
import type { TrainerCache } from './trainerCache';

const mockCheck = jest.fn();
const mockReference = jest.fn();
jest.mock('../api/wordChecks', () => ({
  checkWordExplained: (...a: unknown[]) => mockCheck(...a),
  fetchWordReference: (...a: unknown[]) => mockReference(...a),
}));
jest.mock('react-native-blob-util', () => ({}));

const onSpent = jest.fn();
const onUnavailable = jest.fn();
const source = () =>
  wordTrainerSource({
    vocabularyItemId: 'item-1',
    language: 'nb',
    words: [
      { text: 'Gjøre', score: 90, weak: false },
      { text: 'seg', score: 40, weak: true },
      { text: 'til', score: 0, weak: true },
    ],
    onSpent,
    onUnavailable,
  });

const answer = (ai: PrecheckResult['ai']): PrecheckResult => ({
  ai,
  feedback: null,
  courseId: null,
  selfCheck: null,
  reading: null,
  remaining: null,
});
const refused = (reason: string, periodEnd: string | null = null) =>
  answer({ status: 'refused', reason, detail: null, periodEnd });

describe('wordTrainerSource', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('offers the unclear words first, the least clear leading, as the entry writes them', async () => {
    const s = source();
    const load = await s.load({} as TrainerCache);
    const words = load.state === 'ready' ? load.data.words : [];
    expect(words.map(w => w.word)).toEqual(['til', 'seg', 'gjøre']);
    expect(words.map(w => w.weak)).toEqual([true, true, false]);
    expect(s.written(words[2]!)).toBe('Gjøre');
    expect(s.owner).toEqual({ vocabularyItemId: 'item-1' });
  });

  it('sends the same take again while it is not converted yet', async () => {
    jest.useFakeTimers();
    mockCheck
      .mockResolvedValueOnce(answer({ status: 'failed', errorCode: 'recording_not_ready' }))
      .mockResolvedValueOnce(answer({ status: 'ok' }));
    const heard = source().check({ itemId: 'item-1', word: 'seg', weak: true }, 'asset-1', 'ru');
    await jest.advanceTimersByTimeAsync(1000);
    await expect(heard).resolves.toMatchObject({ ai: { status: 'ok' } });
    expect(mockCheck.mock.calls).toEqual([
      ['item-1', 'seg', 'asset-1', 'ru'],
      ['item-1', 'seg', 'asset-1', 'ru'],
    ]);
    jest.useRealTimers();
  });

  it('ends the tries when the credits run out, and says so to the cards', () => {
    expect(source().judge(refused('pool_empty', '2027-01-01T00:00:00Z'))).toEqual({
      keep: false,
      closed: 'card.say.checksSpent',
    });
    expect(onSpent).toHaveBeenCalledWith('2027-01-01T00:00:00Z');
  });

  it('speaks of a day’s limit, silence and failure without ending the tries', () => {
    const s = source();
    expect(s.judge(refused('attempt_limit'))).toEqual({ keep: false, error: 'card.say.wordLimit' });
    for (const silent of [refused('no_speech'), answer({ status: 'failed', errorCode: 'recording_inaudible' })]) {
      expect(s.judge(silent).error).toBe('exerciseRunner.readAloud.trainer.nothingHeard');
    }
    expect(s.judge(answer({ status: 'failed', errorCode: 'ai_unavailable' })).closed).toBeUndefined();
    expect(onSpent).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
    s.judge(refused('not_available'));
    expect(onUnavailable).toHaveBeenCalled();
  });
});
