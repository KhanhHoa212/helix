import type { FileType } from "@/features/materials/types";

/** Open during the user gesture; async access checks must not trigger popup blocking. */
export async function openMaterialPreview(
  loadUrl: () => Promise<string>,
  type: FileType,
): Promise<void> {
  if (type === "Docx")
    throw new Error("Word files are available to download only.");
  const tab = window.open("about:blank", "_blank");
  if (!tab) throw new Error("Allow pop-ups to preview this material.");
  tab.opener = null;
  try {
    const url = await loadUrl();
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol))
      throw new Error("The material link is unavailable.");
    tab.location.replace(url);
  } catch (error) {
    tab.close();
    throw error;
  }
}
