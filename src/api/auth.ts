import { apiClient, ApiError } from './client';
import { decodeJwtPayload, isTokenExpired } from './jwt';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken, BiometricLockedError } from './tokenStorage';
import { clearSessionUser, loadSessionUser, saveSessionUser } from './sessionUser';
import { authStore, AuthUser } from '../store/authStore';
import type { AuthTokensResponse } from './types';
import { PRIVACY_VERSION, TERMS_VERSION } from '../lib/legal';

const LOGIN_PATH = '/api/v1/auth/login';
const REFRESH_PATH = '/api/v1/auth/refresh';
const LOGOUT_PATH = '/api/v1/auth/logout';
const REGISTER_PATH = '/api/v1/auth/register';
const VERIFY_CODE_PATH = '/api/v1/auth/email/verify/code';
const RESEND_PATH = '/api/v1/auth/email/verify/resend';

/** Languages auth writes its letters in (plan 97, Р9); any other is dropped by the server. */
const LETTER_LOCALES = ['uk', 'ru', 'nb', 'en'];

/**
 * Why a code did not open the session (plan 97, §3). `invalid` — a wrong code, `attemptsLeft`
 * tries left; `expired` — none left, too old or never sent: a new letter is needed;
 * `unavailable` — the code store is down (the link in the letter still works); `signIn` — the
 * address is confirmed already (or sits behind 2FA): sign in with the password.
 */
export type VerifyCodeRefusal =
  | { kind: 'invalid'; attemptsLeft: number }
  | { kind: 'expired' }
  | { kind: 'unavailable' }
  | { kind: 'signIn' };

export class VerifyCodeError extends Error {
  constructor(readonly refusal: VerifyCodeRefusal) {
    super(`VERIFY_CODE_${refusal.kind.toUpperCase()}`);
    this.name = 'VerifyCodeError';
  }
}

/** A refusal of `email/verify/code` in words the screen can branch on; null — not one of them. */
export function verifyCodeRefusal(e: unknown): VerifyCodeRefusal | null {
  if (!(e instanceof ApiError)) return null;
  switch (e.code) {
    case 'VERIFICATION_CODE_INVALID': {
      const left = (e.body as { attemptsLeft?: unknown } | null)?.attemptsLeft;
      const attemptsLeft = typeof left === 'number' ? left : 0;
      return attemptsLeft > 0 ? { kind: 'invalid', attemptsLeft } : { kind: 'expired' };
    }
    case 'VERIFICATION_CODE_EXPIRED':
      return { kind: 'expired' };
    case 'VERIFICATION_CODE_UNAVAILABLE':
      return { kind: 'unavailable' };
    case 'EMAIL_ALREADY_VERIFIED':
    case 'SIGN_IN_REQUIRED':
      return { kind: 'signIn' };
    default:
      return null;
  }
}

/**
 * Thrown when the account has 2FA enabled. The login endpoint answers with an
 * MFA challenge instead of tokens, and completing that challenge
 * (`POST /api/v1/auth/mfa/challenge`) is out of scope for the mobile client —
 * see Risk 2 in docs/plans/course-integration-plan.md.
 */
export class MfaNotSupportedError extends Error {
  constructor() {
    super('MFA_NOT_SUPPORTED');
    this.name = 'MfaNotSupportedError';
  }
}

type LoginResponse = AuthTokensResponse | { mfaRequired: true; challenge: unknown };

/**
 * How a refresh ended. `unreachable` — the server was not reached, or answered as a server
 * that is down (5xx, 429) rather than one that looked at the token: the session is kept and
 * the app carries on without it. `failed` — no token, a token the server refused, or one
 * locked behind the fingerprint: there is no session to carry on with.
 */
type RefreshOutcome = 'refreshed' | 'unreachable' | 'failed';

/**
 * Whether a refresh error says nothing about the token. A gateway answering 502 while the
 * auth service starts must not cost the learner their session.
 */
function isUnreachable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  return e.retriable || e.status === 429 || (e.status !== null && e.status >= 500);
}

