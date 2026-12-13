import React from 'react';
import { AppState } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useDraftAutosave } from './useDraftAutosave';

/** Unfinished work goes onto the attempt after a pause and on the way out (plan 91, 1.8-84). */

let appStateListener: ((s: string) => void) | null = null;
const save = jest.fn();

function Harness(p: { draft: unknown; enabled?: boolean; initial?: unknown }) {
  useDraftAutosave(p.draft, save, { enabled: p.enabled ?? true, initial: p.initial, quietMs: 2000 });
  return null;
}

beforeEach(() => {
  jest.useFakeTimers();
  save.mockReset();
  save.mockResolvedValue(undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
    appStateListener = fn;
    return { remove: () => (appStateListener = null) };
  }) as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function mount(draft: unknown, extra: { enabled?: boolean; initial?: unknown } = {}) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<Harness draft={draft} {...extra} />);
  });
  return {
    update: (next: unknown, more: { enabled?: boolean } = {}) =>
      act(() => r.update(<Harness draft={next} {...extra} {...more} />)),
    unmount: () => act(() => r.unmount()),
  };
}

describe('useDraftAutosave', () => {
  it('sends once the typing has stopped for the pause, the last text only', () => {
    const h = mount({ text: 'H' });
    h.update({ text: 'He' });
    act(() => jest.advanceTimersByTime(1500));
    h.update({ text: 'Hei' });
    act(() => jest.advanceTimersByTime(1999));
    expect(save).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ text: 'Hei' });
  });

  it('sends at once when the app goes to the background', () => {
    mount({ text: 'Hei' });
    act(() => appStateListener?.('background'));
    expect(save).toHaveBeenCalledWith({ text: 'Hei' });
    act(() => jest.advanceTimersByTime(5000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('sends on unmount what the pause has not sent yet', () => {
    const h = mount({ text: 'Hei' });
    h.unmount();
    expect(save).toHaveBeenCalledWith({ text: 'Hei' });
  });

  it('sends nothing for nothing typed — no attempt is opened for a look', () => {
    const h = mount(null);
    act(() => jest.advanceTimersByTime(5000));
    act(() => appStateListener?.('background'));
    h.unmount();
    expect(save).not.toHaveBeenCalled();
  });

  it('does not send back the draft it was restored from', () => {
    const h = mount({ text: 'Gammel' }, { initial: { text: 'Gammel' } });
    act(() => jest.advanceTimersByTime(5000));
    h.unmount();
    expect(save).not.toHaveBeenCalled();
  });

  it('drops a pending save once the work is being handed in', () => {
    const h = mount({ text: 'Hei' });
    h.update({ text: 'Hei' }, { enabled: false });
    act(() => jest.advanceTimersByTime(5000));
    h.unmount();
    expect(save).not.toHaveBeenCalled();
  });

  it('tries the same text again after a failed save', async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    mount({ text: 'Hei' });
    act(() => jest.advanceTimersByTime(2000));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => appStateListener?.('background'));
    expect(save).toHaveBeenCalledTimes(2);
  });
});
