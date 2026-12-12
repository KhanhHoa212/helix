import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCheck,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Smile,
  Upload,
  X,
} from "lucide-react";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  CLASS_QA_ACCEPT,
  CLASS_QA_MAX_FILES,
  classMessageKeys,
  classMessagesApi,
  isClassQaImage,
  validateClassQaFile,
  type ClassMessage,
  type ClassMessageAttachment,
  type ClassMessagesPage,
} from "@/features/class-messages/api/classMessagesApi";
import {
  compactDate,
  compactDateTime,
  useNow,
  vnDateKey,
} from "@/features/student/home/homeTime";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import {
  registerOpenClassThread,
  requestChatNotificationPermission,
} from "../realtime/classMessageRealtime";

const PAGE_LIMIT = 25;
const GROUP_WINDOW_MS = 5 * 60 * 1000;
const QUICK_EMOJIS = [
  "👍",
  "👏",
  "🙏",
  "✅",
  "❓",
  "😊",
  "😅",
  "🎉",
  "❤️",
  "👌",
  "📝",
  "📚",
] as const;

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

function formatClockTime(iso: string) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(ms);
}

function initialsOf(name?: string) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function attachmentIcon(fileName: string, contentType: string) {
  const lower = `${fileName} ${contentType}`.toLowerCase();
  if (/\.(png|jpg|jpeg|webp)\b|image\//.test(lower)) return FileImage;
  if (/\.(mp3|wav|m4a|ogg)\b|audio\//.test(lower)) return FileAudio;
  if (/\.mp4\b|video\//.test(lower)) return FileVideo;
  return FileText;
}

interface PendingAttachment {
  id: string;
  file: File;
  previewUrl: string | null;
}

interface OptimisticMessage extends ClassMessage {
  clientId: string;
  deliveryStatus: "sending" | "failed";
  errorMessage?: string;
  retryFiles: File[];
  localPreviewUrls: string[];
}

type DisplayClassMessage = ClassMessage & {
  clientId?: string;
  deliveryStatus?: "sending" | "failed";
  errorMessage?: string;
  retryFiles?: File[];
  localPreviewUrls?: string[];
};

export function ClassQaPanel({
  classId,
  studentId,
  partnerName,
  classNameLabel,
  role,
  variant = "full",
  onMessageSent,
}: {
  classId: number;
  /** Required when role === "mentor"; omitted for student (server resolves from JWT). */
  studentId?: number;
  partnerName?: string;
  classNameLabel?: string;
  role: "student" | "mentor";
  /** "full" for class tab / mentor inbox; "dock" for compact floating Dolphin widget. */
  variant?: "full" | "dock";
  onMessageSent?: () => void;
}) {
  const { t } = useTranslation("classQa");
  const { t: tc } = useTranslation("classSpace");
  const queryClient = useQueryClient();
  const now = useNow();
  const isDock = variant === "dock";

  const [text, setText] = useState("");
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);
  const [fileError, setFileError] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [mediaDrawerOpen, setMediaDrawerOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<"photos" | "files">("photos");
  const [lightbox, setLightbox] = useState<{
    messageId: number;
    attachment: ClassMessageAttachment;
    url: string;
  } | null>(null);
  const [busyAttachmentId, setBusyAttachmentId] = useState<number | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [seenNewestId, setSeenNewestId] = useState<number | null>(null);
  const [optimisticMessages, setOptimisticMessages] = useState<
    OptimisticMessage[]
  >([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dragDepthRef = useRef(0);
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null);
  const initializedThreadRef = useRef<string | null>(null);
  const prevNewestKeyRef = useRef<string | null>(null);
  const tempIdRef = useRef(0);
  const invalidateTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (invalidateTimerRef.current) {
        window.clearTimeout(invalidateTimerRef.current);
      }
    };
  }, []);

  // Clean up object URLs on unmount (composer pending files + optimistic message previews).
  const pendingFilesRef = useRef(pendingFiles);
  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);
  const optimisticRef = useRef(optimisticMessages);
  useEffect(() => {
    optimisticRef.current = optimisticMessages;
  }, [optimisticMessages]);
  useEffect(() => {
    return () => {
      for (const item of pendingFilesRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      for (const msg of optimisticRef.current) {
        for (const url of msg.localPreviewUrls) URL.revokeObjectURL(url);
      }
    };
  }, []);

  // Debounce search query.
  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchInput.trim()),
      280,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Escape closes lightbox / emoji popover first without closing an enclosing Phin Dock.
  useEffect(() => {
    if (!lightbox && !emojiOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (lightbox) setLightbox(null);
      else if (emojiOpen) setEmojiOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightbox, emojiOpen]);

  const dayLabels = useMemo(
    () => ({
      today: tc("today"),
      tomorrow: tc("tomorrow"),
      yesterday: tc("yesterday"),
    }),
    [tc],
  );

  const feedQueryKey = classMessageKeys.messages(classId, studentId);
  const threadSignature = `${classId}:${studentId ?? "self"}`;

  // True Messenger cursor-based infinite pagination: page 0 = latest 25, subsequent pages = older via beforeId.
  const feedQuery = useInfiniteQuery<
    ClassMessagesPage,
    Error,
    InfiniteData<ClassMessagesPage>,
    ReturnType<typeof classMessageKeys.messages>,
    number | undefined
  >({
    queryKey: feedQueryKey,
    initialPageParam: undefined,
    queryFn: async ({ pageParam, signal }) => {
      const page = await classMessagesApi.getMessages(
        classId,
        {
          studentId: role === "mentor" ? studentId : undefined,
          beforeId: pageParam,
          limit: PAGE_LIMIT,
        },
        signal,
      );
      if (!pageParam) {
        // Opening latest messages marks incoming as read on the server; update unread badges accurately.
        if (role === "student") {
          queryClient.setQueryData(classMessageKeys.unreadCount(classId), 0);
        } else if (role === "mentor" && studentId) {
          const cachedThreads = queryClient.getQueryData<
            { studentId: number; unreadCount: number }[]
          >(classMessageKeys.threads(classId));
          const current = cachedThreads?.find(
            (item) => item.studentId === studentId,
          );
          if (current && current.unreadCount > 0) {
            queryClient.setQueryData<number>(
              classMessageKeys.unreadCount(classId),
              (prev) =>
                typeof prev === "number"
                  ? Math.max(0, prev - current.unreadCount)
                  : prev,
            );
            void queryClient.invalidateQueries({
              queryKey: classMessageKeys.threads(classId),
            });
          }
          void queryClient.invalidateQueries({
            queryKey: classMessageKeys.unreadCount(classId),
          });
        }
        void queryClient.invalidateQueries({
          queryKey: classMessageKeys.inbox(),
        });
      }
      return page;
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextBeforeId
        ? lastPage.nextBeforeId
        : undefined,
    enabled: classId > 0 && (role === "student" || Boolean(studentId)),
    staleTime: 10_000,
    // New messages arrive over SignalR; polling is only a safety net.
    refetchInterval: 60_000,
  });

  // Tell the realtime layer this conversation is on screen, so incoming
  // messages are marked read here instead of raising an alert.
  useEffect(() => {
    if (classId <= 0) return;
    if (role === "mentor" && !studentId) return;
    return registerOpenClassThread({
      classId,
      studentId: role === "mentor" ? studentId : undefined,
    });
  }, [classId, role, studentId]);

  // Search query (only active when search bar is open and non-empty).
  const searchQuery = useQuery({
    queryKey: classMessageKeys.search(classId, studentId, debouncedSearch),
    queryFn: ({ signal }) =>
      classMessagesApi.getMessages(
        classId,
        {
          studentId: role === "mentor" ? studentId : undefined,
          search: debouncedSearch,
          limit: 40,
          markAsRead: false,
        },
        signal,
      ),
    enabled:
      searchOpen &&
      debouncedSearch.length > 0 &&
      classId > 0 &&
      (role === "student" || Boolean(studentId)),
    staleTime: 15_000,
  });

  // Shared media & files drawer query (only loaded when drawer is open).
  const mediaQuery = useQuery({
    queryKey: classMessageKeys.media(classId, studentId),
    queryFn: ({ signal }) =>
      classMessagesApi.getMessages(
        classId,
        {
          studentId: role === "mentor" ? studentId : undefined,
          attachmentsOnly: true,
          limit: 50,
          markAsRead: false,
        },
        signal,
      ),
    enabled:
      mediaDrawerOpen &&
      classId > 0 &&
      (role === "student" || Boolean(studentId)),
    staleTime: 20_000,
  });

  // Flatten server pages oldest -> newest, then append any in-flight/failed optimistic messages for this thread.
  const messages = useMemo<DisplayClassMessage[]>(() => {
    const pages = feedQuery.data?.pages ?? [];
    const seen = new Set<number>();
    const ordered: DisplayClassMessage[] = [];
    for (let i = pages.length - 1; i >= 0; i -= 1) {
      for (const item of pages[i].items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          ordered.push(item);
        }
      }
    }
    const targetStudentId = studentId ?? 0;
    for (const opt of optimisticMessages) {
      if (
        opt.classId === classId &&
        (role === "student" || opt.studentId === targetStudentId)
      ) {
        ordered.push(opt);
      }
    }
    return ordered;
  }, [feedQuery.data, optimisticMessages, classId, role, studentId]);

  const totalCount =
    (feedQuery.data?.pages?.[0]?.totalCount ?? 0) +
    optimisticMessages.filter(
      (opt) =>
        opt.classId === classId &&
        (role === "student" || opt.studentId === (studentId ?? 0)),
    ).length;
  const newestMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].id > 0) return messages[i].id;
    }
    return null;
  }, [messages]);
  const newestMessageKey = messages.length
    ? (messages[messages.length - 1].clientId ??
      String(messages[messages.length - 1].id))
    : null;
  const hasUnreadBelow =
    !isNearBottom &&
    newestMessageId !== null &&
    seenNewestId !== null &&
    newestMessageId > seenNewestId;
  const lastMineKey = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].isMine) {
        return messages[i].clientId ?? String(messages[i].id);
      }
    }
    return null;
  }, [messages]);

  const scrollToBottom = useCallback(
    (smooth = false) => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
      setIsNearBottom(true);
      if (newestMessageId !== null) setSeenNewestId(newestMessageId);
    },
    [newestMessageId],
  );

  // Preserve exact scroll offset when prepending older messages (Messenger behavior).
  const loadOlderMessages = useCallback(() => {
    if (!feedQuery.hasNextPage || feedQuery.isFetchingNextPage) return;
    const el = listRef.current;
    if (el) {
      prependAnchorRef.current = {
        height: el.scrollHeight,
        top: el.scrollTop,
      };
    }
    void feedQuery.fetchNextPage();
  }, [feedQuery]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;

    // 1. Restore scroll offset after prepending older messages.
    if (prependAnchorRef.current) {
      const { height, top } = prependAnchorRef.current;
      const delta = el.scrollHeight - height;
      if (delta > 0) {
        el.scrollTop = top + delta;
        prependAnchorRef.current = null;
        return;
      }
    }

    // 2. On initial load or thread switch, jump immediately to newest bottom message.
    if (initializedThreadRef.current !== threadSignature && messages.length) {
      el.scrollTop = el.scrollHeight;
      initializedThreadRef.current = threadSignature;
      prevNewestKeyRef.current = newestMessageKey;
      return;
    }

    // 3. When a new message arrives at the bottom, follow automatically if mine or near bottom.
    if (
      newestMessageKey !== null &&
      prevNewestKeyRef.current !== null &&
      newestMessageKey !== prevNewestKeyRef.current
    ) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.isMine || isNearBottom) {
        el.scrollTop = el.scrollHeight;
      }
    }
    prevNewestKeyRef.current = newestMessageKey;
  }, [messages, newestMessageKey, threadSignature, isNearBottom]);

  // Auto-grow composer textarea smoothly between 1 and 5 lines.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  }, [text]);

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distFromBottom < 140;
    setIsNearBottom(nearBottom);
    if (nearBottom && newestMessageId !== null) {
      setSeenNewestId(newestMessageId);
    } else if (
      !nearBottom &&
      seenNewestId === null &&
      newestMessageId !== null
    ) {
      setSeenNewestId(newestMessageId);
    }

    // Messenger upward infinite load when scrolling near the top.
    if (
      el.scrollTop <= 56 &&
      feedQuery.hasNextPage &&
      !feedQuery.isFetchingNextPage
    ) {
      loadOlderMessages();
    }
  };

  const dispatchOptimisticMessage = useCallback(
    (entry: OptimisticMessage) => {
      const targetKey = classMessageKeys.messages(
        entry.classId,
        role === "mentor" ? entry.studentId : undefined,
      );
      // Sending is a user action, so the browser will show the desktop-alert prompt.
      requestChatNotificationPermission();
      // Fire immediately without serializing behind earlier slow requests so rapid bursts confirm in parallel.
      void (async () => {
        try {
          const created = await classMessagesApi.sendMessage(entry.classId, {
            studentId: role === "mentor" ? entry.studentId : undefined,
            sessionId: null,
            content: entry.content,
            files: entry.retryFiles,
          });
          // Swap optimistic bubble with confirmed server record cleanly, preserving id order.
          queryClient.setQueryData<InfiniteData<ClassMessagesPage>>(
            targetKey,
            (prev) => {
              if (!prev || prev.pages.length === 0) {
                return {
                  pages: [
                    {
                      items: [created],
                      hasMore: false,
                      nextBeforeId: null,
                      totalCount: 1,
                    },
                  ],
                  pageParams: [undefined],
                };
              }
              const [first, ...rest] = prev.pages;
              if (first.items.some((m) => m.id === created.id)) return prev;
              const nextItems = [...first.items, created].sort(
                (a, b) => a.id - b.id,
              );
              return {
                ...prev,
                pages: [
                  {
                    ...first,
                    items: nextItems,
                    totalCount: first.totalCount + 1,
                  },
                  ...rest,
                ],
              };
            },
          );
          for (const url of entry.localPreviewUrls) URL.revokeObjectURL(url);
          if (mountedRef.current) {
            setOptimisticMessages((prev) =>
              prev.filter((item) => item.clientId !== entry.clientId),
            );
          }
          // Debounce sidebar/inbox cache invalidations during rapid message bursts to avoid extra DB load.
          if (invalidateTimerRef.current) {
            window.clearTimeout(invalidateTimerRef.current);
          }
          invalidateTimerRef.current = window.setTimeout(() => {
            void queryClient.invalidateQueries({
              queryKey: classMessageKeys.threads(entry.classId),
            });
            void queryClient.invalidateQueries({
              queryKey: classMessageKeys.inbox(),
            });
          }, 800);
          if (created.attachments.length > 0) {
            void queryClient.invalidateQueries({
              queryKey: classMessageKeys.media(
                entry.classId,
                role === "mentor" ? entry.studentId : undefined,
              ),
            });
          }
          onMessageSent?.();
        } catch (err) {
          const message = getErrorMessage(normalizeApiError(err));
          if (mountedRef.current) {
            setOptimisticMessages((prev) =>
              prev.map((item) =>
                item.clientId === entry.clientId
                  ? {
                      ...item,
                      deliveryStatus: "failed",
                      errorMessage: message,
                    }
                  : item,
              ),
            );
          }
        }
      })();
    },
    [onMessageSent, queryClient, role],
  );

  const retryOptimisticMessage = useCallback(
    (clientId: string) => {
      const target = optimisticRef.current.find(
        (item) => item.clientId === clientId,
      );
      if (!target) return;
      const retried: OptimisticMessage = {
        ...target,
        deliveryStatus: "sending",
        errorMessage: undefined,
      };
      setOptimisticMessages((prev) =>
        prev.map((item) => (item.clientId === clientId ? retried : item)),
      );
      dispatchOptimisticMessage(retried);
    },
    [dispatchOptimisticMessage],
  );

  const dismissFailedMessage = useCallback((clientId: string) => {
    setOptimisticMessages((prev) => {
      const target = prev.find((item) => item.clientId === clientId);
      if (target) {
        for (const url of target.localPreviewUrls) URL.revokeObjectURL(url);
      }
      return prev.filter((item) => item.clientId !== clientId);
    });
  }, []);

  const addIncomingFiles = useCallback(
    (incoming: FileList | File[] | null) => {
      const list = incoming ? Array.from(incoming) : [];
      if (!list.length) return;
      setFileError("");
      setPendingFiles((prev) => {
        const next = [...prev];
        for (const file of list) {
          if (next.length >= CLASS_QA_MAX_FILES) {
            setFileError(t("errMaxFiles"));
            break;
          }
          const issue = validateClassQaFile(file);
          if (issue === "empty") {
            setFileError(t("errEmptyFile", { name: file.name }));
            continue;
          }
          if (issue === "tooLarge") {
            setFileError(t("errTooLarge", { name: file.name }));
            continue;
          }
          if (issue === "unsupportedType") {
            setFileError(t("errUnsupported", { name: file.name }));
            continue;
          }
          const previewUrl = isClassQaImage(file.name, file.type)
            ? URL.createObjectURL(file)
            : null;
          next.push({
            id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
            file,
            previewUrl,
          });
        }
        return next;
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [t],
  );

  const removePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = event.clipboardData?.files;
    if (pastedFiles && pastedFiles.length > 0) {
      event.preventDefault();
      // Normalize clipboard screenshot names (e.g. image.png) so extension validation passes cleanly.
      const normalized = Array.from(pastedFiles).map((file, idx) => {
        if (file.name && file.name.includes(".")) return file;
        const ext = file.type === "image/jpeg" ? "jpg" : "png";
        return new File([file], `screenshot_${Date.now()}_${idx}.${ext}`, {
          type: file.type || "image/png",
        });
      });
      addIncomingFiles(normalized);
    }
  };

  const handleSubmit = (event?: React.FormEvent) => {
    event?.preventDefault();
    const content = text.trim();
    if (!content && pendingFiles.length === 0) {
      setFileError(t("errEmptyMessage"));
      return;
    }

    // Messenger-style optimistic-first send: render bubble immediately at t=0ms and unlock composer.
    const snapshotFiles = pendingFiles;
    const tempId = -++tempIdRef.current;
    const clientId = `opt-${Date.now()}-${Math.abs(tempId)}`;
    const localPreviewUrls = snapshotFiles
      .map((item) => item.previewUrl)
      .filter((url): url is string => Boolean(url));
    const optimisticAttachments: ClassMessageAttachment[] = snapshotFiles.map(
      (item, idx) => ({
        id: tempId * 100 - idx,
        fileName: item.file.name,
        contentType: item.file.type || "application/octet-stream",
        fileSize: item.file.size,
        previewUrl: item.previewUrl,
      }),
    );

    const entry: OptimisticMessage = {
      id: tempId,
      clientId,
      classId,
      studentId: studentId ?? 0,
      senderId: -1,
      senderName: "",
      senderRole: role,
      isMine: true,
      content,
      createdAt: new Date().toISOString(),
      readAt: null,
      attachments: optimisticAttachments,
      deliveryStatus: "sending",
      retryFiles: snapshotFiles.map((item) => item.file),
      localPreviewUrls,
    };

    setText("");
    setPendingFiles([]);
    setFileError("");
    setEmojiOpen(false);
    setOptimisticMessages((prev) => [...prev, entry]);
    window.requestAnimationFrame(() => {
      scrollToBottom(true);
      textareaRef.current?.focus();
    });

    dispatchOptimisticMessage(entry);
  };

  const openAttachment = async (
    messageId: number,
    attachment: ClassMessageAttachment,
    download: boolean,
  ) => {
    if (busyAttachmentId !== null) return;
    if (!download && attachment.previewUrl) {
      setLightbox({ messageId, attachment, url: attachment.previewUrl });
      return;
    }
    if (messageId < 0) return;
    setBusyAttachmentId(attachment.id);
    try {
      const { url } = await classMessagesApi.getAttachmentAccessUrl(
        classId,
        messageId,
        attachment.id,
        download,
      );
      if (
        !download &&
        isClassQaImage(attachment.fileName, attachment.contentType)
      ) {
        setLightbox({ messageId, attachment, url });
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      toast.error(
        getErrorMessage(normalizeApiError(err)) || t("errFileAccess"),
      );
    } finally {
      setBusyAttachmentId(null);
    }
  };

  const copyMessageText = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t("copied"));
    } catch {
      // Clipboard blocked in insecure context.
    }
  };

  const sharedAttachments = useMemo(() => {
    const rows = mediaQuery.data?.items ?? [];
    const photos: Array<{
      messageId: number;
      createdAt: string;
      att: ClassMessageAttachment;
    }> = [];
    const docs: Array<{
      messageId: number;
      createdAt: string;
      att: ClassMessageAttachment;
    }> = [];
    for (const msg of rows) {
      for (const att of msg.attachments) {
        if (isClassQaImage(att.fileName, att.contentType)) {
          photos.push({ messageId: msg.id, createdAt: msg.createdAt, att });
        } else {
          docs.push({ messageId: msg.id, createdAt: msg.createdAt, att });
        }
      }
    }
    return { photos: photos.reverse(), docs: docs.reverse() };
  }, [mediaQuery.data]);

  const headerTitle =
    partnerName || (role === "student" ? t("title") : t("mentorInboxTitle"));
  const headerSub =
    role === "student"
      ? [
          t("mentorRoleBadge"),
          classNameLabel,
          totalCount > 0 ? t("totalMessages", { count: totalCount }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : [
          t("studentRoleBadge"),
          totalCount > 0 ? t("totalMessages", { count: totalCount }) : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <div
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setDraggingFiles(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setDraggingFiles(false);
        addIncomingFiles(e.dataTransfer.files);
      }}
    >
      {/* Drag-and-drop overlay */}
      {draggingFiles && (
        <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-500 bg-brand-50/90 text-brand-800 backdrop-blur-[2px]">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-600 text-white shadow-sm">
            <Upload className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-bold">{t("dropFilesHint")}</p>
        </div>
      )}

      {/* 1 · Pinned Messenger Header */}
      {!isDock && (
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative shrink-0">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-cyan-600 text-xs font-bold text-white shadow-2xs">
                {initialsOf(headerTitle)}
              </span>
              <span
                className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-ink">
                {headerTitle}
              </h3>
              <p className="truncate text-xs text-ink-muted">{headerSub}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => {
                  const next = !v;
                  if (!next) {
                    setSearchInput("");
                    setDebouncedSearch("");
                  }
                  return next;
                });
              }}
              aria-pressed={searchOpen}
              aria-label={t("searchToggle")}
              title={t("searchToggle")}
              className={cn(
                "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors",
                searchOpen
                  ? "border-brand-300 bg-brand-50 text-brand-700"
                  : "border-line bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
              )}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMediaDrawerOpen((v) => !v)}
              aria-pressed={mediaDrawerOpen}
              aria-label={t("sharedFilesToggle")}
              title={t("sharedFilesToggle")}
              className={cn(
                "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors",
                mediaDrawerOpen
                  ? "border-brand-300 bg-brand-50 text-brand-700"
                  : "border-line bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
              )}
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>
      )}

      {/* Compact Dock Toolbar (inside floating Dolphin widget) */}
      {isDock && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface-muted/35 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-cyan-600 text-[11px] font-bold text-white">
              {initialsOf(headerTitle)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-ink">
                {headerTitle}
              </p>
              {classNameLabel && (
                <p className="truncate text-[11px] text-ink-muted">
                  {classNameLabel}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                setMediaDrawerOpen(false);
              }}
              aria-label={t("searchToggle")}
              title={t("searchToggle")}
              className={cn(
                "grid h-7 w-7 cursor-pointer place-items-center rounded-lg border transition-colors",
                searchOpen
                  ? "border-brand-300 bg-brand-50 text-brand-700"
                  : "border-line bg-surface text-ink-muted hover:text-ink",
              )}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMediaDrawerOpen((v) => !v);
                setSearchOpen(false);
              }}
              aria-label={t("sharedFilesToggle")}
              title={t("sharedFilesToggle")}
              className={cn(
                "grid h-7 w-7 cursor-pointer place-items-center rounded-lg border transition-colors",
                mediaDrawerOpen
                  ? "border-brand-300 bg-brand-50 text-brand-700"
                  : "border-line bg-surface text-ink-muted hover:text-ink",
              )}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Optional In-Conversation Search Bar */}
      {searchOpen && (
        <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface-muted/45 px-3.5 py-2">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
          <input
            type="search"
            autoFocus
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("searchInChat")}
            aria-label={t("searchInChat")}
            className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-subtle outline-none"
          />
          {debouncedSearch && !searchQuery.isLoading && (
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-ink-muted">
              {t("searchResultsCount", {
                count: searchQuery.data?.totalCount ?? 0,
              })}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchInput("");
              setDebouncedSearch("");
            }}
            aria-label={t("closePreview")}
            className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 2 · Main Body: Fixed-Height Scrollable Message Feed + Optional Media Drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left/Center Message Feed */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {searchOpen && debouncedSearch ? (
            /* In-conversation search results view */
            <div className="scrollbar-hover flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {searchQuery.isLoading ? (
                <SkeletonState rows={3} />
              ) : searchQuery.isError ? (
                <ErrorState
                  error={searchQuery.error}
                  onRetry={() => void searchQuery.refetch()}
                />
              ) : (searchQuery.data?.items.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-xs text-ink-muted">
                  {t("searchNoResults")}
                </p>
              ) : (
                (searchQuery.data?.items ?? [])
                  .slice()
                  .reverse()
                  .map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-line bg-surface-muted/40 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-ink-muted">
                        <span className="font-semibold text-ink">
                          {msg.senderName}
                        </span>
                        <span className="tabular-nums">
                          {compactDateTime(msg.createdAt, now, dayLabels)}
                        </span>
                      </div>
                      {msg.content && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                          {msg.content}
                        </p>
                      )}
                      {msg.attachments.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {msg.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() =>
                                void openAttachment(msg.id, att, false)
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-50"
                            >
                              <Paperclip className="h-3 w-3" aria-hidden />
                              <span className="max-w-[180px] truncate">
                                {att.fileName}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          ) : (
            /* Main Messenger Message Stream */
            <div
              ref={listRef}
              onScroll={handleListScroll}
              className={cn(
                "scrollbar-hover flex-1 overflow-y-auto",
                isDock ? "px-3 py-3" : "px-4 py-4 sm:px-6",
              )}
            >
              {feedQuery.isLoading ? (
                <SkeletonState rows={5} />
              ) : feedQuery.isError ? (
                <ErrorState
                  error={feedQuery.error}
                  onRetry={() => void feedQuery.refetch()}
                />
              ) : messages.length === 0 ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2.5 px-4 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-cyan-600 text-base font-bold text-white shadow-xs">
                    {initialsOf(headerTitle)}
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-ink">{headerTitle}</p>
                    <p className="max-w-xs text-xs leading-relaxed text-ink-muted">
                      {role === "student"
                        ? t("emptyStudent")
                        : t("emptyMentor")}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col">
                  {/* Top Upward Pagination Banner / Load Older Button */}
                  <div className="mb-3 flex justify-center">
                    {feedQuery.hasNextPage ? (
                      <button
                        type="button"
                        disabled={feedQuery.isFetchingNextPage}
                        onClick={loadOlderMessages}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface-muted/70 px-3.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-brand-300 hover:text-brand-700 disabled:opacity-60"
                      >
                        {feedQuery.isFetchingNextPage && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden
                          />
                        )}
                        <span>
                          {feedQuery.isFetchingNextPage
                            ? t("loadingOlder")
                            : t("loadOlder")}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-ink-subtle">
                        {t("beginningOfChat")}
                      </span>
                    )}
                  </div>

                  {/* Grouped Messenger Bubbles */}
                  {messages.map((msg, index) => {
                    const prev = index > 0 ? messages[index - 1] : null;
                    const next =
                      index < messages.length - 1 ? messages[index + 1] : null;

                    const curDay = vnDateKey(Date.parse(msg.createdAt));
                    const prevDay = prev
                      ? vnDateKey(Date.parse(prev.createdAt))
                      : null;
                    const nextDay = next
                      ? vnDateKey(Date.parse(next.createdAt))
                      : null;

                    const showDateDivider = curDay !== prevDay;
                    const sameAsPrev =
                      Boolean(prev) &&
                      !showDateDivider &&
                      prev!.isMine === msg.isMine &&
                      (msg.isMine || prev!.senderId === msg.senderId) &&
                      Math.abs(
                        Date.parse(msg.createdAt) - Date.parse(prev!.createdAt),
                      ) <= GROUP_WINDOW_MS;
                    const sameAsNext =
                      Boolean(next) &&
                      curDay === nextDay &&
                      next!.isMine === msg.isMine &&
                      (msg.isMine || next!.senderId === msg.senderId) &&
                      Math.abs(
                        Date.parse(next!.createdAt) - Date.parse(msg.createdAt),
                      ) <= GROUP_WINDOW_MS;

                    const isGroupStart = !sameAsPrev;
                    const isGroupEnd = !sameAsNext;

                    // Messenger bubble corner geometry
                    const bubbleRadius = msg.isMine
                      ? cn(
                          "rounded-2xl",
                          sameAsPrev && "rounded-tr-md",
                          sameAsNext && "rounded-br-md",
                          isGroupEnd && !sameAsPrev && "rounded-br-md",
                        )
                      : cn(
                          "rounded-2xl",
                          sameAsPrev && "rounded-tl-md",
                          sameAsNext && "rounded-bl-md",
                          isGroupEnd && !sameAsPrev && "rounded-bl-md",
                        );

                    const imageAttachments = msg.attachments.filter((att) =>
                      isClassQaImage(att.fileName, att.contentType),
                    );
                    const fileAttachments = msg.attachments.filter(
                      (att) => !isClassQaImage(att.fileName, att.contentType),
                    );
                    const clockTime = formatClockTime(msg.createdAt);
                    const msgKey = msg.clientId ?? String(msg.id);
                    const isSending = msg.deliveryStatus === "sending";
                    const isFailed = msg.deliveryStatus === "failed";
                    const showStatusRow = isGroupEnd || isSending || isFailed;

                    return (
                      <div key={msgKey}>
                        {/* Centered Messenger Date Divider */}
                        {showDateDivider && (
                          <div className="my-4 flex items-center justify-center">
                            <span className="rounded-full bg-surface-muted px-3 py-0.5 text-[11px] font-semibold text-ink-muted">
                              {compactDate(curDay, now, dayLabels, true)}
                            </span>
                          </div>
                        )}

                        <div
                          className={cn(
                            "group flex items-end gap-2",
                            msg.isMine ? "justify-end" : "justify-start",
                            isGroupStart ? "mt-3" : "mt-1",
                          )}
                        >
                          {/* Incoming Partner Avatar on bottom-left of group */}
                          {!msg.isMine && (
                            <div className="w-7 shrink-0">
                              {isGroupEnd ? (
                                <span
                                  className="grid h-7 w-7 place-items-center rounded-full bg-cyan-600 text-[10px] font-bold text-white"
                                  title={msg.senderName}
                                >
                                  {initialsOf(msg.senderName)}
                                </span>
                              ) : null}
                            </div>
                          )}

                          {/* Hover Quick Actions (Left side for outgoing bubbles) */}
                          {msg.isMine && (
                            <div className="flex shrink-0 items-center gap-1 self-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              {msg.content && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyMessageText(msg.content)
                                  }
                                  title={t("copyMessage")}
                                  aria-label={t("copyMessage")}
                                  className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
                                >
                                  <Copy className="h-3.5 w-3.5" aria-hidden />
                                </button>
                              )}
                              <span className="text-[11px] tabular-nums text-ink-subtle">
                                {clockTime}
                              </span>
                            </div>
                          )}

                          {/* Message Bubble Stack */}
                          <div
                            className={cn(
                              "flex min-w-0 flex-col gap-1",
                              isDock
                                ? "max-w-[82%]"
                                : "max-w-[80%] sm:max-w-[68%]",
                              msg.isMine ? "items-end" : "items-start",
                            )}
                          >
                            {/* Incoming sender name once at top of group */}
                            {!msg.isMine && isGroupStart && (
                              <span className="px-1 text-[11px] font-semibold text-ink-muted">
                                {msg.senderName}
                              </span>
                            )}

                            {/* Inline Image Attachments (Messenger photo style) */}
                            {imageAttachments.length > 0 && (
                              <div
                                className={cn(
                                  "grid gap-1.5",
                                  imageAttachments.length > 1
                                    ? "grid-cols-2"
                                    : "grid-cols-1",
                                )}
                              >
                                {imageAttachments.map((att) =>
                                  att.previewUrl ? (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() =>
                                        setLightbox({
                                          messageId: msg.id,
                                          attachment: att,
                                          url: att.previewUrl!,
                                        })
                                      }
                                      className="overflow-hidden rounded-2xl border border-line bg-surface-muted transition-opacity hover:opacity-95 cursor-zoom-in"
                                    >
                                      <img
                                        src={att.previewUrl}
                                        alt={att.fileName}
                                        loading="lazy"
                                        className={cn(
                                          "w-full object-cover",
                                          isDock
                                            ? "max-h-44 max-w-[240px]"
                                            : "max-h-60 max-w-[320px]",
                                        )}
                                      />
                                    </button>
                                  ) : (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() =>
                                        void openAttachment(msg.id, att, false)
                                      }
                                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2 text-xs font-medium text-ink hover:border-brand-300"
                                    >
                                      <ImageIcon
                                        className="h-4 w-4 text-brand-600"
                                        aria-hidden
                                      />
                                      <span className="max-w-[180px] truncate">
                                        {att.fileName}
                                      </span>
                                    </button>
                                  ),
                                )}
                              </div>
                            )}

                            {/* Text + Document Bubble */}
                            {(msg.content || fileAttachments.length > 0) && (
                              <div
                                className={cn(
                                  "space-y-1.5 px-3.5 py-2 text-sm shadow-2xs transition-opacity duration-150",
                                  bubbleRadius,
                                  msg.isMine
                                    ? isFailed
                                      ? "bg-brand-600 text-white opacity-85 ring-2 ring-red-400"
                                      : isSending
                                        ? "bg-brand-600 text-white opacity-80"
                                        : "bg-brand-600 text-white"
                                    : "border border-line bg-surface-muted text-ink",
                                )}
                              >
                                {msg.content && (
                                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                                    {msg.content}
                                  </p>
                                )}

                                {fileAttachments.length > 0 && (
                                  <ul className="space-y-1.5 pt-0.5">
                                    {fileAttachments.map((att) => {
                                      const Icon = attachmentIcon(
                                        att.fileName,
                                        att.contentType,
                                      );
                                      const busy = busyAttachmentId === att.id;
                                      return (
                                        <li
                                          key={att.id}
                                          className={cn(
                                            "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs",
                                            msg.isMine
                                              ? "bg-white/15 text-white"
                                              : "border border-line bg-surface text-ink",
                                          )}
                                        >
                                          <Icon
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden
                                          />
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate font-semibold">
                                              {att.fileName}
                                            </p>
                                            <p
                                              className={cn(
                                                "text-[11px] tabular-nums",
                                                msg.isMine
                                                  ? "text-white/80"
                                                  : "text-ink-muted",
                                              )}
                                            >
                                              {formatSize(att.fileSize)}
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              void openAttachment(
                                                msg.id,
                                                att,
                                                false,
                                              )
                                            }
                                            aria-label={`${t("openFile")}: ${att.fileName}`}
                                            className={cn(
                                              "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors",
                                              msg.isMine
                                                ? "hover:bg-white/20"
                                                : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                                            )}
                                          >
                                            <ExternalLink
                                              className="h-3.5 w-3.5"
                                              aria-hidden
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              void openAttachment(
                                                msg.id,
                                                att,
                                                true,
                                              )
                                            }
                                            aria-label={`${t("downloadFile")}: ${att.fileName}`}
                                            className={cn(
                                              "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors",
                                              msg.isMine
                                                ? "hover:bg-white/20"
                                                : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                                            )}
                                          >
                                            <Download
                                              className="h-3.5 w-3.5"
                                              aria-hidden
                                            />
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            )}

                            {/* Group end subtle timestamp and Messenger delivery state (sending, sent, seen) */}
                            {showStatusRow && (
                              <div className="flex flex-wrap items-center justify-end gap-1.5 px-1 text-[11px] tabular-nums text-ink-subtle">
                                {!isSending && !isFailed && (
                                  <span>{clockTime}</span>
                                )}
                                {msg.isMine && isSending && (
                                  <span
                                    data-qa-delivery="sending"
                                    className="inline-flex items-center gap-1 font-medium text-ink-muted"
                                  >
                                    <Loader2
                                      className="h-3 w-3 animate-spin"
                                      aria-hidden
                                    />
                                    <span>{t("sending")}</span>
                                  </span>
                                )}
                                {msg.isMine && isFailed && msg.clientId && (
                                  <span
                                    data-qa-delivery="failed"
                                    className="inline-flex items-center gap-1.5 font-medium text-red-600"
                                  >
                                    <AlertCircle
                                      className="h-3.5 w-3.5"
                                      aria-hidden
                                    />
                                    <span>
                                      {msg.errorMessage || t("sendFailed")}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        retryOptimisticMessage(msg.clientId!)
                                      }
                                      className="inline-flex cursor-pointer items-center gap-0.5 rounded-md bg-red-500/12 px-1.5 py-0.5 font-semibold text-red-600 hover:bg-red-500/20"
                                    >
                                      <RotateCcw
                                        className="h-3 w-3"
                                        aria-hidden
                                      />
                                      {t("retrySend")}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        dismissFailedMessage(msg.clientId!)
                                      }
                                      aria-label={t("closePreview")}
                                      className="cursor-pointer rounded p-0.5 text-ink-subtle hover:text-ink"
                                    >
                                      <X className="h-3 w-3" aria-hidden />
                                    </button>
                                  </span>
                                )}
                                {msg.isMine &&
                                  !isSending &&
                                  !isFailed &&
                                  msgKey === lastMineKey && (
                                    <span
                                      data-qa-delivery={
                                        msg.readAt ? "seen" : "sent"
                                      }
                                      className={cn(
                                        "inline-flex items-center gap-0.5 font-medium",
                                        msg.readAt
                                          ? "text-emerald-600"
                                          : "text-ink-subtle",
                                      )}
                                    >
                                      {msg.readAt ? (
                                        <>
                                          <CheckCheck
                                            className="h-3.5 w-3.5"
                                            aria-hidden
                                          />
                                          <span>
                                            {t("seenAt", {
                                              time: formatClockTime(msg.readAt),
                                            })}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <Check
                                            className="h-3 w-3"
                                            aria-hidden
                                          />
                                          <span>{t("sent")}</span>
                                        </>
                                      )}
                                    </span>
                                  )}
                              </div>
                            )}
                          </div>

                          {/* Hover Quick Actions (Right side for incoming bubbles) */}
                          {!msg.isMine && (
                            <div className="flex shrink-0 items-center gap-1 self-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <span className="text-[11px] tabular-nums text-ink-subtle">
                                {clockTime}
                              </span>
                              {msg.content && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyMessageText(msg.content)
                                  }
                                  title={t("copyMessage")}
                                  aria-label={t("copyMessage")}
                                  className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
                                >
                                  <Copy className="h-3.5 w-3.5" aria-hidden />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Floating Jump-to-Latest / New Messages Pill */}
          {!searchOpen && !isNearBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="absolute bottom-3 left-1/2 z-20 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink shadow-md transition-transform hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-700"
            >
              <ArrowDown className="h-3.5 w-3.5 text-brand-600" aria-hidden />
              <span>
                {hasUnreadBelow ? t("newMessagesBelow") : t("scrollToBottom")}
              </span>
            </button>
          )}
        </div>

        {/* Optional Messenger Right Shared Media & Files Drawer */}
        {mediaDrawerOpen && (
          <aside
            className={cn(
              "flex min-h-0 flex-col border-l border-line bg-surface",
              isDock
                ? "absolute inset-0 z-20"
                : "w-72 shrink-0 max-md:absolute max-md:inset-0 max-md:z-20 max-md:w-full",
            )}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
              <span className="text-xs font-bold text-ink">
                {t("sharedFilesToggle")}
              </span>
              <button
                type="button"
                onClick={() => setMediaDrawerOpen(false)}
                aria-label={t("closePreview")}
                className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex shrink-0 gap-1 border-b border-line p-2">
              <button
                type="button"
                onClick={() => setMediaTab("photos")}
                className={cn(
                  "flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition-colors",
                  mediaTab === "photos"
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {t("sharedPhotos")} ({sharedAttachments.photos.length})
              </button>
              <button
                type="button"
                onClick={() => setMediaTab("files")}
                className={cn(
                  "flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition-colors",
                  mediaTab === "files"
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {t("sharedFiles")} ({sharedAttachments.docs.length})
              </button>
            </div>

            <div className="scrollbar-hover min-h-0 flex-1 overflow-y-auto p-3">
              {mediaQuery.isLoading ? (
                <SkeletonState rows={3} />
              ) : mediaTab === "photos" ? (
                sharedAttachments.photos.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">
                    {t("noSharedMedia")}
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {sharedAttachments.photos.map(({ messageId, att }) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() =>
                          void openAttachment(messageId, att, false)
                        }
                        className="aspect-square overflow-hidden rounded-lg border border-line bg-surface-muted transition-opacity hover:opacity-90 cursor-zoom-in"
                      >
                        {att.previewUrl ? (
                          <img
                            src={att.previewUrl}
                            alt={att.fileName}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-ink-muted">
                            <ImageIcon className="h-5 w-5" aria-hidden />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )
              ) : sharedAttachments.docs.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">
                  {t("noSharedMedia")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {sharedAttachments.docs.map(({ messageId, att }) => {
                    const Icon = attachmentIcon(att.fileName, att.contentType);
                    return (
                      <li
                        key={att.id}
                        className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-muted/40 p-2.5 text-xs"
                      >
                        <Icon
                          className="h-4 w-4 shrink-0 text-brand-600"
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-ink">
                            {att.fileName}
                          </p>
                          <p className="text-[11px] tabular-nums text-ink-muted">
                            {formatSize(att.fileSize)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void openAttachment(messageId, att, true)
                          }
                          aria-label={`${t("downloadFile")}: ${att.fileName}`}
                          className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-brand-700"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* 3 · Pinned Messenger Composer */}
      <form
        onSubmit={handleSubmit}
        className={cn(
          "relative shrink-0 space-y-2 border-t border-line bg-surface",
          isDock ? "px-3 py-2.5" : "px-4 py-3 sm:px-5",
        )}
      >
        {fileError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700"
          >
            {fileError}
          </p>
        )}

        {/* Pending Files & Live Image Thumbnails */}
        {pendingFiles.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {pendingFiles.map((item) =>
              item.previewUrl ? (
                <li
                  key={item.id}
                  className="relative h-14 w-14 overflow-hidden rounded-xl border border-line bg-surface-muted"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removePendingFile(item.id)}
                    aria-label={item.file.name}
                    className="absolute right-0.5 top-0.5 grid h-5 w-5 cursor-pointer place-items-center rounded-full bg-slate-900/75 text-white hover:bg-slate-900"
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ) : (
                <li
                  key={item.id}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-surface-muted/60 px-2.5 py-1.5 text-xs text-ink"
                >
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-brand-700" />
                  <span className="max-w-[140px] truncate font-medium">
                    {item.file.name}
                  </span>
                  <span className="tabular-nums text-ink-subtle">
                    ({formatSize(item.file.size)})
                  </span>
                  <button
                    type="button"
                    onClick={() => removePendingFile(item.id)}
                    aria-label={item.file.name}
                    className="ml-0.5 grid h-5 w-5 cursor-pointer place-items-center rounded text-ink-subtle hover:bg-surface-hover hover:text-ink"
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ),
            )}
          </ul>
        )}

        {/* Emoji Quick Popover */}
        {emojiOpen && (
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-muted/80 p-1.5">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setText((prev) => `${prev}${emoji}`);
                  textareaRef.current?.focus();
                }}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-base transition-transform hover:scale-110 hover:bg-surface"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={CLASS_QA_ACCEPT}
            onChange={(e) => addIncomingFiles(e.target.files)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={pendingFiles.length >= CLASS_QA_MAX_FILES}
            aria-label={t("attachFiles")}
            title={t("attachFiles")}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface-muted/50 text-ink-muted transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-45"
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setEmojiOpen((v) => !v)}
            aria-pressed={emojiOpen}
            aria-label={t("emojiPicker")}
            title={t("emojiPicker")}
            className={cn(
              "inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors",
              emojiOpen
                ? "border-brand-300 bg-brand-50 text-brand-700"
                : "border-line bg-surface-muted/50 text-ink-muted hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700",
            )}
          >
            <Smile className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex min-w-0 flex-1 items-end rounded-2xl border border-line-dark bg-surface-muted/45 px-3.5 py-2 focus-within:border-brand-600 focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand-600/20">
            <textarea
              ref={textareaRef}
              rows={1}
              value={text}
              maxLength={2000}
              onPaste={handlePaste}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={t("placeholder")}
              aria-label={t("placeholder")}
              className="max-h-[120px] min-h-[24px] w-full resize-none bg-transparent text-sm leading-6 text-ink placeholder:text-ink-subtle outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={!text.trim() && pendingFiles.length === 0}
            aria-label={t("send")}
            title={t("send")}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand-600 text-white shadow-xs transition-transform active:scale-95 hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!isDock && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-subtle">
            <span>{t("composerHint")}</span>
            <span>{t("fileLimitsHint")}</span>
          </div>
        )}
      </form>

      {/* Full-Screen Image Lightbox */}
      {lightbox &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.attachment.fileName}
            className="fixed inset-0 z-[90] flex flex-col bg-slate-950/85 p-4 backdrop-blur-xs"
            onClick={() => setLightbox(null)}
          >
            <div
              className="flex items-center justify-between gap-3 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="truncate text-sm font-semibold">
                {lightbox.attachment.fileName}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void openAttachment(
                      lightbox.messageId,
                      lightbox.attachment,
                      true,
                    )
                  }
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  <span>{t("downloadFile")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label={t("closePreview")}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center py-4">
              <img
                src={lightbox.url}
                alt={lightbox.attachment.fileName}
                className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
