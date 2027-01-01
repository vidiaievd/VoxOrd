import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { createMockRecorder, type MockRecorder } from '../services/recorder';
import { useWordTake, type TakeJob, type TakeOutcome, type WordTake } from './useWordTake';

const mockUpload = jest.fn();
const mockFetchAsset = jest.fn();
const mockDelete = jest.fn();
jest.mock('../api/media', () => ({
  uploadRecording: (...a: unknown[]) => mockUpload(...a),
  fetchMediaAsset: (...a: unknown[]) => mockFetchAsset(...a),
  deleteMediaAsset: (...a: unknown[]) => mockDelete(...a),
}));

let api!: WordTake<string>;
let tree: renderer.ReactTestRenderer | null = null;
let mic: MockRecorder;
const createPort = jest.fn(() => mic);

function Probe() {
  api = useWordTake<string>({ createPort, listenToRoom: false });
  return null;
}

const outcomes: TakeOutcome<string>[] = [];
const check = jest.fn(async (_assetId: string) => 'heard');
const job: TakeJob<string> = {
  owner: { vocabularyItemId: 'item-1' },
  filename: () => 'word.m4a',
  check,
  onOutcome: o => outcomes.push(o),
};

const flush = () => act(async () => void (await new Promise<void>(r => setImmediate(r))));

describe('useWordTake', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    outcomes.length = 0;
    mic = createMockRecorder();
    mockUpload.mockResolvedValue({ assetId: 'asset-1' });
    mockFetchAsset.mockResolvedValue({ id: 'asset-1', status: 'READY', peaks: [0.5], durationMs: 900 });
    mockDelete.mockResolvedValue(undefined);
    act(() => {
      tree = renderer.create(<Probe />);
    });
  });

  afterEach(() => {
    act(() => tree?.unmount());
    jest.useRealTimers();
  });

  it('records, sends the take for its word, checks and deletes it', async () => {
    await act(() => api.begin(job));
    expect(api.phase).toBe('rec');
    await act(() => api.finish());
    expect(mockUpload).toHaveBeenCalledWith(expect.objectContaining({ vocabularyItemId: 'item-1', filename: 'word.m4a' }));
    expect(check).toHaveBeenCalledWith('asset-1');
    expect(outcomes).toEqual([
      { kind: 'checked', take: { path: '/cache/take-1.m4a', totalMs: 900, peaks: [0.5] }, result: 'heard' },
    ]);
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
    expect(api.phase).toBe('idle');
  });

  it('opens no microphone before it is asked to', () => {
    expect(createPort).not.toHaveBeenCalled();
  });

  it('starts one take for two quick presses, and sends it once', async () => {
    await act(async () => {
      await Promise.all([api.begin(job), api.begin(job)]);
    });
    expect(mic.calls.filter(c => c === 'start')).toHaveLength(1);
    await act(async () => {
      await Promise.all([api.finish(), api.finish()]);
    });
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(outcomes).toHaveLength(1);
  });

  it('says the microphone was refused', async () => {
    mic.openResult = 'denied';
    await act(() => api.begin(job));
    expect(outcomes).toEqual([{ kind: 'mic', reason: 'denied' }]);
    expect(api.phase).toBe('idle');
  });

  it('drops a take the phone interrupted', async () => {
    await act(() => api.begin(job));
    act(() => mic.interrupt('hidden'));
    expect(outcomes).toEqual([{ kind: 'interrupted', reason: 'hidden' }]);
    expect(mic.recording).toBe(false);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('loses a take that was not uploaded, and keeps one whose check failed', async () => {
    mockUpload.mockRejectedValueOnce(new Error('network'));
    await act(() => api.begin(job));
    await act(() => api.finish());
    expect(outcomes.pop()).toEqual({ kind: 'lost' });

    check.mockRejectedValueOnce(new Error('503'));
    await act(() => api.begin(job));
    await act(() => api.finish());
    expect(outcomes.pop()).toMatchObject({ kind: 'checkFailed', take: { path: '/cache/take-2.m4a' } });
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
  });

  it('stops recording when the screen goes', async () => {
    await act(() => api.begin(job));
    act(() => tree?.unmount());
    expect(mic.recording).toBe(false);
    expect(mic.calls).toContain('close');
    expect(outcomes).toEqual([]);
  });

  it('does not pay for a check once the screen has gone, and still deletes the take', async () => {
    let uploaded!: (v: { assetId: string }) => void;
    mockUpload.mockReturnValue(new Promise(r => (uploaded = r)));
    await act(() => api.begin(job));
    act(() => void api.finish());
    await flush();
    act(() => tree?.unmount());
    uploaded({ assetId: 'asset-1' });
    await flush();
    expect(check).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
    expect(outcomes).toEqual([]);
  });

  it('asks again soon while the take is being converted', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    mockFetchAsset.mockResolvedValueOnce({ id: 'asset-1', status: 'PROCESSING' });
    await act(() => api.begin(job));
    act(() => void api.finish());
    await flush();
    expect(check).not.toHaveBeenCalled();
    await act(async () => void jest.advanceTimersByTime(250));
    await flush();
    expect(check).toHaveBeenCalledTimes(1);
  });
});
