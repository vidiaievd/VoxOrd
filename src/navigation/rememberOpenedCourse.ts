import { setLastCourseId } from '../store/lastCourseStore';
import type { Screen } from './screens';

/**
 * A course reached by any road counts as opened: Today's «Continue» picks it up and the group
 * notice stops announcing it (platform plan 91, 1.8-181). Back does not pass here.
 */
export function rememberOpenedCourse(screen: Screen): void {
  if (screen.name === 'CourseHome') void setLastCourseId(screen.courseId);
}
