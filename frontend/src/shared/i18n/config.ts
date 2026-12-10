import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import vi from "./locales/vi.json";
import {
  isLanguage,
  readLanguage,
  saveLanguage,
  type Language,
} from "./preferences";

export const resources = { en, vi };
/** Keep the public switch off until every business workflow is translated.
 * Development builds provide a preview; production needs an explicit opt-in.
 */
export const vietnameseUiEnabled =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_VI_UI === "true";
export const namespaces = [
  "common",
  "navigation",
  "auth",
  "public",
  "validation",
  "errors",
  "academic",
  "notifications",
  "account",
  "materials",
  "timetable",
  "overview",
  "imports",
  "monitoring",
  "assessments",
  "hopeRep",
  "mentor",
  "studentSession",
  "classSpace",
  "studentGuide",
  "attendanceHistory",
  "attendanceSheet",
  "studentAssignments",
  "studentHome",
  "selfStudy",
  "pond",
  "vocab",
  "admin",
  "classAssistant",
  "phinDock",
] as const;

/** Bundled resources keep a language switch synchronous: no form suspension. */
export const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  lng: vietnameseUiEnabled ? readLanguage() : "en",
  supportedLngs: vietnameseUiEnabled ? ["en", "vi"] : ["en"],
  fallbackLng: "en",
  defaultNS: "common",
  ns: [...namespaces],
  initAsync: false,
  returnNull: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

export const translate = i18n.getFixedT(null, namespaces);

export function getLanguage(): Language {
  return i18n.resolvedLanguage === "vi" ? "vi" : "en";
}

export function getLocale(): "en-GB" | "vi-VN" {
  return getLanguage() === "vi" ? "vi-VN" : "en-GB";
}

export function syncDocumentLanguage(): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = getLanguage();
  }
}

export async function changeLanguage(language: Language): Promise<void> {
  if (!isLanguage(language) || (language === "vi" && !vietnameseUiEnabled))
    return;
  await i18n.changeLanguage(language);
  saveLanguage(language);
}

i18n.on("languageChanged", syncDocumentLanguage);
syncDocumentLanguage();
