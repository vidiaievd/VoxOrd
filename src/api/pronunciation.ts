import { apiClient } from './client';

/**
 * The platform's voice for a word or a short phrase (`POST media/pronunciation`, media-service):
 * the public URL of an mp3, synthesized on the first request and kept for everyone. 422 — a
 * language it has no voice for, or a text over 120 characters; 503 — synthesis is down.
 */
export function getPronunciationUrl(text: string, lang: string): Promise<{ url: string }> {
  return apiClient.post<{ url: string }>('/api/v1/media/pronunciation', { text, lang });
}
