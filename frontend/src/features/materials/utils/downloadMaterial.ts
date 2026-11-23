import type { FileType } from "@/features/materials/types";
export { downloadFile as downloadMaterial } from "@/shared/utils/downloadFile";

export function materialDownloadName(title: string, type: FileType): string {
  const extension = {
    Pdf: ".pdf",
    Docx: ".docx",
    Video: ".mp4",
    Link: "",
    Audio: "",
  }[type];
  const name = title.trim() || "download";
  return name.toLowerCase().endsWith(extension) ? name : `${name}${extension}`;
}
