import { getMyCourses, getMyHistory } from './courses';
import { apiClient, ApiError } from './client';

jest.mock('./client', () => {
  const actual = jest.requireActual('./client');
  return { ...actual, apiClient: { get: jest.fn() } };
});
const mockGet = apiClient.get as jest.Mock;

const enrollment = (id: string, status: string, completedAt: string | null = null) => ({
  id: `e-${id}`,
  containerId: id,
  status,
  completedAt,
});
const refused = (status: number | null) => new ApiError({ message: 'x', status });

describe('getMyHistory', () => {
  beforeEach(() => mockGet.mockReset());

  it('lists only completed enrolments, newest first, and keeps what is gone for the learner', async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/api/v1/enrollments') {
        return [
          enrollment('active', 'ACTIVE'),
          enrollment('left', 'UNENROLLED'),
          enrollment('old', 'COMPLETED', '2026-01-01T00:00:00Z'),
          enrollment('shared', 'COMPLETED', '2026-11-01T00:00:00Z'),
          enrollment('deleted', 'COMPLETED', '2026-10-01T00:00:00Z'),
          enrollment('flaky', 'COMPLETED', '2026-09-01T00:00:00Z'),
        ];
      }
      const id = path.split('/').pop();
      if (id === 'shared') throw refused(403);
      if (id === 'deleted') throw refused(404);
      if (id === 'flaky') throw refused(null);
      return { id, title: id };
    });

    const items = await getMyHistory();

    expect(items.map(i => [i.enrollment.containerId, i.container?.id ?? null])).toEqual([
      ['shared', null],
      ['deleted', null],
      ['old', 'old'],
    ]);
  });
});

describe('getMyCourses', () => {
  beforeEach(() => mockGet.mockReset());

  const serve = (failure: (id: string) => Error | null) =>
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/api/v1/enrollments') {
        return [enrollment('a', 'ACTIVE'), enrollment('b', 'ACTIVE'), enrollment('c', 'COMPLETED')];
      }
      const id = path.split('/').pop() as string;
      const error = failure(id);
      if (error) throw error;
      return { id, title: id };
    });

  it('lists the active enrolments with their courses', async () => {
    serve(() => null);
    const items = await getMyCourses();
    expect(items.map(i => i.container.id)).toEqual(['a', 'b']);
  });

  it('drops a course the server refuses', async () => {
    serve(id => (id === 'a' ? refused(403) : id === 'b' ? refused(404) : null));
    expect(await getMyCourses()).toEqual([]);
  });

  // 1.8-74: an empty list from a dropped connection was cached as «no courses».
  it('fails the whole list when a course cannot be reached', async () => {
    const offline = refused(null);
    serve(id => (id === 'b' ? offline : null));
    await expect(getMyCourses()).rejects.toBe(offline);
  });

  it('fails the whole list on a server error', async () => {
    serve(id => (id === 'a' ? refused(503) : null));
    await expect(getMyCourses()).rejects.toBeInstanceOf(ApiError);
  });
});
