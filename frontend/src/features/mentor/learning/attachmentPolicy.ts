export const ASSIGNMENT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const ASSIGNMENT_ATTACHMENT_ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp4,.png,.jpg,.jpeg";

export const MATERIAL_FILE_ACCEPT = ".pdf,.docx,.mp4";

const allowedExtensions = new Set(
  ASSIGNMENT_ATTACHMENT_ACCEPT.split(","),
);

export function getAssignmentAttachmentError(file: File): string | null {
  const extensionIndex = file.name.lastIndexOf(".");
  const extension = extensionIndex >= 0
    ? file.name.slice(extensionIndex).toLowerCase()
    : "";

  if (file.size === 0) return "File đang trống. Vui lòng chọn file có nội dung.";
  if (file.size > ASSIGNMENT_ATTACHMENT_MAX_BYTES) {
    return "File không được vượt quá 10 MB.";
  }
  if (!allowedExtensions.has(extension)) {
    return "Định dạng file chưa được hỗ trợ.";
  }
  return null;
}

export function getMaterialFileError(file: File): string | null {
  const extensionIndex = file.name.lastIndexOf(".");
  const extension = extensionIndex >= 0
    ? file.name.slice(extensionIndex).toLowerCase()
    : "";

  if (file.size === 0) return "File đang trống. Vui lòng chọn file có nội dung.";
  if (file.size > ASSIGNMENT_ATTACHMENT_MAX_BYTES) {
    return "File không được vượt quá 10 MB.";
  }
  if (!MATERIAL_FILE_ACCEPT.split(",").includes(extension)) {
    return "Tài liệu chỉ hỗ trợ định dạng PDF, DOCX hoặc MP4.";
  }
  return null;
}
