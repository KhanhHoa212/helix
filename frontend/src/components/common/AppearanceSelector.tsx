import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, Moon, Sun, Waves } from "lucide-react";
import { accountApi } from "@/features/account/api/accountApi";
import type { UpdateAccountPreferencesInput } from "@/features/account/types";
import { useOptionalAuth } from "@/features/auth/AuthContext";
import { getAuthSessionVersion } from "@/shared/api/client";
import {
  useNavLayout,
  useUiTheme,
  type NavLayoutMode,
  type UiTheme,
} from "@/shared/ui/layoutPreferences";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

let queuedPrefPatch: UpdateAccountPreferencesInput = {};
let queuedPrefSession = -1;
let prefSyncRunning = false;
let prefSyncPending = false;

/**
 * Serialized, latest-wins preference sync to PostgreSQL that survives shell unmounts
 * (e.g. toggling between Header and Sidebar) and drops stale writes on account switch.
 */
function persistPreferencesToServer(patch: UpdateAccountPreferencesInput) {
  const version = getAuthSessionVersion();
  if (queuedPrefSession !== version) {
    queuedPrefPatch = {};
    queuedPrefSession = version;
  }
  queuedPrefPatch = { ...queuedPrefPatch, ...patch };
  prefSyncPending = true;
  if (prefSyncRunning) return;

  void (async () => {
    prefSyncRunning = true;
    try {
      while (prefSyncPending) {
        const expectedVersion = queuedPrefSession;
        const payload = queuedPrefPatch;
        queuedPrefPatch = {};
        prefSyncPending = false;
        if (getAuthSessionVersion() !== expectedVersion) break;
        try {
          await accountApi.updatePreferences(payload);
        } catch {
          // Keep local optimistic preference active if the server is temporarily unreachable.
        }
      }
    } finally {
      prefSyncRunning = false;
    }
  })();
}

const THEMES: ReadonlyArray<{
  id: UiTheme;
  canvas: string;
  card: string;
  cardBorder: string;
  bar: string;
  accent: string;
  secondaryAccent?: string;
  border: string;
  darkCheck?: boolean;
}> = [
  {
    id: "light",
    canvas: "linear-gradient(145deg, #dff1fe 0%, #f0f9ff 100%)",
    card: "#ffffff",
    cardBorder: "#d8e9f8",
    bar: "#64748b",
    accent: "#0d79c7",
    border: "#bfd9ef",
  },
  {
    id: "paper",
    canvas:
      "radial-gradient(circle at 20% 0%, rgba(217,119,6,0.12), transparent 65%), linear-gradient(145deg, #ede4d5 0%, #f5efe4 100%)",
    card: "#fffdf9",
    cardBorder: "#dfd3c0",
    bar: "#6b5d4f",
    accent: "#0f766e",
    secondaryAccent: "#d97706",
    border: "#d5c6b0",
  },
  {
    id: "dusk",
    canvas:
      "radial-gradient(circle at 20% 0%, rgba(56,189,248,0.18), transparent 65%), linear-gradient(155deg, #0a101b 0%, #0e1624 100%)",
    card: "#162032",
    cardBorder: "rgba(255, 255, 255, 0.1)",
    bar: "#cbd5e1",
    accent: "#38a3f1",
    border: "rgba(255, 255, 255, 0.12)",
  },
  {
    id: "lagoon",
    canvas:
      "radial-gradient(circle at 18% 0%, rgba(45,212,191,0.28), transparent 64%), radial-gradient(circle at 90% 100%, rgba(251,146,60,0.18), transparent 60%), linear-gradient(155deg, #061315 0%, #091d20 100%)",
    card: "#10262a",
    cardBorder: "rgba(220, 252, 248, 0.12)",
    bar: "#d2ebe8",
    accent: "#2dd4bf",
    secondaryAccent: "#fb923c",
    border: "rgba(94, 234, 212, 0.24)",
    darkCheck: true,
  },
];

const LAYOUTS: readonly NavLayoutMode[] = ["header", "sidebar"];

/**
 * Compact header popover letting any signed-in user switch between curated themes
 * (Light, Warm Paper, Ocean Dusk, Biolume Lagoon) and navigation shell (Top bar vs Sidebar).
 */
