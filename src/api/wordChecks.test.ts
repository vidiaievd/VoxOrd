import { checkWord, parseWordCheck, parseWordCheckAccess, WordCheckUnreadableError } from './wordChecks';

const mockPost = jest.fn();
jest.mock('./client', () => ({
  ...jest.requireActual('./client'),
  apiClient: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn() },
}));

describe('word checks', () => {
  it('reads what was heard', () => {
    expect(
      parseWordCheck({
        status: 'ok',
        text: 'hus',
        feedback: { summary: '', items: [], words: [{ text: 'hus', passageIndex: 0, accuracy: 80 }] },
      }),
    ).toEqual({ status: 'ok', text: 'hus', words: [{ text: 'hus', passageIndex: 0, accuracy: 80 }] });
  });

  it('reads a refusal with its end, and a failure', () => {
    expect(parseWordCheck({ status: 'refused', reason: 'pool_empty', periodEnd: '2027-01-01T00:00:00.000Z' })).toEqual({
      status: 'refused',
      reason: 'pool_empty',
      periodEnd: '2027-01-01T00:00:00.000Z',
    });
    expect(parseWordCheck({ status: 'failed', errorCode: 'recording_not_ready' })).toEqual({
      status: 'failed',
      errorCode: 'recording_not_ready',
    });
    expect(parseWordCheck({ status: 'ok', text: 'hus' })).toBeNull();
  });

  it('reads the access', () => {
    expect(parseWordCheckAccess({ available: true, reason: null, periodEnd: null, languages: ['nb', 1] })).toEqual({
      available: true,
      periodEnd: null,
      languages: ['nb'],
    });
    expect(parseWordCheckAccess({})).toBeNull();
  });

  it('sends the id and the take only: no text, no explanation', async () => {
    mockPost.mockResolvedValue({ status: 'failed', errorCode: 'x' });
    await checkWord('item-1', 'asset-1');
    expect(mockPost).toHaveBeenCalledWith(
      '/api/v1/word-checks',
      { vocabularyItemId: 'item-1', recordingAssetId: 'asset-1' },
      expect.anything(),
    );
    mockPost.mockResolvedValue('nonsense');
    await expect(checkWord('item-1', 'asset-1')).rejects.toBeInstanceOf(WordCheckUnreadableError);
  });
});