function isMfaChallenge(res: LoginResponse): res is { mfaRequired: true; challenge: unknown } {
  return (res as { mfaRequired?: boolean }).mfaRequired === true;
}

/**
 * What a session asks of the learner's data on the phone (`services/accountData`, platform plan
 * 91, 1.8-167): open the account's own before the app shows them anything, delete it when they
 * sign out. `stored` — the session the phone kept; `signIn` — one just opened with a password or
 * a code.
 */
export interface AccountDataPort {
  activate(userId: string, reason: 'stored' | 'signIn'): Promise<void>;
  erase(userId: string): Promise<void>;
}

const NO_ACCOUNT_DATA: AccountDataPort = {
  activate: async () => undefined,
  erase: async () => undefined,
};

function toAuthUser(accessToken: string): AuthUser | null {
  const payload = decodeJwtPayload(accessToken);
  if (!payload) return null;
  return { id: payload.sub, email: payload.email, roles: payload.roles };
}

class AuthService {
  /** Access token is memory-only by design; never written to storage. */
  private accessToken: string | null = null;

  /**
   * Single-flight guard. Concurrent 401s must trigger exactly one refresh
   * request — otherwise parallel screen loads would each burn a refresh token
   * and race each other into a signed-out state.
   */
  private refreshInFlight: Promise<RefreshOutcome> | null = null;

  private accountData: AccountDataPort = NO_ACCOUNT_DATA;

  getAccessToken(): string | null {
    return this.accessToken;
  }

  /** The learner's data on the phone, opened and erased with the session. Set before `restore()`. */
  setAccountData(port: AccountDataPort): void {
    this.accountData = port;
  }

  /** Wires this service into the API client. Call once at app start-up. */
  install(): void {
    apiClient.setAuthHeaderProvider(() => this.accessToken);
    apiClient.setUnauthorizedHandler(() => this.handleUnauthorized());
    apiClient.setAuthReadiness(() => this.beforeRequest());
  }

  /**
   * Signs in with a password. `deletionCancelled` tells the caller this sign-in withdrew a
   * pending account deletion, so the learner can be told so (plan 91, 1.8-54).
   */
  async login(email: string, password: string): Promise<{ deletionCancelled: boolean }> {
    // `mobile` buys the phone's session lifetime (ssz-platform ADR-012) — a student's month,
    // so weeks of offline practice end with a sync, not a password prompt.
    const res = await apiClient.post<LoginResponse>(
      LOGIN_PATH,
      { email, password, clientType: 'mobile' },
      { skipAuth: true },
    );

    if (isMfaChallenge(res)) {
      throw new MfaNotSupportedError();
    }

    await this.applyTokens(res, 'signIn');
    return { deletionCancelled: res.deletionCancelled === true };
  }

