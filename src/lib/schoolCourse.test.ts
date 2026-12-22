import { ApiError } from '../api/client';
import type { Enrollment } from '../api/types';
import { ensureSchoolEnrollment } from './schoolCourse';

jest.mock('../api/catalog', () => ({ enrollInCourse: jest.fn() }));
jest.mock('../api/courses', () => ({ getMyEnrollments: jest.fn() }));

const row = (over: Partial<Enrollment>): Enrollment => ({
  id: 'e1',
  userId: 'u',
  containerId: 'c1',
  schoolId: 's1',
  status: 'ACTIVE',
  enrolledAt: '2026-12-01T00:00:00Z',
  completedAt: null,
  unenrolledAt: null,
  unenrollReason: null,
  ...over,
});

function deps(rows: Enrollment[], enroll: jest.Mock = jest.fn(async () => ({}))) {
  return { enrollments: jest.fn(async () => rows), enroll };
}

describe('ensureSchoolEnrollment (1.8-168)', () => {
  it('leaves an active enrolment alone', async () => {
    const d = deps([row({})]);
    await expect(ensureSchoolEnrollment('c1', 's1', d)).resolves.toBe('held');
    expect(d.enroll).not.toHaveBeenCalled();
  });

  it('enrols under the school when the enrolment is gone or ended', async () => {
    const d = deps([row({ status: 'UNENROLLED' as Enrollment['status'] })]);
    await expect(ensureSchoolEnrollment('c1', 's1', d)).resolves.toBe('enrolled');
    expect(d.enroll).toHaveBeenCalledWith('c1', 's1');
  });

  it('takes a 409 as held, and any other failure as failed without throwing', async () => {
    const conflict = deps([], jest.fn(async () => {
      throw new ApiError({ message: 'exists', status: 409 });
    }));
    await expect(ensureSchoolEnrollment('c1', 's1', conflict)).resolves.toBe('held');
    const refused = deps([], jest.fn(async () => {
      throw new ApiError({ message: 'no', status: 403 });
    }));
    await expect(ensureSchoolEnrollment('c1', 's1', refused)).resolves.toBe('failed');
  });
});
