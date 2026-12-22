const mockSet = jest.fn(async (_courseId: string) => {});
jest.mock('../store/lastCourseStore', () => ({
  setLastCourseId: (courseId: string) => mockSet(courseId),
}));

import { rememberOpenedCourse } from './rememberOpenedCourse';

beforeEach(() => {
  mockSet.mockClear();
});

it('remembers a course opened from any screen (1.8-181)', () => {
  rememberOpenedCourse({ name: 'CourseHome', courseId: 'course-1' });
  expect(mockSet).toHaveBeenCalledWith('course-1');
});

it('remembers nothing for another screen', () => {
  rememberOpenedCourse({ name: 'Profile' });
  expect(mockSet).not.toHaveBeenCalled();
});
