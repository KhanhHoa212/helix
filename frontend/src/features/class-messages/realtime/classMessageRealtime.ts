import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import {
  classMessageKeys,
  type ClassMessage,
  type ClassMessagesPage,
} from "../api/classMessagesApi";

/** Payload of the hub's "ReceiveClassMessage" event. */
export interface ClassMessageRealtimePayload {
  message: ClassMessage;
  className: string;
  linkUrl: string;
}

// Chat panels currently on screen. A thread has no studentId on the student side
// (the server resolves it from the token), so that entry matches the whole class.
type OpenThread = { classId: number; studentId?: number };
const openThreads = new Map<symbol, OpenThread>();

/** Registers a mounted chat panel; returns the cleanup that unregisters it. */
export function registerOpenClassThread(thread: OpenThread): () => void {
  const key = Symbol("class-thread");
  openThreads.set(key, thread);
  return () => {
    openThreads.delete(key);
  };
}

function isThreadOpen(message: ClassMessage): boolean {
  for (const thread of openThreads.values()) {
    if (
      thread.classId === message.classId &&
      (thread.studentId === undefined || thread.studentId === message.studentId)
    ) {
      return true;
    }
  }
  return false;
}

/** True when the user is looking at this conversation right now. */
export function isThreadInView(message: ClassMessage): boolean {
  return document.visibilityState === "visible" && isThreadOpen(message);
}

/**
 * Asks once for desktop notification permission. Call from a user action
 * (sending a message) so browsers show the prompt instead of blocking it.
 */
export function requestChatNotificationPermission(): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "default") return;
  void Notification.requestPermission().catch(() => undefined);
}

/** Inserts a pushed message into every cached feed of its thread (deduped by id). */
function insertIntoFeeds(queryClient: QueryClient, message: ClassMessage) {
  // Mentor feeds are keyed by studentId, student feeds by "self".
  const keys = [
    classMessageKeys.messages(message.classId, message.studentId),
    classMessageKeys.messages(message.classId),
  ];
  for (const key of keys) {
    queryClient.setQueryData<InfiniteData<ClassMessagesPage>>(key, (prev) => {
      if (!prev || prev.pages.length === 0) return prev;
      const [first, ...rest] = prev.pages;
      if (first.items.some((item) => item.id === message.id)) return prev;
      const items = [...first.items, message].sort((a, b) => a.id - b.id);
      return {
        ...prev,
        pages: [
          { ...first, items, totalCount: first.totalCount + 1 },
          ...rest,
        ],
      };
    });
  }
}

/**
 * Applies a pushed chat message to the caches. Returns true when the message
 * should raise an alert (incoming and its conversation is not in view).
 */
export function applyClassMessage(
  queryClient: QueryClient,
  payload: ClassMessageRealtimePayload,
): boolean {
  const { message } = payload;
  const inView = isThreadInView(message);

  if (message.isMine) {
    // Echo for the sender's other tabs. The sending tab swaps its optimistic
    // bubble when the HTTP call returns; waiting a moment avoids a brief duplicate.
    window.setTimeout(() => insertIntoFeeds(queryClient, message), 1500);
  } else {
    insertIntoFeeds(queryClient, message);
    if (isThreadOpen(message)) {
      // Fetching the latest page marks it read on the server and resyncs badges.
      void queryClient.invalidateQueries({
        queryKey: classMessageKeys.messages(
          message.classId,
          message.studentId,
        ),
      });
      void queryClient.invalidateQueries({
        queryKey: classMessageKeys.messages(message.classId),
      });
    }
  }

  void queryClient.invalidateQueries({
    queryKey: classMessageKeys.threads(message.classId),
  });
  void queryClient.invalidateQueries({
    queryKey: classMessageKeys.unreadCount(message.classId),
  });
  void queryClient.invalidateQueries({ queryKey: classMessageKeys.inbox() });
  if (message.attachments.length > 0) {
    void queryClient.invalidateQueries({
      queryKey: classMessageKeys.media(message.classId, message.studentId),
    });
    void queryClient.invalidateQueries({
      queryKey: classMessageKeys.media(message.classId),
    });
  }

  return !message.isMine && !inView;
}

/** Refetches every chat query, e.g. after the socket reconnects. */
export function refetchClassMessages(queryClient: QueryClient) {
  for (const prefix of [
    "class-messages-feed",
    "class-message-threads",
    "class-message-unread-count",
    "class-messages-inbox",
  ]) {
    void queryClient.invalidateQueries({ queryKey: [prefix] });
  }
}

// Phin's dock shows incoming chat as a bubble above the dolphin (Messenger chat-head style).
type ChatAlertListener = (payload: ClassMessageRealtimePayload) => void;
const alertListeners = new Set<ChatAlertListener>();

export function subscribeChatAlerts(listener: ChatAlertListener): () => void {
  alertListeners.add(listener);
  return () => {
    alertListeners.delete(listener);
  };
}

/** Hands the alert to the dock; false when no dock is mounted to show it. */
export function emitChatAlert(payload: ClassMessageRealtimePayload): boolean {
  if (alertListeners.size === 0) return false;
  for (const listener of alertListeners) listener(payload);
  return true;
}

const PREVIEW_MAX = 120;

/** One-line preview of a message; null when it only has attachments. */
export function chatPreviewText(message: ClassMessage): string | null {
  const text = message.content.trim().replace(/\s+/g, " ");
  if (!text) return null;
  return text.length > PREVIEW_MAX ? `${text.slice(0, PREVIEW_MAX)}…` : text;
}
