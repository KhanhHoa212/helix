export const AUTO_RELOAD_KEY = "helix.error.autoReloadAt";

const CHUNK_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /unable to preload css/i,
];

/** True when a lazy page chunk could not be loaded, usually after a new deploy. */
export function isChunkLoadError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (name === "ChunkLoadError") return true;
  if (typeof message !== "string") return false;
  return CHUNK_PATTERNS.some((pattern) => pattern.test(message));
}

/** Allows an automatic reload only once per window, so a broken deploy cannot loop. */
export function shouldAutoReload(
  nowMs: number,
  lastReloadMs: number | null,
  windowMs = 30_000,
): boolean {
  if (lastReloadMs === null) return true;
  return nowMs - lastReloadMs >= windowMs;
}
