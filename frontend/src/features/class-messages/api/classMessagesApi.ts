import api from "@/shared/api/client";

export interface ClassMessageAttachment {
  id: number;
  fileName: string;
  contentType: string;
  fileSize: number;
  previewUrl?: string | null;
}

export interface ClassMessage {
  id: number;
  classId: number;
  studentId: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  isMine: boolean;
  sessionId?: number | null;
  sessionTitle?: string | null;
  content: string;
  createdAt: string;
  readAt?: string | null;
  attachments: ClassMessageAttachment[];
}

export interface ClassMessagesPage {
  items: ClassMessage[];
  hasMore: boolean;
  nextBeforeId: number | null;
  totalCount: number;
}

export interface ClassMessageThread {
  studentId: number;
  studentName: string;
  studentEmail: string;
  messageCount: number;
  unreadCount: number;
  lastMessagePreview?: string | null;
  lastHasAttachments: boolean;
  lastMessageAt?: string | null;
}

export interface ClassMessageInboxClass {
  classId: number;
  className: string;
  courseName: string;
  mentorName?: string | null;
  unreadCount: number;
  messageCount: number;
  lastMessagePreview?: string | null;
  lastHasAttachments: boolean;
  lastMessageAt?: string | null;
  lastStudentId?: number | null;
  lastStudentName?: string | null;
}

export interface ClassMessageInboxSummary {
  totalUnreadCount: number;
  classes: ClassMessageInboxClass[];
}

/** Mirrors backend FileUploadPolicy & ClassMessagePolicy exactly. */
export const CLASS_QA_MAX_FILES = 5;
export const CLASS_QA_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const CLASS_QA_ALLOWED_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
  ".mp4",
  ".png",
  ".jpg",
  ".jpeg",
  ".mp3",
  ".wav",
  ".m4a",
  ".ogg",
] as const;

export const CLASS_QA_ACCEPT = CLASS_QA_ALLOWED_EXTENSIONS.join(",");

export function isClassQaImage(fileName: string, contentType?: string) {
  if (contentType && contentType.toLowerCase().startsWith("image/")) {
    return true;
  }
  return /\.(png|jpe?g|webp)$/i.test(fileName);
}

export function validateClassQaFile(
  file: File,
): "empty" | "tooLarge" | "unsupportedType" | null {
  if (file.size <= 0) return "empty";
  if (file.size > CLASS_QA_MAX_FILE_SIZE_BYTES) return "tooLarge";
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!(CLASS_QA_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return "unsupportedType";
  }
  return null;
}

export const classMessageKeys = {
  inbox: () => ["class-messages-inbox"] as const,
  threads: (classId: number) => ["class-message-threads", classId] as const,
  unreadCount: (classId: number) =>
    ["class-message-unread-count", classId] as const,
  messages: (classId: number, studentId?: number) =>
    ["class-messages-feed", classId, studentId ?? "self"] as const,
  search: (classId: number, studentId: number | undefined, q: string) =>
    ["class-messages-search", classId, studentId ?? "self", q] as const,
  media: (classId: number, studentId?: number) =>
    ["class-messages-media", classId, studentId ?? "self"] as const,
};

export const classMessagesApi = {
  getInbox: async (signal?: AbortSignal): Promise<ClassMessageInboxSummary> => {
    const res = await api.get<ClassMessageInboxSummary>(
      "/class-messages/inbox",
      { signal },
    );
    return {
      totalUnreadCount: Number(res.data?.totalUnreadCount ?? 0),
      classes: Array.isArray(res.data?.classes) ? res.data.classes : [],
    };
  },

  getThreads: async (
    classId: number,
    signal?: AbortSignal,
  ): Promise<ClassMessageThread[]> => {
    const res = await api.get(`/classes/${classId}/messages/threads`, {
      signal,
    });
    return Array.isArray(res.data) ? res.data : [];
  },

  getUnreadCount: async (
    classId: number,
    signal?: AbortSignal,
  ): Promise<number> => {
    const res = await api.get<{ unreadCount: number }>(
      `/classes/${classId}/messages/unread-count`,
      { signal },
    );
    return res.data?.unreadCount ?? 0;
  },

  getMessages: async (
    classId: number,
    params?: {
      studentId?: number;
      sessionId?: number;
      beforeId?: number;
      limit?: number;
      search?: string;
      attachmentsOnly?: boolean;
      markAsRead?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<ClassMessagesPage> => {
    const res = await api.get(`/classes/${classId}/messages`, {
      params,
      signal,
    });
    // Support both new ClassMessagesPage object and legacy array defensively.
    if (Array.isArray(res.data)) {
      return {
        items: res.data,
        hasMore: false,
        nextBeforeId: null,
        totalCount: res.data.length,
      };
    }
    return {
      items: Array.isArray(res.data?.items) ? res.data.items : [],
      hasMore: Boolean(res.data?.hasMore),
      nextBeforeId: res.data?.nextBeforeId ?? null,
      totalCount: Number(res.data?.totalCount ?? 0),
    };
  },

  sendMessage: async (
    classId: number,
    payload: {
      studentId?: number;
      sessionId?: number | null;
      content: string;
      files: File[];
    },
  ): Promise<ClassMessage> => {
    const form = new FormData();
    if (payload.studentId) form.append("studentId", String(payload.studentId));
    if (payload.sessionId) form.append("sessionId", String(payload.sessionId));
    if (payload.content.trim()) form.append("content", payload.content.trim());
    for (const file of payload.files) {
      form.append("files", file);
    }
    const res = await api.post(`/classes/${classId}/messages`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },

  getAttachmentAccessUrl: async (
    classId: number,
    messageId: number,
    attachmentId: number,
    download = false,
  ): Promise<{ url: string; expiresInMinutes: number }> => {
    const res = await api.get(
      `/classes/${classId}/messages/${messageId}/attachments/${attachmentId}/access-url`,
      { params: { download } },
    );
    return res.data;
  },
};
