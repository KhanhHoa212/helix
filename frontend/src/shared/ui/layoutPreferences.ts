import { useSyncExternalStore } from "react";

export type UiTheme = "light" | "paper" | "dusk" | "lagoon";
export type NavLayoutMode = "header" | "sidebar";

const THEME_STORAGE_KEY = "helix.ui.theme.v1";
const NAV_LAYOUT_STORAGE_KEY = "helix.ui.navLayout.v1";
const PREF_OWNER_STORAGE_KEY = "helix.ui.prefOwner.v1";
const THEME_EVENT = "helix:ui-theme-change";
const NAV_LAYOUT_EVENT = "helix:ui-nav-layout-change";

const THEME_META_COLOR: Record<UiTheme, string> = {
  light: "#075985",
  paper: "#f2ece1",
  dusk: "#0c121e",
  lagoon: "#071416",
};

let activeUserScope: string | null = null;
let lastSyncedScopeKey: string | null = null;

export interface ServerUiPreferences {
  uiTheme?: string | null;
  navLayout?: string | null;
}

function scopedKey(baseKey: string, userScope: string | null): string {
  return userScope ? `${baseKey}:u:${userScope}` : baseKey;
}

function normalizeStoredTheme(raw: string | null): UiTheme | null {
  if (raw === "graphite") return "lagoon";
  if (raw === "mist") return "paper";
  return isUiTheme(raw) ? raw : null;
}

export function isUiTheme(value: unknown): value is UiTheme {
  return (
    value === "light" ||
    value === "paper" ||
    value === "dusk" ||
    value === "lagoon"
  );
}

export function isNavLayoutMode(value: unknown): value is NavLayoutMode {
  return value === "header" || value === "sidebar";
}

/** UI layout preference only. Never store account, token, or business data here. */
export function readNumericLayoutPreference(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  } catch {
    return fallback;
  }
}

/** UI layout preference only. Never store account, token, or business data here. */
export function writeNumericLayoutPreference(key: string, value: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // Private browsing or quota limits must not block resizing the workspace.
  }
}

/**
 * Bind UI-only theme and navigation shell preferences to the signed-in user ID.
 * Database-backed server preferences (when present) take precedence so settings roam
 * across browsers/devices, while localStorage stays synchronized for flicker-free reloads.
 */
export function setPreferenceUserScope(
  userId: number | null,
  serverPrefs?: ServerUiPreferences | null,
): void {
  const nextScope =
    typeof userId === "number" && Number.isFinite(userId)
      ? String(userId)
      : null;
  const serverTheme = normalizeStoredTheme(serverPrefs?.uiTheme ?? null);
  const serverLayout = isNavLayoutMode(serverPrefs?.navLayout)
    ? serverPrefs.navLayout
    : null;
  const syncKey = `${nextScope ?? "anon"}|${serverTheme ?? ""}|${serverLayout ?? ""}`;
  if (activeUserScope === nextScope && lastSyncedScopeKey === syncKey) return;

  activeUserScope = nextScope;
  lastSyncedScopeKey = syncKey;
  if (typeof window === "undefined") return;

  const theme = serverTheme ?? readUiTheme();
  const navLayout = serverLayout ?? readStoredNavLayout();
  try {
    if (nextScope) {
      if (serverTheme) {
        window.localStorage.setItem(
          scopedKey(THEME_STORAGE_KEY, nextScope),
          serverTheme,
        );
      }
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      if (serverLayout) {
        window.localStorage.setItem(
          scopedKey(NAV_LAYOUT_STORAGE_KEY, nextScope),
          serverLayout,
        );
      }
      if (navLayout) {
        window.localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, navLayout);
      } else {
        window.localStorage.removeItem(NAV_LAYOUT_STORAGE_KEY);
      }
      window.localStorage.setItem(PREF_OWNER_STORAGE_KEY, nextScope);
    }
  } catch {
    // Storage policies must not interrupt session transitions.
  }
  applyUiTheme(theme, true);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
  window.dispatchEvent(
    new CustomEvent(NAV_LAYOUT_EVENT, { detail: navLayout }),
  );
}

