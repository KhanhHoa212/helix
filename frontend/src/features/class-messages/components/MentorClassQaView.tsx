import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Paperclip, Search } from "lucide-react";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  classMessageKeys,
  classMessagesApi,
} from "@/features/class-messages/api/classMessagesApi";
import { ClassQaPanel } from "@/features/class-messages/components/ClassQaPanel";
import type { Session } from "@/features/sessions/types";
import { compactDateTime, useNow } from "@/features/student/home/homeTime";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

function initialsOf(name?: string) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MentorClassQaView({
  classId,
  initialStudentId,
}: {
  classId: number;
  initialStudentId?: number | null;
  sessions?: Session[];
}) {
  const { t } = useTranslation("classQa");
  const { t: tc } = useTranslation("classSpace");
  const now = useNow();
  const [search, setSearch] = useState("");
  const baseStudentId = initialStudentId ?? null;
  const [pickedOverride, setPickedOverride] = useState<{
    base: number | null;
    studentId: number;
  } | null>(null);
  const pickedStudentId =
    pickedOverride && pickedOverride.base === baseStudentId
      ? pickedOverride.studentId
      : baseStudentId;

  const dayLabels = useMemo(
    () => ({
      today: tc("today"),
      tomorrow: tc("tomorrow"),
      yesterday: tc("yesterday"),
    }),
    [tc],
  );

  const threadsQuery = useQuery({
    queryKey: classMessageKeys.threads(classId),
    queryFn: ({ signal }) => classMessagesApi.getThreads(classId, signal),
    enabled: classId > 0,
    // Kept fresh by SignalR; polling is only a safety net.
    refetchInterval: 60_000,
  });

  const threads = useMemo(() => threadsQuery.data ?? [], [threadsQuery.data]);
  const filteredThreads = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    if (!q) return threads;
    return threads.filter((item) =>
      `${item.studentName} ${item.studentEmail}`
        .toLocaleLowerCase()
        .includes(q),
    );
  }, [threads, search]);

  const activeThread =
    threads.find((item) => item.studentId === pickedStudentId) ??
    filteredThreads[0] ??
    null;

  return (
    <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-5">
      <div className="grid h-[calc(100dvh-216px)] min-h-[560px] max-h-[820px] overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[310px_minmax(0,1fr)]">
        {/* Left: Fixed-height Messenger conversation list */}
        <aside className="flex min-h-0 flex-col border-b border-line lg:border-b-0 lg:border-r">
          <div className="shrink-0 border-b border-line p-3.5">
            <h2 className="text-sm font-bold text-ink">
              {t("mentorInboxTitle")}
            </h2>
            <label className="relative mt-2.5 block">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchStudents")}
                aria-label={t("searchStudents")}
                className="h-9 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-xs text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
          </div>

          <div className="scrollbar-hover min-h-0 flex-1 divide-y divide-line overflow-y-auto max-lg:max-h-52">
            {threadsQuery.isLoading ? (
              <div className="p-3">
                <SkeletonState rows={4} />
              </div>
            ) : threadsQuery.isError ? (
              <div className="p-3">
                <ErrorState
                  error={threadsQuery.error}
                  onRetry={() => void threadsQuery.refetch()}
                />
              </div>
            ) : filteredThreads.length === 0 ? (
              <p className="p-4 text-center text-xs text-ink-muted">
                {t("noStudents")}
              </p>
            ) : (
              filteredThreads.map((item) => {
                const selected = activeThread?.studentId === item.studentId;
                return (
                  <button
                    key={item.studentId}
                    type="button"
                    onClick={() =>
                      setPickedOverride({
                        base: baseStudentId,
                        studentId: item.studentId,
                      })
                    }
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-colors",
                      selected ? "bg-brand-50" : "hover:bg-surface-hover",
                    )}
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cyan-600 text-xs font-bold text-white">
                      {initialsOf(item.studentName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm text-ink",
                            item.unreadCount > 0
                              ? "font-bold"
                              : "font-semibold",
                          )}
                        >
                          {item.studentName}
                        </span>
                        {item.lastMessageAt && (
                          <span className="shrink-0 text-[11px] tabular-nums text-ink-subtle">
                            {compactDateTime(
                              item.lastMessageAt,
                              now,
                              dayLabels,
                            )}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            "flex min-w-0 items-center gap-1 truncate text-xs",
                            item.unreadCount > 0
                              ? "font-semibold text-ink"
                              : "text-ink-muted",
                          )}
                        >
                          {item.lastHasAttachments && (
                            <Paperclip
                              className="h-3 w-3 shrink-0"
                              aria-hidden
                            />
                          )}
                          <span className="truncate">
                            {item.lastMessagePreview ||
                              (item.lastHasAttachments
                                ? t("attachmentCount", { count: 1 })
                                : item.studentEmail)}
                          </span>
                        </p>
                        {item.unreadCount > 0 && (
                          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                            {item.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: Active Messenger Conversation */}
        <div className="min-h-0 min-w-0 overflow-hidden">
          {activeThread ? (
            <ClassQaPanel
              key={activeThread.studentId}
              classId={classId}
              studentId={activeThread.studentId}
              partnerName={activeThread.studentName}
              role="mentor"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <MessageSquare className="h-8 w-8 text-ink-subtle" />
              <p className="text-sm text-ink-muted">{t("selectStudent")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
