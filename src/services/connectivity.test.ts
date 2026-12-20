import { ConnectivityStore } from './connectivity';

function make() {
  const refreshNet = jest.fn();
  const store = new ConnectivityStore({ refreshNet });
  const seen: string[] = [];
  store.subscribe(s => seen.push(s));
  return { store, refreshNet, seen };
}

describe('ConnectivityStore', () => {
  it('starts unknown', () => {
    expect(make().store.getState()).toBe('unknown');
  });

  it('reads NetInfo: no link or a failed probe is offline, a passed probe online, else unknown', () => {
    const { store } = make();
    store.onNet({ isConnected: false, isInternetReachable: null });
    expect(store.getState()).toBe('offline');
    store.onNet({ isConnected: true, isInternetReachable: null });
    expect(store.getState()).toBe('unknown');
    store.onNet({ isConnected: true, isInternetReachable: true });
    expect(store.getState()).toBe('online');
    // Mobile data up, the gateway out of reach (1.8-160).
    store.onNet({ isConnected: true, isInternetReachable: false });
    expect(store.getState()).toBe('offline');
  });

  it('a response from the server makes it online, even from offline', () => {
    const { store } = make();
    store.onNet({ isConnected: true, isInternetReachable: false });
    store.reportReached();
    expect(store.getState()).toBe('online');
  });

  it('a failed request turns online into unknown and probes again, once', () => {
    const { store, refreshNet } = make();
    store.reportReached();
    store.reportUnreached();
    expect(store.getState()).toBe('unknown');
    store.reportUnreached();
    expect(refreshNet).toHaveBeenCalledTimes(1);
  });

  it('a failed request never makes it offline by itself', () => {
    const { store, refreshNet } = make();
    store.reportUnreached();
    expect(store.getState()).toBe('unknown');
    store.onNet({ isConnected: false, isInternetReachable: null });
    store.reportUnreached();
    expect(store.getState()).toBe('offline');
    expect(refreshNet).not.toHaveBeenCalled();
  });

  it('tells listeners only of changes', () => {
    const { store, seen } = make();
    store.reportReached();
    store.reportReached();
    store.onNet({ isConnected: true, isInternetReachable: true });
    store.onNet({ isConnected: false, isInternetReachable: false });
    expect(seen).toEqual(['online', 'offline']);
  });

  it('another server is unknown until probed', () => {
    const { store, refreshNet } = make();
    store.reportReached();
    store.serverChanged();
    expect(store.getState()).toBe('unknown');
    expect(refreshNet).toHaveBeenCalledTimes(1);
  });

  it('holds requests back only offline, asking for a probe at most every 5 s', () => {
    let now = 0;
    const refreshNet = jest.fn();
    const store = new ConnectivityStore({ refreshNet, now: () => now });
    expect(store.holdsBack()).toBe(false);
    store.reportReached();
    expect(store.holdsBack()).toBe(false);
    store.onNet({ isConnected: false, isInternetReachable: null });
    expect(store.holdsBack()).toBe(true);
    now = 1_000;
    expect(store.holdsBack()).toBe(true);
    expect(refreshNet).toHaveBeenCalledTimes(1);
    now = 6_000;
    store.holdsBack();
    expect(refreshNet).toHaveBeenCalledTimes(2);
  });

  it('a probe run again on the same link keeps the last verdict until it answers', () => {
    const { store } = make();
    store.onNet({ isConnected: true, isInternetReachable: false });
    store.onNet({ isConnected: true, isInternetReachable: null });
    expect(store.getState()).toBe('offline');
    store.onNet({ isConnected: true, isInternetReachable: true });
    store.onNet({ isConnected: true, isInternetReachable: null });
    expect(store.getState()).toBe('online');
  });

  it('a link that just came up is unknown until probed', () => {
    const { store } = make();
    store.onNet({ isConnected: false, isInternetReachable: false });
    store.onNet({ isConnected: true, isInternetReachable: null });
    expect(store.getState()).toBe('unknown');
  });
});
