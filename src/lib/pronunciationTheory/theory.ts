import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import index from './theoryIndex.json';

/* ─────────────────────────────────────────────────────────────────────────
 * The pronunciation theory pages (platform plan 91-pronunciation, phase 9, step 4 / T3) — the web's
 * `features/pronunciation-theory/theory.ts` on the phone.
 *
 * The pages are the web's build, copied into the app's assets by `npm run theory:sync`; their
 * `index.json` (tabs, names, which tab explains which sound) is read from `theoryIndex.json`, never
 * kept as a second copy. A new build is a new version folder, so a stale page can never be shown
 * beside a new index.
 * ────────────────────────────────────────────────────────────────────── */

interface TheoryIndex {
  version: string;
  locales: string[];
  tabs: string[];
  names: Record<string, { title: string; tabs: Record<string, string> }>;
  atomTabs: Record<string, string>;
}

const theory = index as TheoryIndex;

export type TheoryTab = string;

export const THEORY_VERSION = theory.version;
export const THEORY_TABS: readonly string[] = theory.tabs;

/** The page of the app's language; a language the theory is not written in reads the English one. */
export function theoryLocale(appLocale: string): string {
  return theory.locales.includes(appLocale) ? appLocale : 'en';
}

export function theoryNames(appLocale: string): { title: string; tabs: Record<string, string> } {
  return theory.names[theoryLocale(appLocale)]!;
}

/** The tab that explains a sound atom (`nb:kj` → `konsonanter`); null for a sound the theory does not name. */
export function tabOfAtom(atomId: string | null | undefined): TheoryTab | null {
  if (atomId === null || atomId === undefined) return null;
  return theory.atomTabs[atomId] ?? null;
}

/** The theory is of Norwegian (bokmål): courses in `nb` (and the older `no`) get it. */
export function teachesTheory(language: string | null | undefined): boolean {
  return language === 'nb' || language === 'no';
}

export function isTheoryTab(value: string): boolean {
  return theory.tabs.includes(value);
}

/** The tab a page's hash names (`#tonemer`); null for anything else. */
export function tabOfHash(hash: string): TheoryTab | null {
  const id = hash.replace(/^#/, '');
  return isTheoryTab(id) ? id : null;
}

/** What to open: a sound (its tab), or an explicit tab, which wins. */
export interface TheoryTarget {
  atomId?: string;
  tab?: TheoryTab;
  /** Offer the atom's sound card beside the theory (a sound tile opened it, not the card itself). */
  withCard?: boolean;
}

/** Asked tab, else the atom's, else where the learner left the theory last, else the first. */
export function startTab(target: TheoryTarget, last: TheoryTab | null): TheoryTab {
  return target.tab ?? tabOfAtom(target.atomId) ?? last ?? theory.tabs[0]!;
}

/** The page in the assets, in the app's theme, opened on a tab (`#vokaler`). */
export function theoryUri({ locale, dark, tab }: { locale: string; dark: boolean; tab: TheoryTab }): string {
  return `file:///android_asset/pronunciation-theory/${THEORY_VERSION}/${theoryLocale(locale)}.html?theme=${
    dark ? 'dark' : 'light'
  }#${tab}`;
}

/**
 * Sent from the page to the app whenever its hash changes, so the app learns the tab the learner is
 * on without reading the page: `{"tab":"tonemer"}`. Injected before the page's own scripts run.
 */
export const REPORT_TAB_SCRIPT = `
(function () {
  function report() {
    window.ReactNativeWebView.postMessage(JSON.stringify({ tab: location.hash.replace(/^#/, '') }));
  }
  window.addEventListener('hashchange', report);
  report();
})();
true;
`;

/** The tab a page message names, or null. */
export function tabOfMessage(data: string): TheoryTab | null {
  try {
    const parsed = JSON.parse(data) as { tab?: unknown };
    return typeof parsed.tab === 'string' && isTheoryTab(parsed.tab) ? parsed.tab : null;
  } catch {
    return null;
  }
}

const storage = createAsyncStorage('voxord_pronunciation');
const LAST_TAB_KEY = 'theoryTab';

/** The tab the learner left the theory on, so «Theory» without a sound reopens where they were. */
export async function readLastTab(): Promise<TheoryTab | null> {
  try {
    const v = await storage.getItem(LAST_TAB_KEY);
    return v !== null && isTheoryTab(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberTab(tab: TheoryTab): void {
  storage.setItem(LAST_TAB_KEY, tab).catch(() => {
    // Not kept: the theory opens on its first tab next time.
  });
}
