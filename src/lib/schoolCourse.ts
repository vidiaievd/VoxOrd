import { enrollInCourse } from '../api/catalog';
import { ApiError } from '../api/client';
import { getMyEnrollments } from '../api/courses';
import type { Enrollment } from '../api/types';

export interface SchoolCourseDeps {
  enrollments(): Promise<Enrollment[]>;
  enroll(containerId: string, schoolId: string): Promise<unknown>;
}

const defaultDeps: SchoolCourseDeps = {
  enrollments: getMyEnrollments,
  enroll: enrollInCourse,
};

/** `held` — enrolled already; `enrolled` — just now; `failed` — the course opens as it can. */
export type SchoolCourseOutcome = 'held' | 'enrolled' | 'failed';

/**
 * Before a group's course opens (the school page, Today's «a group opened a course»): a learner
 * without an active enrolment in it is enrolled under the group's school (platform plan 91,
 * 1.8-168). The app enrolled only in its own name, so a school's course whose enrolment was lost
 * (a course deleted and brought back ends it) could not be reached from the phone at all.
 * Never throws: the course home answers for itself when this did not help.
 */
export async function ensureSchoolEnrollment(
  courseId: string,
  schoolId: string,
  deps: SchoolCourseDeps = defaultDeps,
): Promise<SchoolCourseOutcome> {
  try {
    const all = await deps.enrollments();
    if (all.some(e => e.containerId === courseId && e.status === 'ACTIVE')) return 'held';
    await deps.enroll(courseId, schoolId);
    return 'enrolled';
  } catch (e) {
    // 409: enrolled meanwhile, from another device.
    if (e instanceof ApiError && e.status === 409) return 'held';
    console.warn('[SchoolCourse] Not enrolled:', e);
    return 'failed';
  }
}
