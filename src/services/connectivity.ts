import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { apiClient } from '../api/client';
import { apiSettingsStore } from '../store/apiSettingsStore';

/**
 * Whether the phone can reach our server now (platform plan 91, 1.8-169; offline plan).
 *
 * - `online` — the server answered: a probe of the gateway's `/health` or any request.
 * - `offline` — no network at all, or the probe found the server out of reach. Screens act on
 *   it before a tap: nothing is sent, a network-only item is shown inactive.
 * - `unknown` — a network is there, but whether the server is on it is not known yet (a cold
 *   start, a request that just failed). Treated as «try»: a false «offline» would lock the
 *   learner out, so only `offline` ever disables anything.
 *
 * `isConnected` alone is not enough: mobile data without a route to the server, a Wi-Fi behind
 * a login page — the link is up and every request waits for its timeout (1.8-160). The probe
 * asks our own gateway, not a public address, so a server that is down reads as `offline` too.
 */
export type Connectivity = 'online' | 'offline' | 'unknown';

/** What the store reads from NetInfo. */
export interface NetSnapshot {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}

export interface ConnectivityDeps {
  /** Asks NetInfo to probe again — after a request failed while the state said `online`. */
  refreshNet(): void;
  now?(): number;
}

/** Held-back requests ask for a fresh probe at most this often. */
const PROBE_ON_DEMAND_MS = 5_000;

export class ConnectivityStore {
  private state: Connectivity = 'unknown';
  private lastDemandProbe = -Infinity;
  private lastNet: NetSnapshot | null = null;
  private listeners = new Set<(state: Connectivity) => void>();

  constructor(private readonly deps: ConnectivityDeps) {}

  getState(): Connectivity {
    return this.state;
  }

  subscribe(listener: (state: Connectivity) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** NetInfo's latest word on the link and on the probe of the gateway. */
  onNet(net: NetSnapshot): void {
    const linkWasUp = this.lastNet?.isConnected === true;
    this.lastNet = net;
    if (net.isConnected === false || net.isInternetReachable === false) this.set('offline');
    else if (net.isInternetReachable === true) this.set('online');
    // Reachability not known yet. On a link that just came up nothing is known; on the same
    // link it is a probe being run again (`NetInfo.refresh`, which reports `null` first) — the
    // last verdict stands until the probe answers, else every re-probe would let requests out
    // for its whole duration (live check 20.12, 1.8-169).
    else if (!linkWasUp || this.state === 'unknown') this.set('unknown');
  }

  /** A response came from the server, whatever its status: it is reachable. */
  reportReached(): void {
    this.set('online');
  }

  /**
   * A request got no response (network error, timeout). Not taken as `offline` by itself — one
   * slow request is not a dead network: an `online` state becomes `unknown` and the probe runs
   * again to decide. An `offline` state stays as it is.
   */
  reportUnreached(): void {
    if (this.state !== 'online') return;
    this.set('unknown');
    this.deps.refreshNet();
  }

  /**
   * Whether a request should not be sent now — only in `offline`. Each refusal may ask NetInfo
   * to probe again (at most every `PROBE_ON_DEMAND_MS`), so a learner's «Retry» finds out soon
   * that the server is back, without waiting for the probe's own interval.
   */
  holdsBack(): boolean {
    if (this.state !== 'offline') return false;
    const now = this.deps.now?.() ?? Date.now();
    if (now - this.lastDemandProbe >= PROBE_ON_DEMAND_MS) {
      this.lastDemandProbe = now;
      this.deps.refreshNet();
    }
    return true;
  }

  /** The app now talks to another server (developer settings): nothing is known about it yet. */
  serverChanged(): void {
    this.set('unknown');
    this.deps.refreshNet();
  }

  private set(next: Connectivity): void {
    if (next === this.state) return;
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

/** How long the probe waits for `/health`, and how often it repeats. */
const PROBE_REQUEST_TIMEOUT_MS = 5_000;
/** Repeat while the server is out of reach — how soon the app notices it is back. */
const PROBE_SHORT_INTERVAL_MS = 10_000;
/** Repeat while it is reachable. */
const PROBE_LONG_INTERVAL_MS = 60_000;

export const connectivity = new ConnectivityStore({
  refreshNet: () => {
    NetInfo.refresh().catch(e => console.warn('[Connectivity] Refresh failed:', e));
  },
});

function configureProbe(): void {
  NetInfo.configure({
    reachabilityUrl: `${apiSettingsStore.get('baseUrl')}/health`,
    reachabilityTest: async response => response.status === 200,
    reachabilityRequestTimeout: PROBE_REQUEST_TIMEOUT_MS,
    reachabilityShortTimeout: PROBE_SHORT_INTERVAL_MS,
    reachabilityLongTimeout: PROBE_LONG_INTERVAL_MS,
    // The native check asks Android whether the internet is reachable, not our server.
    useNativeReachability: false,
  });
}

let stopListening: (() => void) | null = null;

/**
 * Starts following the network. Called once at app start, after the API settings are loaded:
 * the probe asks the gateway they name, and asks the new one when the address is changed.
 */
export function startConnectivity(): void {
  if (stopListening) return;
  configureProbe();
  apiClient.setReachabilityReporter({
    reached: () => connectivity.reportReached(),
    unreached: () => connectivity.reportUnreached(),
    holdsBack: () => connectivity.holdsBack(),
  });
  const fromNet = (state: NetInfoState) =>
    connectivity.onNet({ isConnected: state.isConnected, isInternetReachable: state.isInternetReachable });
  const unsubscribeNet = NetInfo.addEventListener(fromNet);
  const unsubscribeSettings = apiSettingsStore.subscribe(() => {
    configureProbe();
    connectivity.serverChanged();
  });
  stopListening = () => {
    apiClient.setReachabilityReporter(null);
    unsubscribeNet();
    unsubscribeSettings();
  };
}
