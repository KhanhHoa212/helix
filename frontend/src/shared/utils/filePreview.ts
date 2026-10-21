/** Only offer View for formats the browser can display without an Office viewer. */
export function canPreviewFile(filename: string): boolean {
  return /\.(pdf|png|jpe?g|mp4|mp3|wav|m4a|ogg|txt)$/i.test(filename.trim());
}
