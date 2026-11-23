import { useSearchParams } from "react-router-dom";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";

type FilterParsers<T> = { [K in keyof T]: (raw: string | null) => T[K] };

/**
 * List filters + server page kept in the URL (AGENTS §8), so refresh and browser
 * Back restore the same view. Values equal to their default are omitted from the
 * URL; unrelated query params (e.g. `create`) are preserved. Any filter change
 * resets the page to 1. An out-of-range page is clamped by the shared
 * `Pagination` component once the response arrives.
 */
export function useUrlListState<T extends Record<string, string>>(
  parsers: FilterParsers<T>,
  defaults: T,
) {
  const [params, setParams] = useSearchParams();

  const filters = Object.fromEntries(
    Object.keys(parsers).map((key) => [key, parsers[key](params.get(key))]),
  ) as unknown as T;
  const requestedPage = Number(params.get("page"));
  const pageNumber =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const pageSize =
    PAGE_SIZE_OPTIONS.find((size) => size === Number(params.get("pageSize"))) ??
    DEFAULT_PAGE_SIZE;

  const write = (patch: Partial<T>, page: number, size: number) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch)) {
          if (!value || value === defaults[key]) next.delete(key);
          else next.set(key, value);
        }
        if (page > 1) next.set("page", String(page));
        else next.delete("page");
        if (size !== DEFAULT_PAGE_SIZE) next.set("pageSize", String(size));
        else next.delete("pageSize");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  // Controls may echo their current value (e.g. on mount); only a real change resets the page.
  const changes = (patch: Partial<T>) =>
    Object.entries(patch).some(
      ([key, value]) => (value ?? "") !== filters[key],
    );

  return {
    filters,
    pageNumber,
    pageSize,
    setFilters: (patch: Partial<T>) => {
      if (changes(patch)) write(patch, 1, pageSize);
    },
    resetFilters: () => {
      if (changes(defaults)) write(defaults, 1, pageSize);
    },
    setPageNumber: (page: number) => write({}, page, pageSize),
    setPageSize: (size: number) => write({}, 1, size),
  };
}

/** Parser for a value that must be one of a closed set; anything else is the empty default. */
export const oneOf =
  <V extends string>(allowed: readonly V[]) =>
  (raw: string | null): V | "" =>
    allowed.includes(raw as V) ? (raw as V) : "";

/** Parser for free text. */
export const text = (raw: string | null) => raw ?? "";
