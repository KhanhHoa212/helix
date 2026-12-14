import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PhinMood } from "@/components/common/DolphinMascot";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import type { PhinGuideStep } from "@/features/student/guide/StudentPhinGuide";
import type { AgendaItem } from "@/features/student/home/WelcomePhin";

export type PhinDockView = "menu" | "chat" | "guide";

export interface PhinPageContextData {
  /** Stable key identifying which page registered this context. */
  key: string;
  mood?: PhinMood;
  /** Active class context (e.g. student class workspace or mentor teaching workspace). */
  classId?: number | null;
  classNameLabel?: string;
  partnerName?: string;
  /** Avoid overlapping bottom-right chat composer buttons on full-screen messaging tabs. */
  avoidBottomRightComposer?: boolean;
  /** Hide duplicate embedded chat entry when already standing inside the full-page chat tab. */
  hideChatEntry?: boolean;
  /** Keep the floating Phin off a focused activity screen (a quiz, a dictation), where it would cover its buttons. */
  hideDock?: boolean;
  /** Optional handler to expand from the floating chat into the full class Q&A tab. */
  onExpandFullChat?: () => void;

  /* Student overview agenda context */
  greetingName?: string;
  agendaItems?: AgendaItem[];
  freeText?: string;
  tips?: string[];

  /* Student class guide / tour context */
  guideKey?: string;
  noteLine?: string;
  tipText?: string;
  steps?: PhinGuideStep[];
  primaryAction?: { label: string; icon?: ReactNode; onClick: () => void };
}

interface StoredDockState {
  ownerId: number | null;
  open: boolean;
  view: PhinDockView;
  selectedClassId: number | null;
  selectedStudentId: number | null;
}

interface PhinDockContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  view: PhinDockView;
  setView: (view: PhinDockView) => void;
  selectedClassId: number | null;
  setSelectedClassId: (classId: number | null) => void;
  selectedStudentId: number | null;
  setSelectedStudentId: (studentId: number | null) => void;
  pageContext: PhinPageContextData | null;
}

const DEFAULTS = {
  open: false,
  view: "menu" as PhinDockView,
  selectedClassId: null as number | null,
  selectedStudentId: null as number | null,
};

const PhinDockContext = createContext<PhinDockContextValue | null>(null);
const PhinPageSetterContext = createContext<
  ((ctx: PhinPageContextData | null) => void) | null
>(null);

/**
 * Root state provider for the global swimming Phin companion dock.
 * Persists open/view/selected conversation across route transitions and resets on account change.
 */
export function PhinDockProvider({ children }: { children: ReactNode }) {
  const userId = useOptionalAuth()?.user?.id ?? null;
  const [stored, setStored] = useState<StoredDockState>({
    ownerId: userId,
    ...DEFAULTS,
  });
  const [pageContext, setPageContext] = useState<PhinPageContextData | null>(
    null,
  );

  if (stored.ownerId !== userId) {
    setStored({ ownerId: userId, ...DEFAULTS });
  }
  const current = stored.ownerId === userId ? stored : { ...DEFAULTS };

  const update = useCallback(
    (patch: Partial<Omit<StoredDockState, "ownerId">>) => {
      setStored((prev) => ({
        ...(prev.ownerId === userId ? prev : { ...DEFAULTS }),
        ownerId: userId,
        ...patch,
      }));
    },
    [userId],
  );

  const toggleOpen = useCallback(() => {
    setStored((prev) => {
      const base = prev.ownerId === userId ? prev : { ...DEFAULTS };
      const nextOpen = !base.open;
      return {
        ...base,
        ownerId: userId,
        open: nextOpen,
        view: nextOpen ? "menu" : base.view,
      };
    });
  }, [userId]);

  const value = useMemo<PhinDockContextValue>(
    () => ({
      open: current.open,
      setOpen: (open) => update({ open }),
      toggleOpen,
      view: current.view,
      setView: (view) => update({ view }),
      selectedClassId: current.selectedClassId,
      setSelectedClassId: (selectedClassId) => update({ selectedClassId }),
      selectedStudentId: current.selectedStudentId,
      setSelectedStudentId: (selectedStudentId) =>
        update({ selectedStudentId }),
      pageContext,
    }),
    [
      current.open,
      current.view,
      current.selectedClassId,
      current.selectedStudentId,
      pageContext,
      toggleOpen,
      update,
    ],
  );

  return (
    <PhinPageSetterContext.Provider value={setPageContext}>
      <PhinDockContext.Provider value={value}>
        {children}
      </PhinDockContext.Provider>
    </PhinPageSetterContext.Provider>
  );
}

export function usePhinDock(): PhinDockContextValue {
  const value = useContext(PhinDockContext);
  if (!value) {
    throw new Error("usePhinDock must be used inside PhinDockProvider.");
  }
  return value;
}

/**
 * Zero-DOM helper component that registers contextual page data into the global
 * swimming Phin dock while mounted and clears it cleanly on unmount.
 * Uses `syncKey` to avoid cascading re-renders from inline callback references.
 */
export function PhinPageContextBridge({
  data,
  syncKey,
}: {
  data: PhinPageContextData;
  syncKey: string;
}) {
  const setPageContext = useContext(PhinPageSetterContext);
  const dataRef = useRef(data);

  useEffect(() => {
    dataRef.current = data;
  });

  useEffect(() => {
    if (!setPageContext) return;
    setPageContext(dataRef.current);
  }, [setPageContext, syncKey]);

  useEffect(() => {
    if (!setPageContext) return;
    return () => {
      setPageContext(null);
    };
  }, [setPageContext]);

  return null;
}
