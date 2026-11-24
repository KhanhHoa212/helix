import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/shared/i18n";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { proficiencySummaryApi } from "./api/proficiencySummaryApi";

const queryKey = (language: string) => ["proficiency-summary", language];

/**
 * The student's proficiency review, shared by the overview card and the skill cards. A missing or out-of-date review is requested once
 * per language and visit; a review another request is writing is looked at again until it is done; a current one costs no AI call.
 */
export function useProficiencySummary(enabled: boolean) {
  const language = useLanguage();
  const queryClient = useQueryClient();
  const requested = useRef(new Set<string>());

  const query = useQuery({
    queryKey: queryKey(language),
    queryFn: () => proficiencySummaryApi.get(language),
    enabled,
    staleTime: 30000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
    refetchInterval: (current) =>
      current.state.data?.status === "Generating" ? 4000 : false,
  });
  const generate = useMutation({
    mutationFn: () => proficiencySummaryApi.generate(language),
    onSuccess: (view) => queryClient.setQueryData(queryKey(language), view),
  });

  const status = query.data?.status;
  useEffect(() => {
    if (
      (status === "Missing" || status === "Stale") &&
      !requested.current.has(language)
    ) {
      requested.current.add(language);
      generate.mutate();
    }
    // generate.mutate is stable; asking once per language and visit is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, language]);

  const view = query.data;
  return {
    query,
    view,
    writing: generate.isPending || view?.status === "Generating",
    retry: () => generate.mutate(),
  };
}

export type ProficiencySummaryState = ReturnType<typeof useProficiencySummary>;
