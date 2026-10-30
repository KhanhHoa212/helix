/** Only return to known Mentor workspaces, never an external URL or the editor itself. */
export function exerciseReturnTo(value: unknown): string {
  const fallback = "/mentor/assignments";
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  )
    return fallback;
  try {
    const url = new URL(value, "https://helix.invalid");
    if (url.origin !== "https://helix.invalid") return fallback;
    const path = url.pathname;
    if (
      path === fallback ||
      path === "/mentor/session" ||
      path === "/mentor/classes" ||
      path.startsWith("/mentor/classes/")
    ) {
      return path + url.search + url.hash;
    }
  } catch {
    /* Invalid navigation context falls back to the assignment list. */
  }
  return fallback;
}
