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
