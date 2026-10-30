import { isUserRole, type UserRole } from "@/features/auth/types";

export interface AuthSessionIdentity {
  userId: number;
  role: UserRole;
}

export type AuthSessionMessage =
  | { type: "signed-in"; eventId: string; identity: AuthSessionIdentity }
  | { type: "signed-out"; eventId: string };

type StoredAuthSession =
  | ({
      status: "authenticated";
      eventId: string;
    } & AuthSessionIdentity)
  | { status: "signed-out"; eventId: string };

type Listener = (message: AuthSessionMessage) => void;

const STORAGE_KEY = "helix.auth.session.v1";
const CHANNEL_NAME = "helix-auth-session";

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;
let storageListener: ((event: StorageEvent) => void) | null = null;
let lastEventId: string | null = null;

function createEventId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

function isIdentity(value: unknown): value is AuthSessionIdentity {
  if (!value || typeof value !== "object") return false;
  const identity = value as Record<string, unknown>;
  return (
    typeof identity.userId === "number" &&
    Number.isSafeInteger(identity.userId) &&
    identity.userId > 0 &&
    isUserRole(identity.role)
  );
}

function parseMessage(value: unknown): AuthSessionMessage | null {
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  if (typeof message.eventId !== "string") return null;
  if (message.type === "signed-out")
    return { type: "signed-out", eventId: message.eventId };
  if (message.type === "signed-in" && isIdentity(message.identity))
    return {
      type: "signed-in",
      eventId: message.eventId,
      identity: message.identity,
    };
  return null;
}

function parseStored(value: string | null): AuthSessionMessage | null {
  if (!value) return null;
  try {
    const stored = JSON.parse(value) as Record<string, unknown>;
    if (typeof stored.eventId !== "string") return null;
    if (stored.status === "signed-out")
      return { type: "signed-out", eventId: stored.eventId };
    if (stored.status === "authenticated" && isIdentity(stored))
      return {
        type: "signed-in",
        eventId: stored.eventId,
        identity: { userId: stored.userId, role: stored.role },
      };
  } catch {
    return null;
  }
  return null;
}

function dispatch(message: AuthSessionMessage | null) {
  if (!message) return;
  if (lastEventId === message.eventId) return;
  lastEventId = message.eventId;
  for (const listener of listeners) listener(message);
}

function ensureTransport() {
  if (typeof window === "undefined") return;
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => dispatch(parseMessage(event.data));
  }
  if (!storageListener) {
    storageListener = (event) => {
      if (event.key === STORAGE_KEY) dispatch(parseStored(event.newValue));
    };
    window.addEventListener("storage", storageListener);
  }
}

function publish(message: AuthSessionMessage, stored: StoredAuthSession) {
  if (typeof window === "undefined") return;
  ensureTransport();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // BroadcastChannel still carries the change when storage is unavailable.
  }
  try {
    channel?.postMessage(message);
  } catch {
    // The storage event above is the fallback transport.
  }
}

export function announceAuthSession(identity: AuthSessionIdentity) {
  const eventId = createEventId();
  publish(
    { type: "signed-in", eventId, identity },
    { status: "authenticated", eventId, ...identity },
  );
}

export function announceAuthSessionEnded() {
  const eventId = createEventId();
  publish({ type: "signed-out", eventId }, { status: "signed-out", eventId });
}

export function readAuthSessionSnapshot(): AuthSessionMessage | null {
  if (typeof window === "undefined") return null;
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function subscribeToAuthSession(listener: Listener): () => void {
  listeners.add(listener);
  ensureTransport();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    channel?.close();
    channel = null;
    if (storageListener) {
      window.removeEventListener("storage", storageListener);
      storageListener = null;
    }
  };
}
