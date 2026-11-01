import { useSyncExternalStore } from "react";
import { getLanguage, i18n } from "./config";
import { subscribeLanguagePreference } from "./preferences";

function subscribe(notify: () => void) {
  i18n.on("languageChanged", notify);
  const unsubscribe = subscribeLanguagePreference((language) => {
    if (language !== getLanguage()) void i18n.changeLanguage(language);
  });
  return () => {
    i18n.off("languageChanged", notify);
    unsubscribe();
  };
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}
