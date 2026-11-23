// The listening library itself lives in the API (Helix.Infrastructure/Resources/ListeningVideos), together with each
// video's saved transcript, and the lobby reads it from GET /student/ai-practice/listening-videos.

/** "5 min" for the lobby: the length rounded to the nearest minute, never less than 1. */
export function formatDuration(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}
