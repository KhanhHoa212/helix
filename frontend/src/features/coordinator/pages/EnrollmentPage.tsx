import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, UserPlus, Users } from "lucide-react";
import { Button, Field, PageHeader } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ClassStudentsTab from "@/features/coordinator/components/ClassStudentsTab";
import Pagination from "@/components/common/Pagination";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";

export default function EnrollmentPage() {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const classesResource = useApiResource(
    (signal) =>
      classesApi.list(
        {
          pageNumber: page,
          pageSize: DEFAULT_PAGE_SIZE,
          search: search.trim() || undefined,
        },
        { signal },
      ),
    [page, search],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        "enrollment-options",
        page,
        search,
      ]),
    },
  );

  const classList = classesResource.data?.items ?? [];
  const activeClassList = classList.filter(
    (c) => c.status !== "Completed" && (c.status as string) !== "Archived",
  );

  const currentClassId = selectedClassId ?? activeClassList[0]?.id ?? null;

  const detailResource = useApiResource(
    (signal) =>
      currentClassId
        ? classesApi.get(currentClassId, { signal })
        : Promise.resolve(null),
    [currentClassId],
    {
      queryKey: coordinatorQueryKeys.classes.detail(currentClassId ?? 0),
      enabled: currentClassId !== null,
    },
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("imports:eyebrow")}
        title={t("imports:enrollmentTitle")}
        description={t("imports:enrollmentDescription")}
        actions={
          <Link to={routes.importReviews}>
            <Button icon={UserPlus}>{t("imports:reviewBatches")}</Button>
          </Link>
        }
      />

      <Field label={t("imports:searchClass")}>
        <input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder={t("imports:searchClassesHint")}
        />
      </Field>
      {classesResource.data && (
        <Pagination
          page={page}
          totalPages={classesResource.data.totalPages}
          totalCount={classesResource.data.totalCount}
          pageSize={DEFAULT_PAGE_SIZE}
          onChange={setPage}
          disabled={classesResource.refreshing}
          hideOnSinglePage
        />
      )}

      {classesResource.loading ? (
        <LoadingState label={t("imports:loadingClass")} />
      ) : classesResource.error ? (
        <ErrorState
          error={classesResource.error}
          onRetry={classesResource.reload}
        />
      ) : activeClassList.length === 0 ? (
        <div className="rounded-xl border border-line bg-white p-8 text-center shadow-xs">
          <Users className="mx-auto h-12 w-12 text-ink-muted" />
          <h3 className="mt-4 text-base font-bold text-ink">
            {t("imports:noEligibleClasses")}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            {t("imports:createClassesHelp")}
          </p>
          <div className="mt-6 flex justify-center">
            <Link to={routes.classes}>
              <Button variant="secondary">{t("imports:goClasses")}</Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ─── Class Selector Bar ─── */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-4 shadow-xs">
            <div className="w-full sm:w-80">
              <Field label={t("imports:inspectClass")}>
                <select
                  value={currentClassId ?? ""}
                  onChange={(e) => setSelectedClassId(Number(e.target.value))}
                  className="w-full rounded-md border border-line bg-white p-2.5 text-sm text-ink focus:border-brand-primary focus:outline-none"
                >
                  {currentClassId &&
                    !activeClassList.some((c) => c.id === currentClassId) && (
                      <option value={currentClassId}>
                        {t("imports:selectedClass", {
                          name:
                            detailResource.data?.name ??
                            t("imports:classId", { id: currentClassId }),
                        })}
                      </option>
                    )}
                  {activeClassList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.courseName} ({c.activeEnrollmentsCount}/
                      {c.capacity})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {currentClassId && (
              <Link
                to={routes.class(currentClassId)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline"
              >
                <span>{t("imports:fullWorkspace")}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>

          {/* ─── Enrolled Roster Area ─── */}
          {detailResource.loading ? (
            <LoadingState label={t("imports:loadingRoster")} />
          ) : detailResource.error ? (
            <ErrorState
              error={detailResource.error}
              onRetry={detailResource.reload}
            />
          ) : detailResource.data ? (
            <ClassStudentsTab
              key={detailResource.data.id}
              classDetail={detailResource.data}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
