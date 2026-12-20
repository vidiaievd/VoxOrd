import { ConnectivityStore, PROBE_OFFLINE_INTERVAL_MS, PROBE_ONLINE_INTERVAL_MS } from './connectivity';

/** A store whose probes answer from `answers` and whose timers run by hand. */
function make(answers: boolean[] = []) {
  let now = 0;
  const timers: Array<{ run: () => void; ms: number; cancelled: boolean }> = [];
  const probe = jest.fn(async () => answers.shift() ?? false);
  const store = new ConnectivityStore({
    probe,
    schedule: (run, ms) => {
      const t = { run, ms, cancelled: false };
      timers.push(t);
      return () => {
        t.cancelled = true;
      };
    },
    now: () => now,
  });
  const seen: string[] = [];
  store.subscribe(s => seen.push(s));
  const pending = () => timers.filter(t => !t.cancelled);
  const fire = async () => {
    const t = pending()[0];
    t.cancelled = true;
    t.run();
    await flush();
  };
  const flush = () => new Promise<void>(r => setImmediate(() => r()));
  return { store, probe, seen, pending, fire, flush, setNow: (ms: number) => (now = ms) };
}

describe('ConnectivityStore', () => {
  it('starts unknown', () => {
    expect(make().store.getState()).toBe('unknown');
  });

  it('no link is offline at once, without a probe', () => {
    const { store, probe } = make();
    store.onNet({ isConnected: false });
    expect(store.getState()).toBe('offline');
    expect(probe).not.toHaveBeenCalled();
  });

  it('a link that comes up is unknown until the probe answers', async () => {
    const { store, flush } = make([true]);
    store.onNet({ isConnected: true });
    expect(store.getState()).toBe('unknown');
    await flush();
    expect(store.getState()).toBe('online');
  });

  it('mobile data with no route to the server is offline (1.8-160)', async () => {
    const { store, flush } = make([false]);
    store.onNet({ isConnected: true });
    await flush();
    expect(store.getState()).toBe('offline');
  });

  it('NetInfo events on the same link do not move the verdict (live check 20.12)', async () => {
    const { store, probe, flush, seen } = make([false]);
    store.onNet({ isConnected: true });
    await flush();
    store.onNet({ isConnected: true });
    store.onNet({ isConnected: true });
    await flush();
    expect(store.getState()).toBe('offline');
    expect(probe).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['offline']);
  });

  it('probes every 10 s while offline and every 60 s while online', async () => {
    const { store, pending, fire, flush } = make([false, true]);
    store.onNet({ isConnected: true });
    await flush();
    expect(pending().map(t => t.ms)).toEqual([PROBE_OFFLINE_INTERVAL_MS]);
    await fire();
    expect(store.getState()).toBe('online');
    expect(pending().map(t => t.ms)).toEqual([PROBE_ONLINE_INTERVAL_MS]);
  });

  it('a link that goes down stops the probing', async () => {
    const { store, pending, flush } = make([false]);
    store.onNet({ isConnected: true });
    await flush();
    store.onNet({ isConnected: false });
    expect(pending()).toEqual([]);
    expect(store.getState()).toBe('offline');
  });

  it('a response from the server makes it online, even from offline', async () => {
    const { store, flush } = make([false]);
    store.onNet({ isConnected: true });
    await flush();
    store.reportReached();
    expect(store.getState()).toBe('online');
  });

  it('a failed request turns online into unknown and probes, once', async () => {
    const { store, probe, flush } = make([true, true]);
    store.onNet({ isConnected: true });
    await flush();
    store.reportUnreached();
    expect(store.getState()).toBe('unknown');
    store.reportUnreached();
    await flush();
    expect(probe).toHaveBeenCalledTimes(2);
    expect(store.getState()).toBe('online');
  });

  it('a failed request never makes it offline by itself', () => {
    const { store, probe } = make();
    store.reportUnreached();
    expect(store.getState()).toBe('unknown');
    expect(probe).not.toHaveBeenCalled();
  });

  it('holds requests back only offline, probing at most every 5 s', async () => {
    const { store, probe, flush, setNow } = make([false, false, false]);
    expect(store.holdsBack()).toBe(false);
    store.onNet({ isConnected: true });
    await flush();
    expect(store.holdsBack()).toBe(true);
    await flush();
    setNow(1_000);
    store.holdsBack();
    await flush();
    expect(probe).toHaveBeenCalledTimes(2);
    setNow(6_000);
    store.holdsBack();
    await flush();
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it('recheck probes an offline verdict on a live link and waits for it (1.8-177)', async () => {
    const { store, probe, flush } = make([false, true]);
    store.onNet({ isConnected: true });
    await flush();
    expect(store.getState()).toBe('offline');
    await expect(store.recheck()).resolves.toBe('online');
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('recheck does not probe without a link, nor when not offline', async () => {
    const down = make();
    down.store.onNet({ isConnected: false });
    await expect(down.store.recheck()).resolves.toBe('offline');
    expect(down.probe).not.toHaveBeenCalled();

    const up = make([true]);
    up.store.onNet({ isConnected: true });
    await up.flush();
    await expect(up.store.recheck()).resolves.toBe('online');
    expect(up.probe).toHaveBeenCalledTimes(1);
  });

  it('another server is unknown until probed', async () => {
    const { store, flush } = make([true, false]);
    store.onNet({ isConnected: true });
    await flush();
    store.serverChanged();
    expect(store.getState()).toBe('unknown');
    await flush();
    expect(store.getState()).toBe('offline');
  });
});
