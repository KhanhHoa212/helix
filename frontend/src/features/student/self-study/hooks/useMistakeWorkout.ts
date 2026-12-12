import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import type { AiReviewQuestion } from "@/features/student/ai-practice/types";

const NO_QUESTIONS: AiReviewQuestion[] = [];

/**
 * The review set built from the student's recorded mistakes. Every set costs one AI call, so this is the only place that asks
 * for one: a set is named by its speaking session and a number that grows when another set is wanted. The query shares the
 * request in flight and only returns the data of the set it names, so a late reply cannot replace the set on screen.
 */
export function useMistakeWorkout(
  fromSessionId: number | null,
  topic: string | null = null,
) {
  const [setNumber, setSetNumber] = useState(0);

  const query = useQuery({
    // Not under "self-study" or "ai-practice": refreshing the student's data must never write a new set while one is
    // being answered.
    queryKey: ["mistake-workout", fromSessionId, topic, setNumber],
    queryFn: () =>
      aiPracticeApi.generateMistakeWorkout({
        mode: "adaptive_mix",
        fromSessionId: fromSessionId ?? undefined,
        topic: topic ?? undefined,
      }),
    staleTime: Infinity,
    // A set lives as long as this page shows it: leaving it drops it.
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

  return {
    questions: query.data?.questions ?? NO_QUESTIONS,
    /** The set's protected answer key: each check and the answers are sent back with it. */
    workoutToken: query.data?.workoutToken ?? null,
    /** The topic whose mistakes come first, when the set has some of them. */
    firstTopic: query.data?.topic ?? null,
    isGenerating: query.isFetching,
    error: query.isError && !query.isFetching ? query.error : null,
    setKey: `${fromSessionId ?? ""}:${topic ?? ""}:${setNumber}`,
    askForNewSet: () => setSetNumber((current) => current + 1),
  };
}
