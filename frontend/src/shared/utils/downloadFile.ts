/** Use the server's signed attachment URL: no file buffering, CORS dependency or preview tab. */
export async function downloadFile(
  url: string,
  filename: string,
): Promise<void> {
  if (new URL(url).protocol !== "https:")
    throw new Error("The file download link is unavailable.");
  const anchor = document.createElement("a");
  try {
    anchor.href = url;
    anchor.download = filename || "download";
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
  }
}

/** How long a generated download URL stays valid after the click starts the download. */
const BLOB_URL_LIFETIME_MS = 30_000;

/**
 * Save a file built or fetched in the browser. The object URL is revoked after a delay, not
 * right after `click()`: some browsers read it asynchronously, and an early revoke can cancel
 * or corrupt the download.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  try {
    anchor.href = url;
    anchor.download = filename || "download";
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_LIFETIME_MS);
  }
}
