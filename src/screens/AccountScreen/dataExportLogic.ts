import type { DataExport, MyDataExport } from '../../api/dataExport';

/**
 * What the «My data» group shows (ssz-platform plan 96, step 19), from the service's answer:
 * - `collecting` — «preparing…» while the archive is put together (polled);
 * - `ready` — a link to the archive while it lives;
 * - `waitUntil` — the date of the next request in place of the button (sooner: support);
 * - `canRequest` — the button; `lastFailed` says the previous attempt broke (asking again is free).
 */
export interface DataExportView {
  collecting: boolean;
  ready: DataExport | null;
  waitUntil: string | null;
  canRequest: boolean;
  lastFailed: boolean;
}

export function isCollecting(item: DataExport | null | undefined): boolean {
  return item?.status === 'pending' || item?.status === 'collecting';
}

export function dataExportView(
  state: MyDataExport,
  now: number,
  /** From a 429 the learner just met — newer than the last read. */
  refusedUntil: string | null = null,
): DataExportView {
  const latest = state.latest;
  const next = refusedUntil ?? state.nextAllowedAt;
  const waitUntil = next !== null && Date.parse(next) > now ? next : null;
  const collecting = isCollecting(latest);
  const ready =
    latest?.status === 'ready' && (latest.expiresAt === null || Date.parse(latest.expiresAt) > now)
      ? latest
      : null;
  return {
    collecting,
    ready: collecting ? null : ready,
    waitUntil: collecting ? null : waitUntil,
    canRequest: !collecting && waitUntil === null,
    lastFailed: latest?.status === 'failed' && waitUntil === null,
  };
}

/** «12 December 2026» in the UI language; the ISO day if the platform cannot format it. */
export function longDate(iso: string, language: string): string {
  try {
    return new Date(iso).toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}
