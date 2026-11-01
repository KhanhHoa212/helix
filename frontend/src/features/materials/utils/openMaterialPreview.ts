import type { FileType } from "@/features/materials/types";

/** Open during the user gesture; async access checks must not trigger popup blocking. */
export async function openMaterialPreview(
  loadUrl: () => Promise<string>,
  type: FileType,
): Promise<void> {
  if (type === "Docx")
    throw Object.assign(
      new Error("Word files are available to download only."),
      {
        code: "MATERIAL_DOWNLOAD_ONLY",
      },
    );
  const tab = window.open("about:blank", "_blank");
  if (!tab)
    throw Object.assign(new Error("Allow pop-ups to preview this material."), {
      code: "MATERIAL_POPUP_BLOCKED",
    });
  tab.opener = null;
  try {
    const url = await loadUrl();
    if (!url || typeof url !== "string")
      throw Object.assign(new Error("The material link is unavailable."), {
        code: "MATERIAL_LINK_UNAVAILABLE",
      });
    const parsed = new URL(url, window.location.origin);
    if (!["http:", "https:"].includes(parsed.protocol))
      throw Object.assign(new Error("The material link is unavailable."), {
        code: "MATERIAL_LINK_UNAVAILABLE",
      });
    tab.location.replace(parsed.toString());
  } catch (error) {
    tab.close();
    throw error;
  }
}
