import type { DataExport } from '../../api/dataExport';
import { dataExportView } from './dataExportLogic';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const NEXT = '2027-01-01T11:00:00Z';

const item = (over: Partial<DataExport>): DataExport => ({
  id: 'e1',
  status: 'ready',
  expiresAt: '2026-12-09T11:00:00Z',
  sizeBytes: 1000,
  ...over,
});

// ssz-platform plan 96, step 19.
describe('dataExportView', () => {
  it('offers the button before the first request', () => {
    expect(dataExportView({ latest: null, nextAllowedAt: null }, NOW)).toEqual({
      collecting: false,
      ready: null,
      waitUntil: null,
      canRequest: true,
      lastFailed: false,
    });
  });

  it('shows only «preparing» while the archive is collected', () => {
    const view = dataExportView({ latest: item({ status: 'collecting', expiresAt: null }), nextAllowedAt: NEXT }, NOW);
    expect(view).toMatchObject({ collecting: true, ready: null, waitUntil: null, canRequest: false });
  });

  it('links a ready archive and puts the next date in place of the button', () => {
    const view = dataExportView({ latest: item({}), nextAllowedAt: NEXT }, NOW);
    expect(view.ready?.id).toBe('e1');
    expect(view.waitUntil).toBe(NEXT);
    expect(view.canRequest).toBe(false);
  });

  it('drops the link once the archive is past its date or expired', () => {
    expect(dataExportView({ latest: item({ expiresAt: '2026-12-01T00:00:00Z' }), nextAllowedAt: NEXT }, NOW).ready).toBeNull();
    expect(dataExportView({ latest: item({ status: 'expired' }), nextAllowedAt: NEXT }, NOW).ready).toBeNull();
  });

  it('lets the learner ask again at once after a failure', () => {
    const view = dataExportView({ latest: item({ status: 'failed', expiresAt: null }), nextAllowedAt: null }, NOW);
    expect(view).toMatchObject({ canRequest: true, lastFailed: true });
  });

  it('takes the date of a refusal just met over the last read', () => {
    const view = dataExportView({ latest: null, nextAllowedAt: null }, NOW, '2026-12-20T09:00:00Z');
    expect(view).toMatchObject({ canRequest: false, waitUntil: '2026-12-20T09:00:00Z' });
  });

  it('treats a next date already passed as «now»', () => {
    const view = dataExportView({ latest: item({ status: 'expired' }), nextAllowedAt: '2026-12-01T00:00:00Z' }, NOW);
    expect(view).toMatchObject({ canRequest: true, waitUntil: null });
  });
});
