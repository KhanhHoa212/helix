import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { stripLeadingQuestionNumber } from "../utils/questionPrompt";
import {
  adaptivePlacementApi,
  type PlacementReviewItem,
} from "../api/adaptivePlacementApi";

export function PlacementResultDetails({ attemptId }: { attemptId: number }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage?.startsWith("vi") ? "vi" : "en";
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [evidenceItem, setEvidenceItem] = useState<number | null>(null);
  const feedbackKey = ["placement-feedback", attemptId, language];
  const feedback = useQuery({
    queryKey: feedbackKey,
    queryFn: async () => {
      const status = await adaptivePlacementApi.feedbackStatus(
        attemptId,
        language,
      );
      return status.status === "Pending"
        ? adaptivePlacementApi.feedback(attemptId, language)
        : status;
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      query.state.data?.status === "Generating" ? 2000 : false,
  });
  const regenerate = useMutation({
    mutationFn: () => adaptivePlacementApi.feedback(attemptId, language),
    onSuccess: (value) => cache.setQueryData(feedbackKey, value),
  });
  const review = useQuery({
    queryKey: ["placement-review", attemptId],
    queryFn: () => adaptivePlacementApi.review(attemptId),
    enabled: open,
    retry: 1,
  });
  useEffect(() => {
    if (!open || !review.data || evidenceItem === null) return;
    document
      .getElementById(`placement-review-${evidenceItem}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [open, review.data, evidenceItem]);
  const content = feedback.data?.content;
  const failure =
    feedback.isError ||
    feedback.data?.status === "Failed" ||
    regenerate.isError;
  return (
    <div className="mt-6 space-y-5 border-t border-slate-100 pt-6">
      <section className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-5">
        <h3 className="font-semibold text-slate-900">
          {t("assessments:adaptive.aiTitle")}
        </h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {t("assessments:adaptive.aiHelp")}
        </p>
        {content ? (
          <div className="mt-4 space-y-4 text-sm leading-6 text-slate-700">
            <p className="whitespace-pre-wrap text-[15px] leading-7 text-slate-800">
              {content.summary}
            </p>
            {!!content.strengths.length && (
              <div>
                <h4 className="font-semibold text-slate-900">
                  {t("assessments:adaptive.strengths")}
                </h4>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {content.strengths.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h4 className="font-semibold text-slate-900">
                {t("assessments:adaptive.practiceNext")}
              </h4>
              <ol className="mt-1 list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-indigo-700">
                {content.practiceSuggestions.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ol>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900">
                {t("assessments:adaptive.examplesTitle")}
              </h4>
              {content.evidence.map((item, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-indigo-100 bg-white p-3"
                >
                  {(item.skillCode || item.correct != null) && (
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                      {item.skillCode && (
                        <span className="font-semibold text-slate-500">
                          {t(`assessments:adaptive.skills.${item.skillCode}`)}
                        </span>
                      )}
                      {item.correct != null && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${item.correct ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}
                        >
                          {item.correct
                            ? t("assessments:adaptive.outcomeCorrect")
                            : t("assessments:adaptive.outcomeIncorrect")}
                        </span>
                      )}
                    </div>
                  )}
                  {item.question && (
                    <p className="break-words font-medium text-slate-900">
                      {item.question}
                    </p>
                  )}
                  {item.yourAnswer && (
                    <p className="mt-1 text-[13px] text-slate-600">
                      {t("assessments:adaptive.yourAnswer")}:{" "}
                      <strong className="break-words">{item.yourAnswer}</strong>
                      {item.correct === false && item.correctAnswer && (
                        <>
                          {" · "}
                          {t("assessments:adaptive.correctAnswer")}:{" "}
                          <strong className="break-words">
                            {item.correctAnswer}
                          </strong>
                        </>
                      )}
                    </p>
                  )}
                  <p className="mt-1.5">{item.observation}</p>
                  <button
                    className="mt-1 font-semibold text-sky-700 hover:underline"
                    onClick={() => {
                      setOpen(true);
                      setEvidenceItem(item.itemId);
                    }}
                  >
                    {t("assessments:adaptive.viewEvidence")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            className="mt-4 text-sm leading-6 text-slate-600"
            role={
              failure && feedback.data?.errorCode !== "ADAPTIVE_NO_EVIDENCE"
                ? "alert"
                : "status"
            }
          >
            <p>
              {failure
                ? t(
                    feedback.data?.errorCode === "ADAPTIVE_AI_NOT_CONFIGURED"
                      ? "assessments:adaptive.aiNotConfigured"
                      : feedback.data?.errorCode === "ADAPTIVE_NO_EVIDENCE"
                        ? "assessments:adaptive.aiNoEvidence"
                        : "assessments:adaptive.aiFailed",
                  )
                : t("assessments:adaptive.aiLoading")}
            </p>
            {failure && feedback.data?.errorCode !== "ADAPTIVE_NO_EVIDENCE" && (
              <Button
                variant="outline"
                isLoading={regenerate.isPending}
                onClick={() => regenerate.mutate()}
              >
                {t("assessments:adaptive.retry")}
              </Button>
            )}
          </div>
        )}
      </section>
      <section>
        <button
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left font-semibold text-slate-900"
          aria-expanded={open}
          aria-controls="placement-answer-review"
          onClick={() => setOpen((value) => !value)}
        >
          <span>{t("assessments:adaptive.reviewTitle")}</span>
          <span aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
        {open && (
          <div id="placement-answer-review" className="mt-4 space-y-5">
            <p className="text-sm leading-6 text-slate-500">
              {t("assessments:adaptive.reviewHelp")}
            </p>
            {review.isPending && (
              <p role="status">{t("assessments:adaptive.loading")}</p>
            )}
            {review.isError && (
              <div role="alert">
                <p>{t("assessments:adaptive.reviewError")}</p>
                <Button variant="outline" onClick={() => void review.refetch()}>
                  {t("assessments:adaptive.retry")}
                </Button>
              </div>
            )}
            {review.data?.map((question, index, all) => (
              <div key={question.itemId} className="space-y-3">
                {all[index - 1]?.blockId !== question.blockId && (
                  <>
                    {question.passage && (
                      <div className="whitespace-pre-wrap rounded-xl bg-sky-50 p-4 text-sm leading-7">
                        {question.passage}
                      </div>
                    )}
                    {question.hasAudio && (
                      <ReviewAudio
                        attemptId={attemptId}
                        blockId={question.blockId}
                      />
                    )}
                    {question.transcript && (
                      <details className="rounded-xl border border-slate-200 p-4 text-sm leading-6">
                        <summary className="cursor-pointer font-semibold">
                          {t("assessments:adaptive.transcript")}
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap">
                          {question.transcript}
                        </p>
                      </details>
                    )}
                  </>
                )}
                <ReviewQuestion question={question} number={index + 1} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ReviewQuestion({
  question,
  number,
}: {
  question: PlacementReviewItem;
  number: number;
}) {
  const { t } = useTranslation();
  return (
    <article
      id={`placement-review-${question.itemId}`}
      className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
        <span>
          {t(`assessments:adaptive.skills.${question.skillCode}`)} ·{" "}
          {question.targetCefr}
        </span>
        <span>
          {question.earned === null
            ? t("assessments:adaptive.unanswered")
            : `${formatNumber(question.earned)} / ${formatNumber(question.maximum)}`}
        </span>
      </div>
      <h4 className="mt-2 whitespace-pre-wrap break-words font-semibold leading-7 text-slate-900">
        {formatNumber(number)}. {stripLeadingQuestionNumber(question.prompt)}
      </h4>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {question.options.map((option) => {
          const correct = question.correctKeys.includes(option.optionKey);
          const chosen = question.selectedKeys.includes(option.optionKey);
          return (
            <div
              key={option.optionKey}
              className={`min-w-0 rounded-xl border p-3 text-sm leading-6 ${correct ? "border-emerald-200 bg-emerald-50" : chosen ? "border-red-200 bg-red-50" : "border-slate-200"}`}
            >
              <p className="break-words">{option.content}</p>
              {(correct || chosen) && (
                <p className="mt-1 text-xs font-semibold">
                  {[
                    correct ? t("assessments:adaptive.correctAnswer") : "",
                    chosen ? t("assessments:adaptive.yourAnswer") : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-600">
        {question.explanation?.rationale ||
          t("assessments:adaptive.noExplanation")}
      </p>
      {question.explanation?.evidenceQuote && (
        <blockquote className="mt-2 border-l-2 border-sky-300 pl-3 text-sm leading-6 text-slate-500">
          {question.explanation?.evidenceQuote}
        </blockquote>
      )}
    </article>
  );
}

function ReviewAudio({
  attemptId,
  blockId,
}: {
  attemptId: number;
  blockId: number;
}) {
  const { t } = useTranslation();
  const audio = useMutation({
    mutationFn: () => adaptivePlacementApi.reviewAudio(attemptId, blockId),
  });
  return (
    <div className="rounded-xl bg-sky-50 p-4">
      <Button
        variant="outline"
        isLoading={audio.isPending}
        onClick={() => audio.mutate()}
      >
        {t("assessments:adaptive.listenAgain")}
      </Button>
      {audio.data && (
        <audio
          controls
          className="mt-3 w-full"
          src={audio.data}
          aria-label={t("assessments:adaptive.audio")}
        />
      )}
      {audio.isError && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {t("assessments:adaptive.reviewError")}
        </p>
      )}
    </div>
  );
}
