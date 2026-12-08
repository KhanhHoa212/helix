import { useEffect, useRef, useState } from "react";
import { Button, Field, fieldControlClassName } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { gradesApi } from "@/features/grades/api/gradesApi";
import { pageCount, useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatDateTime } from "@/shared/utils/date";

export function SubmissionComments({
  embedded = false,
  submissionId,
  onDirtyChange,
  onBusyChange,
}: {
  embedded?: boolean;
  submissionId: number;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const posting = useRef(false);
  useEffect(() => {
    onDirtyChange?.(busy || Boolean(text.trim()));
  }, [busy, text, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const resource = useApiResource(
    (signal) => gradesApi.comments(submissionId, page, { signal }),
    [submissionId, page],
    {
      queryKey: ["submission-comments", submissionId, page],
      staleTime: 30_000,
    },
  );
  async function send() {
    if (posting.current || !text.trim()) return;
    posting.current = true;
    setBusy(true);
    setError("");
    try {
      await gradesApi.postComment(submissionId, text.trim());
      setText("");
      const lastPage = Math.max(
        1,
        Math.ceil(((resource.data?.totalCount ?? 0) + 1) / 10),
      );
      if (lastPage === page) resource.reload();
      else setPage(lastPage);
    } catch (e) {
      setError(getErrorMessage(normalizeApiError(e)));
    } finally {
      posting.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={t("common:discussion.title")}
      className={
        embedded
          ? "min-w-0 space-y-4 border-t border-line bg-surface p-4 sm:p-5"
          : "min-w-0 space-y-4 rounded-xl border border-line bg-surface p-4"
      }
    >
      <div>
        <h3 className="text-base font-semibold text-ink">
          {t("common:discussion.title")}
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
          {t("common:discussion.hint")}
        </p>
      </div>
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          {resource.data?.items.length ? (
            <ol className="divide-y divide-line">
              {resource.data.items.map((comment) => (
                <li key={comment.id} className="min-w-0 py-3 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      <strong className="font-semibold text-ink">
                        {comment.authorName}
                      </strong>{" "}
                      ·{" "}
                      {t(
                        comment.authorRole === "Mentor"
                          ? "common:discussion.mentor"
                          : "common:discussion.student",
                      )}
                    </span>
                    <time dateTime={comment.createdAt}>
                      {formatDateTime(comment.createdAt)}
                    </time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink [overflow-wrap:anywhere]">
                    {comment.text}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-muted">
              {t("common:discussion.empty")}
            </p>
          )}
          <Pagination
            page={page}
            totalPages={pageCount(resource.data)}
            totalCount={resource.data?.totalCount}
            pageSize={10}
            disabled={busy}
            onChange={setPage}
          />
        </>
      )}
      <Field label={t("common:discussion.message")}>
        <textarea
          className={fieldControlClassName}
          rows={3}
          maxLength={2000}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button
          type="button"
          disabled={
            busy || resource.loading || !text.trim() || !!resource.error
          }
          onClick={() => void send()}
        >
          {t(busy ? "common:actions.working" : "common:discussion.send")}
        </Button>
      </div>
    </section>
  );
}
