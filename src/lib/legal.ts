import { apiSettingsStore } from '../store/apiSettingsStore';

/**
 * Versions of the legal texts the learner accepts at registration (plan 97, Р8). They must be
 * the web's (ssz-platform-web `src/lib/legal/versions.ts`): `/terms` and `/privacy` show the
 * version, and auth stores it with the consent as it came. A new text is a new version in both
 * places.
 */
export const TERMS_VERSION = '2026-12-03-draft';
export const PRIVACY_VERSION = '2026-12-03-draft';

/**
 * Where the web client lives, from the API's address. In development the gateway listens on
 * port 80 and the web's dev server on 3000 of the same machine (emulator `10.0.2.2`, a phone on
 * the LAN — the host's address); anywhere else the web is taken to share the API's origin. A
 * value saved in the developer settings wins.
 */
export function webBaseUrl(
  apiBase: string = apiSettingsStore.get('baseUrl'),
  saved: string | undefined = apiSettingsStore.get('webBaseUrl'),
): string {
  if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  const match = /^(https?):\/\/([^/:]+)(?::(\d+))?/.exec(apiBase.trim());
  if (!match) return apiBase.trim().replace(/\/+$/, '');
  const [, scheme, host, port] = match;
  if (scheme === 'http' && (!port || port === '80')) return `http://${host}:3000`;
  return `${scheme}://${host}${port ? `:${port}` : ''}`;
}

/** A page of the web client in the learner's interface language (`/ru/terms`). */
export function webPageUrl(locale: string, page: string, base: string = webBaseUrl()): string {
  return `${base}/${locale}/${page.replace(/^\/+/, '')}`;
}
