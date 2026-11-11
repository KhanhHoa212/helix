import { useMemo } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { catalogApi } from "../api/catalogApi";
import { catalogPreviewStore } from "../preview/catalogPreviewStore";
import type {
  CatalogBankType,
  CatalogTaxonomySummaryDto,
} from "../types/catalog";
import type { CatalogDirectoryFilters } from "./catalogDirectoryModel";
import type { CatalogEditorLookups } from "../editor/catalogLookups";
import { catalogLookupsFromSummary } from "../editor/catalogLookups";
import type { PagedResponse } from "@/shared/types/api";
import type { CatalogEntryDto } from "../types/catalog";

const emptySummary = (
  bankType: CatalogBankType,
): CatalogTaxonomySummaryDto => ({
  bankId: 0,
  bankType,
  bankName: "",
  protectedPurpose: bankType === "Placement" ? "Placement" : "None",
  totalItems: 0,
  approvedCount: 0,
  inReviewCount: 0,
  draftCount: 0,
  needsChangesCount: 0,
  studentVisibilityReady: false,
  skills: [],
});

export function useCatalogData(
  bank: CatalogBankType,
  filters: CatalogDirectoryFilters,
  preview: boolean,
) {
  const { i18n } = useTranslation();
  const mode = preview ? "preview" : "live";
  const taxonomyQuery = useQuery({
    queryKey: ["question-catalog", mode, "taxonomy", bank],
    queryFn: () =>
      preview
        ? catalogPreviewStore.getTaxonomySummary(bank)
        : catalogApi.getSummary(bank),
    initialData: preview
      ? () => catalogPreviewStore.getInitialTaxonomySnapshot(bank)
      : undefined,
    staleTime: preview ? undefined : 15_000,
  });
  const other = bank === "Placement" ? "Practice" : "Placement";
  const otherTaxonomyQuery = useQuery({
    queryKey: ["question-catalog", mode, "taxonomy", other],
    queryFn: () =>
      preview
        ? catalogPreviewStore.getTaxonomySummary(other)
        : catalogApi.getSummary(other),
    initialData: preview
      ? () => catalogPreviewStore.getInitialTaxonomySnapshot(other)
      : undefined,
    staleTime: preview ? undefined : 30_000,
  });
  const entriesQuery = useInfiniteQuery({
    queryKey: ["question-catalog", mode, "entries", filters],
    initialPageParam: 1,
    queryFn: async ({
      pageParam,
      signal,
    }): Promise<PagedResponse<CatalogEntryDto>> => {
      if (!preview) return catalogApi.getDirectory(filters, pageParam, signal);
      const items = await catalogPreviewStore.getEntries(filters);
      return {
        items,
        totalCount: items.length,
        pageNumber: 1,
        pageSize: Math.max(1, items.length),
        totalPages: 1,
        hasNextPage: false,
      };
    },
    getNextPageParam: (last) =>
      last.hasNextPage ? last.pageNumber + 1 : undefined,
    initialData: preview
      ? () => {
          const items = catalogPreviewStore.getInitialEntriesSnapshot(filters);
          const page: PagedResponse<CatalogEntryDto> = {
            items,
            totalCount: items.length,
            pageNumber: 1,
            pageSize: Math.max(1, items.length),
            totalPages: 1,
            hasNextPage: false,
          };
          return { pages: [page], pageParams: [1] };
        }
      : undefined,
    enabled: preview || !taxonomyQuery.isError,
  });
  // Empty values support hook calculations only. The live page renders loading/error
  // until data exists; failed requests are never presented as zero records or sample data.
  const taxonomy = useMemo(
    () => taxonomyQuery.data ?? emptySummary(bank),
    [bank, taxonomyQuery.data],
  );
  const language = i18n.resolvedLanguage ?? i18n.language;
  const lookups = useMemo<CatalogEditorLookups>(() => {
    return catalogLookupsFromSummary(taxonomy, language, !preview);
  }, [taxonomy, language, preview]);
  return { taxonomyQuery, otherTaxonomyQuery, entriesQuery, taxonomy, lookups };
}