  /**
   * Creates a learner's account (plan 97, step 14). The app registers students only; the consent
   * carries the versions of the texts the learner saw (`lib/legal`), and the interface language
   * goes along so the letters come in it. No session: the address is confirmed first, by the
   * code from the letter (`verifyEmailCode`).
   */
  async register(input: { email: string; password: string; locale: string }): Promise<void> {
    await apiClient.post(
      REGISTER_PATH,
      {
        email: input.email,
        password: input.password,
        role: 'student',
        clientType: 'mobile',
        ...(LETTER_LOCALES.includes(input.locale) ? { locale: input.locale } : {}),
        consent: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION },
        ageConfirmed: true,
      },
      { skipAuth: true },
    );
  }

  /**
   * Confirms the address with the six-digit code and opens a mobile session (plan 97, step 15).
   * A refusal the screen words comes as `VerifyCodeError`; anything else as it was thrown.
   */
  async verifyEmailCode(email: string, code: string): Promise<void> {
    let tokens: AuthTokensResponse;
    try {
      tokens = await apiClient.post<AuthTokensResponse>(
        VERIFY_CODE_PATH,
        { email, code, clientType: 'mobile' },
        { skipAuth: true },
      );
    } catch (e) {
      const refusal = verifyCodeRefusal(e);
      throw refusal ? new VerifyCodeError(refusal) : e;
    }
    await this.applyTokens(tokens, 'signIn');
  }

  /**
   * Asks for a new letter — a new code and link. The server answers the same whatever the
   * address, and sends nothing within a minute of the last letter.
   */
  async resendVerification(email: string): Promise<void> {
    await apiClient.post(RESEND_PATH, { email, clientType: 'mobile' }, { skipAuth: true });
  }

  /**
   * Cold-start session restore. With a stored session whose user is known the app opens at
   * once, offline, and the refresh confirms it in the background — a phone without a route to
   * the server would otherwise sit on a spinner until the request timed out. Resolves once the
   * refresh has settled.
   */
  async restore(): Promise<void> {
    authStore.setRestoring();

    let refreshToken: string | null;
    try {
      refreshToken = await loadRefreshToken();
    } catch (e) {
      if (e instanceof BiometricLockedError) {
        authStore.setLocked();
        return;
      }
      throw e;
    }
    if (!refreshToken) {
      authStore.setSignedOut();
      return;
    }

    const storedUser = await loadSessionUser();
    if (storedUser) {
      await this.accountData.activate(storedUser.id, 'stored');
      authStore.setSignedIn(storedUser, true);
    }

    const outcome = await this.refresh();
    if (outcome === 'unreachable') {
      // performRefresh() kept the token: the server is out of reach, not the session gone.
      await this.continueOffline();
    } else if (outcome === 'failed') {
      // performRefresh() already dropped a token the server refused.
      this.endSessionByServer();
    }
  }

  /**
   * The connection may be back — the network came up, the app came to the foreground. Working
   * offline, try the server again: a refresh that gets through clears the flag; one refused
   * signs out; one that still cannot reach the server changes nothing. A session waiting on
   * the sign-in screen for the connection is restored. Anything else is left alone.
   */
  async reconnect(): Promise<void> {
    const { status, offline } = authStore.getState();
    if (!offline) return;
    if (status === 'signedOut') {
      await this.restore();
      return;
    }
    if (status !== 'signedIn') return;

    const outcome = await this.refresh();
    if (outcome === 'failed') this.endSessionByServer();
  }

  /**
   * Give up a session locked behind the fingerprint and sign in with the password instead —
   * the way out for a finger that is not accepted, or a device whose biometrics changed.
   */
  async forgetLockedSession(): Promise<void> {
    await this.forgetStoredSession();
    this.clearSession();
  }

  /**
   * The learner's own sign-out: the server's session ends, and the learner's data goes from the
   * phone (OQ-167 (а′)) — work not sent yet stays, waiting for their next sign-in.
   */
  async logout(): Promise<void> {
    const { user } = authStore.getState();
    try {
      // Best-effort server-side revocation — a failure here (offline, expired
      // access token) must still clear the local session.
      await apiClient.post(LOGOUT_PATH);
    } catch (e) {
      console.warn('[Auth] Logout request failed, clearing local session anyway:', e);
    }
    await this.forgetStoredSession();
    // Off the learner's screens first, then their files: nothing is reading them by then.
    this.clearSession();
    if (user) {
      try {
        await this.accountData.erase(user.id);
      } catch (e) {
        console.warn('[Auth] Failed to erase the learner\'s data from the phone:', e);
      }
    }
  }

  /** Refreshes tokens, collapsing concurrent callers onto one request. */
  async refreshTokens(): Promise<boolean> {
    return (await this.refresh()) === 'refreshed';
  }

  private refresh(): Promise<RefreshOutcome> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.performRefresh().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  /**
   * Invoked by the API client on a 401. Returns true to retry the request. A refresh that
   * did not reach the server leaves the learner in the app, working from the device —
   * signing out over a dropped connection is what kept the app shut without one.
   */
  private async handleUnauthorized(): Promise<boolean> {
    const outcome = await this.refresh();
    if (outcome === 'refreshed') return true;
    if (outcome === 'unreachable') {
      await this.continueOffline();
    } else {
      this.endSessionByServer();
    }
    return false;
  }

  /**
   * Awaited by the API client before an authenticated request reads the token (platform plan 91,
   * 1.8-88). A refresh already running is waited for — at a cold start the screens open from the
   * stored session while `restore()` refreshes, and every read sent meanwhile carried no token. A
   * token within a minute of its expiry (the app back from the background) is renewed first, by
   * the same single-flight refresh and with the same outcomes as a 401.
   */
  private async beforeRequest(): Promise<void> {
    if (this.refreshInFlight) {
      await this.refreshInFlight;
      return;
    }
    if (this.accessToken && isTokenExpired(decodeJwtPayload(this.accessToken), 60)) {
      await this.handleUnauthorized();
    }
  }

  /** Never throws — every failure is an outcome so callers can branch simply. */
  private async performRefresh(): Promise<RefreshOutcome> {
    let refreshToken: string | null;
    try {
      refreshToken = await loadRefreshToken();
    } catch {
      // Locked behind the fingerprint: no refresh now; restore() is what offers the unlock.
      return 'failed';
    }
    if (!refreshToken) return 'failed';

    let tokens: AuthTokensResponse;
    try {
      tokens = await apiClient.post<AuthTokensResponse>(
        REFRESH_PATH,
        { refreshToken },
        { skipAuth: true },
      );
    } catch (e) {
      if (isUnreachable(e)) {
        // No answer about the token — keep it in storage so a later attempt (or the next
        // cold start) can still restore the session.
        console.warn('[Auth] Refresh failed (server unreachable):', (e as Error).message);
        return 'unreachable';
      }
      // The server rejected this token; it will never work again. Drop it so
      // we stop replaying a doomed refresh on every start-up.
      console.warn('[Auth] Refresh rejected, discarding stored token:', e);
      await this.forgetStoredSession();
      return 'failed';
    }
    // Outside the try: a failure to open the learner's data on the phone says nothing about the
    // token, and must not cost them the session.
    return (await this.applyTokens(tokens, 'stored')) ? 'refreshed' : 'failed';
  }

  /** True when the tokens gave a session; false when the access token was unusable. */
  private async applyTokens(
    tokens: AuthTokensResponse,
    reason: 'stored' | 'signIn',
  ): Promise<boolean> {
    this.accessToken = tokens.accessToken;
    await saveRefreshToken(tokens.refreshToken);

    const user = toAuthUser(tokens.accessToken);
    if (user) {
      await saveSessionUser(user);
      await this.accountData.activate(user.id, reason);
      authStore.setSignedIn(user);
      return true;
    }
    // A token we cannot even decode is unusable — fail closed rather than
    // pretending to be signed in with an unknown identity.
    console.warn('[Auth] Access token could not be decoded');
    await this.forgetStoredSession();
    this.endSessionByServer();
    return false;
  }

  /**
   * The server is out of reach and the session stored: carry on as the user of the last
   * sign-in, without an access token. A session stored by a build that did not keep its user
   * has no one to carry on as — that one waits on the sign-in screen for the connection.
   */
  private async continueOffline(): Promise<void> {
    const user = await loadSessionUser();
    this.accessToken = null;
    if (user) {
      await this.accountData.activate(user.id, 'stored');
      authStore.setSignedIn(user, true);
    } else {
      authStore.setSignedOut(true);
    }
  }

  /** Drops the stored session: the refresh token and whose it was. */
  private async forgetStoredSession(): Promise<void> {
    await Promise.all([clearRefreshToken(), clearSessionUser()]);
  }

  /** Drops the in-memory session only; storage is handled by the caller. */
  private clearSession(): void {
    this.accessToken = null;
    authStore.setSignedOut();
  }

  /**
   * As `clearSession`, for a session the server ended rather than the learner: remembers whose
   * it was, so the sign-in screen can tell them that their unsent answers wait for them (OQ-52).
   * A session already gone (a second 401 racing the first) stays as the first one left it.
   */
  private endSessionByServer(): void {
    const { status, user, endedSession } = authStore.getState();
    this.accessToken = null;
    authStore.setSignedOut(false, status === 'signedIn' ? user : endedSession);
  }
}

export const authService = new AuthService();
