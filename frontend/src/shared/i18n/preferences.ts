export type Language = "en" | "vi";

export const LANGUAGE_STORAGE_KEY = "helix.ui.language.v1";

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "vi";
}

/** UI preference only. Never store account, token or business data here. */
export function readLanguage(): Language {
  try {
    if (typeof window === "undefined") return "en";
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(saved) ? saved : "en";
  } catch {
    return "en";
  }
}

export function saveLanguage(language: Language): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    }
  } catch {
    // Private browsing/storage policy must not prevent switching this session.
  }
}

export function subscribeLanguagePreference(
  receive: (language: Language) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = (event: StorageEvent) => {
    if (event.key !== LANGUAGE_STORAGE_KEY || !isLanguage(event.newValue))
      return;
    try {
      if (event.storageArea === window.localStorage) receive(event.newValue);
    } catch {
      // Storage can become unavailable after a policy/privacy setting changes.
    }
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

const POND_SOUND_STORAGE_KEY = "helix.pond.sound.v1";

/** UI preference only: whether pond celebration sounds may play on this device. */
export function readPondSoundEnabled(): boolean {
  try {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(POND_SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function savePondSoundEnabled(enabled: boolean): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        POND_SOUND_STORAGE_KEY,
        enabled ? "on" : "off",
      );
    }
  } catch {
    // The current session can still change sound without storage permission.
  }
}

const guideStorageKey = (key: string) => `helix.student.guide.${key}.v1`;

/** UI preference only: whether Phin's walkthrough for a student page was already shown here. */
export function readGuideSeen(key: string): boolean {
  try {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(guideStorageKey(key)) === "seen";
  } catch {
    return true;
  }
}

export function saveGuideSeen(key: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(guideStorageKey(key), "seen");
    }
  } catch {
    // Without storage the walkthrough simply shows again next visit.
  }
}
