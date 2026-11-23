import { useTranslation as useReactTranslation } from "react-i18next";
import type { Namespace } from "i18next";
import { namespaces } from "./config";

export function useTranslation<N extends Namespace = typeof namespaces>(
  namespace?: N,
) {
  return useReactTranslation<N>((namespace ?? namespaces) as N);
}
export { changeLanguage, getLanguage, getLocale, i18n } from "./config";
export { useLanguage } from "./useLanguage";
export type { Language } from "./preferences";
