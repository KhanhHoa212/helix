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
