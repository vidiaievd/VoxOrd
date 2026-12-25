import { apiClient } from './client';

/**
 * The names of the platform's speech tasks (platform plan 103), for the marks of an AI review:
 * task key → its title in the learner's language. The map's sample phrases are not kept — a
 * screen that shows a result has no use for them.
 */
export async function getSpeechTaskNames(language: string, locale: string): Promise<Map<string, string>> {
  const raw = await apiClient.get<{ tasks?: { key?: unknown; title?: unknown }[] }>(
    `/api/v1/speech-tasks?language=${encodeURIComponent(language)}&locale=${encodeURIComponent(locale)}`,
  );
  const names = new Map<string, string>();
  for (const task of raw.tasks ?? []) {
    if (typeof task.key === 'string' && typeof task.title === 'string') names.set(task.key, task.title);
  }
  return names;
}
