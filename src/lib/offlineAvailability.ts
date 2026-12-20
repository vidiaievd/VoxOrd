import { isGradedOffline } from '../offline/engine/grading';
import type { UnitContentsItem } from '../api/types';

/**
 * Why a unit's material cannot open while the server is out of reach — decided before the tap,
 * so the row is shown inactive and a tap only explains (owner, 20.12; platform plan 91, 1.8-169):
 *
 * - `notSaved` — the downloader accounts for it and has not fetched it;
 * - `needsNetwork` — an exercise whose template the phone cannot work (a reading aloud, any
 *   template without an offline judge): it needs the server whatever is kept.
 *
 * `null` — it may open. A row the downloader does not know of, or an exercise whose template an
 * older server did not name, is left to try: the screen it opens still falls back on its own.
 */
export type OfflineBlock = 'notSaved' | 'needsNetwork';

export function offlineBlock(
  item: Pick<UnitContentsItem, 'contentType' | 'templateCode'>,
  downloadState: string | undefined,
): OfflineBlock | null {
  if (item.contentType === 'exercise' && item.templateCode && !isGradedOffline(item.templateCode)) {
    return 'needsNetwork';
  }
  if (downloadState !== undefined && downloadState !== 'done') return 'notSaved';
  return null;
}
