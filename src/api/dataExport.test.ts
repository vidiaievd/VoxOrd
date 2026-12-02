import { ApiError } from './client';
import { exportAllowedFrom, parseDataExport, parseMyDataExport } from './dataExport';

// ssz-platform plan 96, step 19.
describe('parseMyDataExport', () => {
  it('reads the latest request and the next allowed date', () => {
    expect(
      parseMyDataExport({
        latest: { id: 'e1', status: 'ready', expiresAt: '2026-12-09T10:00:00Z', sizeBytes: 1200, filesCount: 2 },
        nextAllowedAt: '2027-01-01T10:00:00Z',
      }),
    ).toEqual({
      latest: { id: 'e1', status: 'ready', expiresAt: '2026-12-09T10:00:00Z', sizeBytes: 1200 },
      nextAllowedAt: '2027-01-01T10:00:00Z',
    });
  });

  it('takes no request yet as null, and drops an unknown status', () => {
    expect(parseMyDataExport({ latest: null, nextAllowedAt: null })).toEqual({ latest: null, nextAllowedAt: null });
    expect(parseDataExport({ id: 'e1', status: 'weird' })).toBeNull();
    expect(parseMyDataExport('x')).toBeNull();
  });
});

describe('exportAllowedFrom', () => {
  it('reads the date of a 30-day refusal', () => {
    const e = new ApiError({
      message: 'EXPORT_RATE_LIMITED',
      status: 429,
      code: 'EXPORT_RATE_LIMITED',
      body: { code: 'EXPORT_RATE_LIMITED', nextAllowedAt: '2027-01-01T10:00:00Z' },
    });
    expect(exportAllowedFrom(e)).toBe('2027-01-01T10:00:00Z');
  });

  it('is null for other failures', () => {
    expect(exportAllowedFrom(new ApiError({ message: 'x', status: 500 }))).toBeNull();
    expect(exportAllowedFrom(new Error('x'))).toBeNull();
  });
});