/** UI preference only: active visual theme (daylight, warm paper, ocean dusk, or signature reef). */
export function readUiTheme(): UiTheme {
  if (typeof window === "undefined") return "light";
  try {
    if (activeUserScope) {
      const scoped = normalizeStoredTheme(
        window.localStorage.getItem(
          scopedKey(THEME_STORAGE_KEY, activeUserScope),
        ),
      );
      if (scoped) return scoped;
      const owner = window.localStorage.getItem(PREF_OWNER_STORAGE_KEY);
      if (owner && owner !== activeUserScope) return "light";
    }
    return (
      normalizeStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY)) ??
      "light"
    );
  } catch {
    return "light";
  }
}

export function applyUiTheme(
  theme: UiTheme,
  suppressTransitions = false,
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (suppressTransitions) {
    root.dataset.themeSwitching = "true";
  }
  if (theme === "light") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = theme;
  }
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) {
    meta.content = THEME_META_COLOR[theme];
  }
  if (suppressTransitions) {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        delete root.dataset.themeSwitching;
      });
    });
  }
}

export function writeUiTheme(theme: UiTheme): void {
  if (typeof window === "undefined") return;
  try {
    if (activeUserScope) {
      window.localStorage.setItem(
        scopedKey(THEME_STORAGE_KEY, activeUserScope),
        theme,
      );
      window.localStorage.setItem(PREF_OWNER_STORAGE_KEY, activeUserScope);
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private browsing or storage policies must not block switching theme for this session.
  }
  applyUiTheme(theme, true);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}

function subscribeTheme(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === THEME_STORAGE_KEY ||
      (activeUserScope &&
        event.key === scopedKey(THEME_STORAGE_KEY, activeUserScope))
    ) {
      applyUiTheme(readUiTheme(), true);
      onChange();
    }
  };
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useUiTheme(): [UiTheme, (next: UiTheme) => void] {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readUiTheme,
    () => "light" as UiTheme,
  );
  return [theme, writeUiTheme];
}

/** UI preference only: user's chosen navigation shell (header or sidebar), scoped per signed-in user. */
export function readStoredNavLayout(): NavLayoutMode | null {
  if (typeof window === "undefined") return null;
  try {
    if (activeUserScope) {
      const scoped = window.localStorage.getItem(
        scopedKey(NAV_LAYOUT_STORAGE_KEY, activeUserScope),
      );
      if (isNavLayoutMode(scoped)) return scoped;
      const owner = window.localStorage.getItem(PREF_OWNER_STORAGE_KEY);
      if (owner && owner !== activeUserScope) return null;
    }
    const raw = window.localStorage.getItem(NAV_LAYOUT_STORAGE_KEY);
    return isNavLayoutMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeNavLayout(mode: NavLayoutMode): void {
  if (typeof window === "undefined") return;
  try {
    if (activeUserScope) {
      window.localStorage.setItem(
        scopedKey(NAV_LAYOUT_STORAGE_KEY, activeUserScope),
        mode,
      );
      window.localStorage.setItem(PREF_OWNER_STORAGE_KEY, activeUserScope);
    }
    window.localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, mode);
  } catch {
    // Storage restriction must not block toggling shell layout in this session.
  }
  window.dispatchEvent(new CustomEvent(NAV_LAYOUT_EVENT, { detail: mode }));
}

function subscribeNavLayout(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === NAV_LAYOUT_STORAGE_KEY ||
      (activeUserScope &&
        event.key === scopedKey(NAV_LAYOUT_STORAGE_KEY, activeUserScope))
    ) {
      onChange();
    }
  };
  window.addEventListener(NAV_LAYOUT_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(NAV_LAYOUT_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useNavLayout(
  defaultMode: NavLayoutMode,
): [NavLayoutMode, (next: NavLayoutMode) => void] {
  const stored = useSyncExternalStore(
    subscribeNavLayout,
    readStoredNavLayout,
    () => null,
  );
  return [stored ?? defaultMode, writeNavLayout];
}

// Keep document theme aligned on client module load in case SSR or HMR hydrated without the head script.
if (typeof window !== "undefined") {
  applyUiTheme(readUiTheme(), false);
}
