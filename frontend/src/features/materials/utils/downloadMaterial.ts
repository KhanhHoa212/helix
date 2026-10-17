import type { FileType } from "@/features/materials/types";

export function materialDownloadName(title: string, type: FileType): string {
  const extension = { Pdf: ".pdf", Docx: ".docx", Video: ".mp4", Link: "" }[
    type
  ];
  const name = title.trim() || "download";
  return name.toLowerCase().endsWith(extension) ? name : `${name}${extension}`;
}

/** Navigate to an authorized signed attachment URL. Unlike fetch/blob, this needs no bucket CORS or file buffering. */
export async function downloadMaterial(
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