export default function AppearanceSelector({
  defaultNavLayout = "header",
  className,
}: {
  defaultNavLayout?: NavLayoutMode;
  className?: string;
}) {
  const { t } = useTranslation("common");
  const auth = useOptionalAuth();
  const [theme, setTheme] = useUiTheme();
  const [navLayout, setNavLayout] = useNavLayout(defaultNavLayout);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const handleSelectTheme = (next: UiTheme) => {
    setTheme(next);
    if (auth?.isAuthenticated) {
      auth.updateUserProfile({ uiTheme: next });
      persistPreferencesToServer({ uiTheme: next });
    }
  };

  const handleSelectNavLayout = (next: NavLayoutMode) => {
    setNavLayout(next);
    if (auth?.isAuthenticated) {
      auth.updateUserProfile({ navLayout: next });
      persistPreferencesToServer({ navLayout: next });
    }
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const TriggerIcon =
    theme === "light"
      ? Sun
      : theme === "paper"
        ? BookOpen
        : theme === "dusk"
          ? Moon
          : Waves;

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("appearance.label")}
        title={t("appearance.label")}
        className={cn(
          "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-ink-muted transition-colors duration-150 hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
          open && "border-line bg-surface-muted text-brand-700",
        )}
      >
        <TriggerIcon size={16} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("appearance.label")}
          className="appearance-popover absolute right-0 top-full z-50 mt-2.5 w-[298px] max-w-[calc(100vw-24px)] rounded-2xl border border-line bg-surface p-3.5 text-ink shadow-md"
        >
          <div className="space-y-2">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              {t("appearance.themeTitle")}
            </p>
            <div
              role="radiogroup"
              aria-label={t("appearance.themeTitle")}
              className="grid grid-cols-2 gap-2"
            >
              {THEMES.map((item) => {
                const active = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectTheme(item.id)}
                    className={cn(
                      "group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-1.5 text-center transition-[border-color,background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
                      active
                        ? "border-brand-600 bg-brand-50/60 ring-1 ring-brand-500/40"
                        : "border-line hover:border-line-dark hover:bg-surface-muted/60",
                    )}
                  >
                    {/* Explicit preview palette so swatches stay true-to-color regardless of active theme. */}
                    <span
                      aria-hidden="true"
                      className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg p-1.5"
                      style={{
                        background: item.canvas,
                        border: `1px solid ${item.border}`,
                      }}
                    >
                      <span className="flex items-center gap-1">
                        <span
                          className="h-1.5 w-4 rounded-full"
                          style={{ backgroundColor: item.accent }}
                        />
                        {item.secondaryAccent ? (
                          <span
                            className="h-1.5 w-2 rounded-full"
                            style={{ backgroundColor: item.secondaryAccent }}
                          />
                        ) : null}
                        <span
                          className="h-1.5 flex-1 rounded-full opacity-35"
                          style={{ backgroundColor: item.bar }}
                        />
                      </span>
                      <span
                        className="flex h-5 w-full items-center gap-1.5 rounded-[5px] px-1.5"
                        style={{
                          backgroundColor: item.card,
                          border: `1px solid ${item.cardBorder}`,
                        }}
                      >
                        <span
                          className="h-1.5 w-3/5 rounded-full opacity-75"
                          style={{ backgroundColor: item.bar }}
                        />
                        <span
                          className="ml-auto h-1.5 w-2.5 rounded-full"
                          style={{ backgroundColor: item.accent }}
                        />
                      </span>
                      {active && (
                        <span
                          className="absolute right-1 top-1 grid size-3.5 place-items-center rounded-full"
                          style={{
                            backgroundColor: item.accent,
                            color: item.darkCheck ? "#042f2e" : "#ffffff",
                          }}
                        >
                          <Check size={9} strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] leading-tight",
                        active
                          ? "font-semibold text-brand-700"
                          : "font-medium text-ink-muted group-hover:text-ink",
                      )}
                    >
                      {t(`appearance.themes.${item.id}`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3.5 space-y-2 border-t border-line pt-3">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              {t("appearance.layoutTitle")}
            </p>
            <div
              role="radiogroup"
              aria-label={t("appearance.layoutTitle")}
              className="grid grid-cols-2 gap-2"
            >
              {LAYOUTS.map((mode) => {
                const active = navLayout === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectNavLayout(mode)}
                    className={cn(
                      "group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-[border-color,background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
                      active
                        ? "border-brand-600 bg-brand-50 ring-1 ring-brand-500/30"
                        : "border-line hover:border-line-dark hover:bg-surface-muted",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-full overflow-hidden rounded-md border border-line-dark bg-surface-muted p-1"
                    >
                      {mode === "header" ? (
                        <span className="flex w-full flex-col gap-1">
                          <span
                            className="h-2 w-full rounded-[2px]"
                            style={{ backgroundColor: "var(--blue-500)" }}
                          />
                          <span className="grid flex-1 grid-cols-2 gap-1">
                            <span className="rounded-[2px] border border-line bg-surface" />
                            <span className="rounded-[2px] border border-line bg-surface" />
                          </span>
                        </span>
                      ) : (
                        <span className="flex w-full gap-1">
                          <span
                            className="h-full w-4 shrink-0 rounded-[2px]"
                            style={{ backgroundColor: "var(--blue-500)" }}
                          />
                          <span className="flex flex-1 flex-col gap-1">
                            <span className="h-1.5 w-full rounded-[2px] border border-line bg-surface" />
                            <span className="flex-1 rounded-[2px] border border-line bg-surface" />
                          </span>
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] leading-tight",
                        active
                          ? "font-semibold text-brand-700"
                          : "font-medium text-ink-muted group-hover:text-ink",
                      )}
                    >
                      {t(`appearance.layouts.${mode}`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
