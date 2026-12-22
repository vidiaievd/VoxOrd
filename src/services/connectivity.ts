import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { apiClient } from '../api/client';
import { apiSettingsStore } from '../store/apiSettingsStore';

/**
 * Whether the phone can reach our server now (platform plan 91, 1.8-169; offline plan, B8).
 *
 * - `online` — the server answered: our probe of the gateway's `/health`, or any request.
 * - `offline` — no link at all, or the probe found the server out of reach. Screens act on it
 *   before a tap: nothing is sent, a network-only item is shown inactive.
 * - `unknown` — a link is there, but whether the server is on it is not known yet (a cold start,
 *   a link that just came up, a request that just failed). Treated as «try»: a false «offline»
 *   would lock the learner out, so only `offline` ever disables anything.
 *
 * NetInfo gives the link only. Its own reachability is not used: on Android a re-check reported
 * the system's «internet validated» (`true`) for a moment before the probe's real answer, so
 * the state swung to `online` every few seconds on mobile data with no route to the server
 * (live check 20.12). The probe is ours — one place, one verdict.
 */
export type Connectivity = 'online' | 'offline' | 'unknown';

/** What the store reads from NetInfo. */
export interface NetSnapshot {
  isConnected: boolean | null;
}

export interface ConnectivityDeps {
  /** Asks our gateway whether it answers: true on `/health` 200, false on anything else. */
  probe(): Promise<boolean>;
  /** Runs `run` after `ms`; returns a cancel. */
  schedule(run: () => void, ms: number): () => void;
  now?(): number;
  /** Where state changes are told — the console in the app, so logcat shows them. */
  log?(message: string): void;
}

/** Probe again this often while the server is out of reach — how soon the app sees it back. */
export const PROBE_OFFLINE_INTERVAL_MS = 10_000;
/** And this often while it is reachable. */
export const PROBE_ONLINE_INTERVAL_MS = 60_000;
/** Held-back requests ask for a probe at most this often. */
const PROBE_ON_DEMAND_MS = 5_000;

export class ConnectivityStore {
  private state: Connectivity = 'unknown';
  private listeners = new Set<(state: Connectivity) => void>();
  private linkUp: boolean | null = null;
  private probing: Promise<void> | null = null;
  private cancelNext: (() => void) | null = null;
  private lastDemandProbe = -Infinity;

  constructor(private readonly deps: ConnectivityDeps) {}

  getState(): Connectivity {
    return this.state;
  }

  subscribe(listener: (state: Connectivity) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** NetInfo's word on the link. A link that comes up is probed at once. */
  onNet(net: NetSnapshot): void {
    const wasUp = this.linkUp;
    this.linkUp = net.isConnected;
    if (net.isConnected === false) {
      this.cancelProbes();
      this.set('offline');
      return;
    }
    if (wasUp !== true) {
      // Up, or not known yet: what is on it is found out by the probe.
      this.set('unknown');
      void this.probeNow();
    }
  }

  /** A response came from the server, whatever its status: it is reachable. */
  reportReached(): void {
    if (this.state === 'online') return;
    this.deps.log?.('a response came');
    this.set('online');
    this.scheduleNext();
  }

  /**
   * A request got no response (network error, timeout). Not taken as `offline` by itself — one
   * slow request is not a dead network: an `online` state becomes `unknown` and the probe
   * decides. Any other state stays as it is.
   */
  reportUnreached(): void {
    if (this.state !== 'online') return;
    this.set('unknown');
    void this.probeNow();
  }

  /**
   * Whether a request should not be sent now — only in `offline`. A refusal may start a probe
   * (at most every `PROBE_ON_DEMAND_MS`), so a learner's «Retry» finds out soon that the server
   * is back, without waiting for the next scheduled probe.
   */
  holdsBack(): boolean {
    if (this.state !== 'offline') return false;
    const now = this.deps.now?.() ?? Date.now();
    if (this.linkUp !== false && now - this.lastDemandProbe >= PROBE_ON_DEMAND_MS) {
      this.lastDemandProbe = now;
      void this.probeNow();
    }
    return true;
  }

  /**
   * Before a learner's own action that needs the server (sign in, register, a code): an `offline`
   * verdict on a live link is checked again and waited for, so the tap is not refused on a verdict
   * up to 10 s old — the first «Sign in» after Wi-Fi came back failed that way (platform plan 91,
   * 1.8-177). No link at all stays `offline` without a probe.
   */
  async recheck(): Promise<Connectivity> {
    if (this.state === 'offline' && this.linkUp !== false) await this.probeNow();
    return this.state;
  }

  /** The app now talks to another server (developer settings): nothing is known about it yet. */
  serverChanged(): void {
    this.set('unknown');
    void this.probeNow();
  }

  /** Probes now, unless one is running. Its answer decides, and the next probe is scheduled. */
  probeNow(): Promise<void> {
    if (this.probing) return this.probing;
    this.cancelNext?.();
    this.cancelNext = null;
    this.probing = this.deps
      .probe()
      .catch(() => false)
      .then(reached => {
        this.probing = null;
        // The link went down meanwhile: that verdict stands.
        if (this.linkUp === false) return;
        this.set(reached ? 'online' : 'offline');
        this.scheduleNext();
      });
    return this.probing;
  }

  private scheduleNext(): void {
    this.cancelNext?.();
    if (this.linkUp === false) {
      this.cancelNext = null;
      return;
    }
    const ms = this.state === 'online' ? PROBE_ONLINE_INTERVAL_MS : PROBE_OFFLINE_INTERVAL_MS;
    this.cancelNext = this.deps.schedule(() => {
      this.cancelNext = null;
      void this.probeNow();
    }, ms);
  }

  private cancelProbes(): void {
    this.cancelNext?.();
    this.cancelNext = null;
  }

  private set(next: Connectivity): void {
    if (next === this.state) return;
    this.deps.log?.(`${this.state} → ${next}`);
    this.state = next;
    this.listeners.forEach(l => {
      try {
        l(next);
      } catch (e) {
        console.warn('[Connectivity] A listener failed:', e);
      }
    });
  }
}

/** How long the probe waits for `/health`. */
const PROBE_TIMEOUT_MS = 5_000;

async function probeGateway(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiSettingsStore.get('baseUrl')}/health`, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    });
    return response.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const connectivity = new ConnectivityStore({
  probe: probeGateway,
  schedule: (run, ms) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  log: message => console.info(`[Connectivity] ${message}`),
});

let stopListening: (() => void) | null = null;

/**
 * Starts following the network. Called once at app start, after the API settings are loaded:
 * the probe asks the gateway they name, and asks the new one when the address is changed.
 */
export function startConnectivity(): void {
  if (stopListening) return;
  // NetInfo's own probe is not read (see above); it is switched off so it costs nothing.
  NetInfo.configure({ reachabilityShouldRun: () => false });
  apiClient.setReachabilityReporter({
    reached: () => connectivity.reportReached(),
    unreached: () => connectivity.reportUnreached(),
    holdsBack: () => connectivity.holdsBack(),
  });
  const fromNet = (state: NetInfoState) => connectivity.onNet({ isConnected: state.isConnected });
  const unsubscribeNet = NetInfo.addEventListener(fromNet);
  let baseUrl = apiSettingsStore.get('baseUrl');
  const unsubscribeSettings = apiSettingsStore.subscribe(() => {
    const next = apiSettingsStore.get('baseUrl');
    if (next === baseUrl) return;
    baseUrl = next;
    connectivity.serverChanged();
  });
  stopListening = () => {
    apiClient.setReachabilityReporter(null);
    unsubscribeNet();
    unsubscribeSettings();
  };
}
