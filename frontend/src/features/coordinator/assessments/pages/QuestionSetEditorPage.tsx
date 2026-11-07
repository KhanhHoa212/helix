import {
  catalogRecord,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
import type { CatalogDirectorySnapshot } from "../directory/catalogDirectoryModel";
import { useMemo, useRef } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { UiNotice } from "@/shared/i18n/message";
import { CatalogAuthoringForm } from "../editor/CatalogAuthoringForm";
import { createEditorDraft } from "../editor/catalogEditorModel";
import { catalogPreviewStore } from "../preview/catalogPreviewStore";
import {
  catalogApi,
  catalogBankFromParams,
  catalogPreviewEnabled,
  catalogErrorKey,
} from "../api/catalogApi";
import { CatalogLookupContext } from "../editor/CatalogLookupContext";
import {
  catalogLookupsFromSummary,
  type CatalogEditorLookups,
} from "../editor/catalogLookups";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CefrBand,
} from "../types/catalog";

export default function QuestionSetEditorPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { entryId } = useParams();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const savedId = useRef<string | null>(null);
  const bank = catalogBankFromParams(params);
  const preview = catalogPreviewEnabled(params);
  const taxonomyQuery = useQuery({
    queryKey: [
      "question-catalog",
      preview ? "preview" : "live",
      "taxonomy",
      bank,
    ],
    queryFn: () =>
      preview
        ? catalogPreviewStore.getTaxonomySummary(bank)
        : catalogApi.getSummary(bank),
    initialData: preview
      ? () => catalogPreviewStore.getInitialTaxonomySnapshot(bank)
      : undefined,
  });
  const entryQuery = useQuery({
    queryKey: ["question-catalog", "live", "entry", bank, entryId],
    queryFn: () => catalogApi.getEntry(bank, entryId!),
    enabled: !preview && Boolean(entryId),
  });
  const language = i18n.resolvedLanguage ?? i18n.language;
  const lookups = useMemo<CatalogEditorLookups>(
    () =>
      taxonomyQuery.data
        ? catalogLookupsFromSummary(taxonomyQuery.data, language, !preview)
        : { live: !preview, skills: [], objectives: [], topics: [] },
    [taxonomyQuery.data, language, preview],
  );
  const entry = useMemo(() => {
    if (!entryId) return null;
    if (!preview) return entryQuery.data ?? null;
    const source = catalogPreviewStore.getEntryById(bank, entryId);
    if (!source || isMutableCatalogDraft(catalogRecord(source))) return source;
    return catalogPreviewStore.getDraftSuccessor(bank, source.id) ?? source;
  }, [bank, entryId, preview, entryQuery.data]);
  const state = location.state as {
    returnTo?: string;
    catalogView?: CatalogDirectorySnapshot;
  } | null;
  const candidateReturn = state?.returnTo?.split("?")[0];
  const returnTo =
    candidateReturn === "/coordinator/question-bank" ||
    candidateReturn === "/coordinator/assessments"
      ? state!.returnTo!
      : `/coordinator/question-bank?bank=${bank}${preview ? "&preview=1" : ""}`;
  const close = () =>
    navigate(returnTo, {
      replace: true,
      state: {
        catalogView: state?.catalogView
          ? {
              ...state.catalogView,
              highlightId: savedId.current ?? state.catalogView.highlightId,
            }
          : undefined,
      },
    });
  const cefr = params.get("cefr");
  const initial = useMemo(
    () =>
      createEditorDraft(
        "questionSet",
        bank,
        entry ?? null,
        params.get("skill") as CatalogSkillCode | null,
        params.get("group"),
        ALL_CEFR_BANDS.includes(cefr as CefrBand) ? (cefr as CefrBand) : null,
        lookups,
      ),
    [bank, entry, params, cefr, lookups],
  );
  if (
    !preview &&
    (taxonomyQuery.isPending || (entryId && entryQuery.isPending))
  )
    return (
      <div role="status" className="mx-auto max-w-4xl p-6">
        {t("assessments:live.loading")}
      </div>
    );
  const error = taxonomyQuery.error ?? entryQuery.error;
  if (!preview && error)
    return (
      <div role="alert" className="mx-auto max-w-4xl space-y-4 p-6">
        <p>
          {t(catalogErrorKey(error), {
            defaultValue: t("assessments:live.errors.DEFAULT"),
          })}
        </p>
        <Button onClick={close}>{t("assessments:authoring.backToBank")}</Button>
      </div>
    );
  if (entryId && (!entry || entry.entryKind !== "questionSet"))
    return (
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="text-xl font-bold">
          {t("assessments:authoring.setNotFound")}
        </h1>
        <p className="my-4 text-sm leading-6 text-slate-600">
          {t("assessments:authoring.setNotFoundHint")}
        </p>
        <Button onClick={close}>{t("assessments:authoring.backToBank")}</Button>
      </div>
    );
  return (
    <CatalogLookupContext.Provider value={lookups}>
      <div className="mx-auto flex h-full min-h-0 max-w-[1600px] flex-col p-2 sm:p-3">
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <CatalogAuthoringForm
            key={`${bank}:${entryId ?? "new"}`}
            initial={initial}
            initialQuestionId={Number(params.get("question")) || null}
            presentation="page"
            onClose={close}
            onSaved={close}
            uploadAudio={
              preview ? undefined : (file) => catalogApi.uploadAudio(bank, file)
            }
            onSaveQuestion={async () => {
              throw new Error(
                "Question set editor cannot save a standalone question.",
              );
            }}
            onSaveQuestionSet={async (draft, action) => {
              const saved = await (
                preview ? catalogPreviewStore : catalogApi
              ).saveQuestionSetDraft(draft, {
                fastApprove: action === "fastApprove",
              });
              savedId.current = saved.id;
              await queryClient.invalidateQueries({
                queryKey: ["question-catalog"],
              });
              const approved = catalogRecord(saved).reviewStatus === "Approved";
              (!preview && action === "fastApprove" && !approved
                ? toast.warning
                : toast.success)(
                <UiNotice
                  message={{
                    key: preview
                      ? action === "fastApprove"
                        ? "assessments:authoring.approvedPreview"
                        : "assessments:authoring.savedPreview"
                      : action === "fastApprove" && !approved
                        ? "assessments:live.savedDraftReviewPending"
                        : approved
                          ? "assessments:live.approved"
                          : "assessments:live.draftSaved",
                  }}
                />,
              );
            }}
          />
        </div>
      </div>
    </CatalogLookupContext.Provider>
  );
}
