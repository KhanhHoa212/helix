import type { FileType } from "@/features/materials/types";
export const MATERIAL_FILE_ACCEPT = ".pdf,.docx,.mp4,.mp3,.wav,.m4a,.ogg";
export function materialFileType(name: string): FileType | null {
  const extension = name.split(".").at(-1)?.toLowerCase();
  if (extension === "pdf") return "Pdf";
  if (extension === "docx") return "Docx";
  if (extension === "mp4") return "Video";
  return extension && ["mp3", "wav", "m4a", "ogg"].includes(extension)
    ? "Audio"
    : null;
}
