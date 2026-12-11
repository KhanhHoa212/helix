import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useOptionalAuth } from "@/features/auth/AuthContext";

export type AssistantView = "chat" | "draft" | "history";

interface StoredState {
  /** Whose state this is. A different account (or none) sees the defaults. */
  ownerId: number | null;
  open: boolean;
  view: AssistantView;
  conversationId: number | null;
}

interface AssistantStateValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  view: AssistantView;
  setView: (view: AssistantView) => void;
  conversationId: number | null;
  setConversationId: (id: number | null) => void;
}

const defaults = {
  open: false,
  view: "chat" as AssistantView,
  conversationId: null as number | null,
};

const AssistantStateContext = createContext<AssistantStateValue | null>(null);

/**
 * UI state of the chat dock, placed once at the application root. Every route builds its own layout, and the layout
 * (with anything inside it) can be recreated when the page type changes; this provider is not.
 * It falls back to the defaults when the signed-in account changes. The query cache is cleared by AuthContext on
 * sign-out and session change, so nothing is removed here.
 */
export function ClassAssistantStateProvider({
  children,
}: {
  children: ReactNode;
}) {
  const userId = useOptionalAuth()?.user?.id ?? null;
  const [stored, setStored] = useState<StoredState>({
    ownerId: userId,
    ...defaults,
  });
  // Sign-out (no user) and a change of account both return to the defaults, so signing back in starts clean.
  if (stored.ownerId !== userId) setStored({ ownerId: userId, ...defaults });
  const current = stored.ownerId === userId ? stored : { ...defaults };

  const update = useCallback(
    (patch: Partial<Omit<StoredState, "ownerId">>) =>
      setStored((previous) => ({
        ...(previous.ownerId === userId ? previous : { ...defaults }),
        ownerId: userId,
        ...patch,
      })),
    [userId],
  );

  const value = useMemo<AssistantStateValue>(
    () => ({
      open: current.open,
      setOpen: (open) => update({ open }),
      view: current.view,
      setView: (view) => update({ view }),
      conversationId: current.conversationId,
      setConversationId: (conversationId) => update({ conversationId }),
    }),
    [current.open, current.view, current.conversationId, update],
  );

  return (
    <AssistantStateContext.Provider value={value}>
      {children}
    </AssistantStateContext.Provider>
  );
}

export function useClassAssistantState(): AssistantStateValue {
  const value = useContext(AssistantStateContext);
  if (!value)
    throw new Error(
      "useClassAssistantState must be used within ClassAssistantStateProvider.",
    );
  return value;
}
