import { apiClient } from './client';
import type { ExercisePlacement } from '../lib/exerciseReview';

const PATH = '/api/v1/attempts/placements';

/** The engine takes at most this many ids per call. */
export const PLACEMENTS_PAGE = 100;

/**
 * exercise-engine `GET /api/v1/attempts/placements?exerciseIds=` (platform plan 91, 1.8-75):
 * where the learner's own exercises sit, by their latest attempt in a course. An exercise
 * never worked on in a course is absent. Asked in pages of `PLACEMENTS_PAGE`.
 */
export async function getMyPlacements(exerciseIds: readonly string[]): Promise<ExercisePlacement[]> {
  const out: ExercisePlacement[] = [];
  for (let i = 0; i < exerciseIds.length; i += PLACEMENTS_PAGE) {
    const page = exerciseIds.slice(i, i + PLACEMENTS_PAGE);
    const answer = await apiClient.get<{
      items: Array<{
        exerciseId: string;
        courseId: string;
        unitId: string | null;
        /** Absent from an engine older than the field. */
        unitTitle?: string | null;
        exerciseTitle: string | null;
        templateCode: string;
      }>;
    }>(PATH, { query: { exerciseIds: page.join(',') } });
    for (const item of answer.items) {
      out.push({
        exerciseId: item.exerciseId,
        courseId: item.courseId,
        unitId: item.unitId,
        unitTitle: item.unitTitle ?? null,
        title: item.exerciseTitle,
        templateCode: item.templateCode,
      });
    }
  }
  return out;
}
