import { ApiError, apiClient } from './client';
import { isRecord, isString, stringOrNull } from './guards';

/* ─────────────────────────────────────────────────────────────────────────
 * «Download my data» (ssz-platform plan 96, step 19; GDPR art. 15 / 20).
 * operations-service `me/data-export`: one request per 30 days, collected in the background,
 * the archive lives 7 days. The phone opens a one-hour storage link in the browser.
 * ────────────────────────────────────────────────────────────────────── */

export type DataExportStatus = 'pending' | 'collecting' | 'ready' | 'failed' | 'expired';

export interface DataExport {
  id: string;
  status: DataExportStatus;
  /** When the archive stops working (7 days after it was made), ISO 8601. */
  expiresAt: string | null;
  sizeBytes: number | null;
}

export interface MyDataExport {
  /** The newest request; null before the first. */
  latest: DataExport | null;
  /** When a new request is allowed; null = now. */
  nextAllowedAt: string | null;
}

const STATUSES: readonly DataExportStatus[] = ['pending', 'collecting', 'ready', 'failed', 'expired'];

export function parseDataExport(raw: unknown): DataExport | null {
  if (!isRecord(raw) || !isString(raw.id)) return null;
  const status = STATUSES.find((s) => s === raw.status);
  if (!status) return null;
  return {
    id: raw.id,
    status,
    expiresAt: stringOrNull(raw.expiresAt),
    sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : null,
  };
}

export function parseMyDataExport(raw: unknown): MyDataExport | null {
  if (!isRecord(raw)) return null;
  return { latest: parseDataExport(raw.latest), nextAllowedAt: stringOrNull(raw.nextAllowedAt) };
}

export async function getMyDataExport(): Promise<MyDataExport | null> {
  return parseMyDataExport(await apiClient.get<unknown>('/api/v1/me/data-export'));
}

/** Opens a request (202). Throws `ApiError`; a 30-day refusal is read with `exportAllowedFrom`. */
export async function requestDataExport(): Promise<DataExport | null> {
  return parseDataExport(await apiClient.post<unknown>('/api/v1/me/data-export'));
}

/** A fresh one-hour link to the archive, signed on every call while it lives. */
export async function dataExportDownloadUrl(id: string): Promise<string | null> {
  const raw = await apiClient.get<unknown>(`/api/v1/me/data-export/${encodeURIComponent(id)}/download`);
  return isRecord(raw) && isString(raw.url) ? raw.url : null;
}

/** For a 429 `EXPORT_RATE_LIMITED`: from when a new request is allowed. Null for anything else. */
export function exportAllowedFrom(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 429) return null;
  return isRecord(e.body) ? stringOrNull(e.body.nextAllowedAt) : null;
}
