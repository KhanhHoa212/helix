import {
  materialFileType,
  MATERIAL_FILE_ACCEPT,
} from "@/features/materials/utils/materialFileType";
import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import { normalizeUiError } from "@/shared/i18n/message";
import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import { useState, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  patchCachedLists,
  removeItem,
  replaceItem,
} from "@/shared/api/optimistic";
import {
  Upload,
  Download,
  ExternalLink,
  Trash2,
  Search,
  Plus,
  Loader2,
  FolderOpen,
  Eye,
} from "lucide-react";
import { materialsApi } from "@/features/materials/api/materialsApi";
import {
  ActionSlot,
  MaterialTable,
} from "@/features/materials/components/MaterialTable";
import { MaterialEditDialog } from "@/features/materials/components/MaterialEditDialog";
import { useAuth } from "@/features/auth/AuthContext";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { MaterialLibraryPicker } from "@/features/materials/components/MaterialLibraryPicker";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import type {
  Material,
  FileType,
  MaterialLevel,
} from "@/features/materials/types";
import type { ClassRecord } from "@/features/coordinator/types";
import type { SkillArea } from "@/features/lookups/types";
import { Button, Modal } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ActionMenu from "@/components/common/ActionMenu";
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";

interface ClassMaterialsViewProps {
  currentClass: ClassRecord;
  isMentor?: boolean;
}

export function ClassMaterialsView({
  currentClass,
  isMentor = true,
}: ClassMaterialsViewProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [archivingMaterial, setArchivingMaterial] = useState<Material | null>(
    null,
  );
  const [archiveError, setArchiveError] = useState("");
  const queryClient = useQueryClient();
  const titleInputId = useId();
  const fileTypeSelectId = useId();
  const skillAreaSelectId = useId();
  const levelSelectId = useId();
  const externalUrlInputId = useId();
  const fileUploadInputId = useId();
  const descInputId = useId();

  const [search, setSearch] = useState("");
  const [skillAreaId, setSkillAreaId] = useState<number | "">("");
  const [page, setPage] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  // Modals & action states
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [deletingMaterial, setDeletingMaterial] = useState<Material | null>(
    null,
  );
  const [accessingId, setAccessingId] = useState<number | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);

  // Upload Form state
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFileType, setUploadFileType] = useState<FileType>("Pdf");
  const [uploadSkillAreaId, setUploadSkillAreaId] = useState<number | "">("");
  const [uploadLevel, setUploadLevel] = useState<MaterialLevel>("Beginner");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadExternalUrl, setUploadExternalUrl] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);

  // Fetch skill areas
  const { data: rawSkillAreas } = useQuery<SkillArea[]>({
    queryKey: ["lookups", "skill-areas"],
    queryFn: () => lookupsApi.skillAreas(),
  });
  const skillAreas = Array.isArray(rawSkillAreas) ? rawSkillAreas : [];

  // Fetch class materials
  const {
    data: materialsPage,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "class-materials",
      currentClass.id,
      page,
      pageSize,
      search.trim(),
      skillAreaId,
    ],
    queryFn: ({ signal }) =>
      materialsApi.list(
        currentClass.id,
        {
          pageNumber: page,
          pageSize,
          search: search.trim() || undefined,
          skillAreaId: skillAreaId || undefined,
        },
        { signal },
      ),
    enabled: !!currentClass.id,
  });

  const materials = materialsPage?.items ?? [];
  const totalPages = materialsPage?.totalPages || 1;

  // Handle Preview (Eye icon)
  const handlePreview = async (material: Material) => {
    setPreviewingId(material.id);
    try {
      await openMaterialPreview(
        async () => (await materialsApi.access(material.id)).url,
        material.fileType,
      );
    } catch (err) {
      toast.error(
        <MentorNotice
          message={normalizeUiError(err, mentorMessage("unableToPreviewFile"))}
        />,
      );
    } finally {
      setPreviewingId(null);
    }
  };

  // Handle Download / Access URL
  const handleAccess = async (material: Material) => {
    if (material.fileType === "Link") return handlePreview(material);
    setAccessingId(material.id);
    try {
      const response = await materialsApi.download(material.id);
      if (!response?.url) {
        toast.error(
          <MentorNotice
            message={mentorMessage("fileDownloadLinkIsUnavailable")}
          />,
        );
        return;
      }
      await downloadMaterial(
        response.url,
        materialDownloadName(material.title, material.fileType),
      );
    } catch (err) {
      toast.error(
        <MentorNotice
          message={normalizeUiError(err, mentorMessage("unableToDownloadFile"))}
        />,
      );
    } finally {
      setAccessingId(null);
    }
  };

  // Handle Delete
  // The mentor's own files are deleted everywhere; shared files are only removed from this class.
  const removesFromClass = (material: Material) =>
    !(
      material.classId === currentClass.id ||
      (!material.isShared && material.uploadedBy === user?.id)
    );

  const handleDeleteConfirm = async () => {
    if (!deletingMaterial) return;
    const material = deletingMaterial;
    const detach = removesFromClass(material);
    setDeletingMaterial(null);
    // Hide the row at once; the server confirms in the background.
    const undo = patchCachedLists<Material>(
      queryClient,
      ["class-materials", currentClass.id],
      removeItem(material.id),
    );
    toast.success(
      <MentorNotice
        message={mentorMessage(
          detach
            ? "removedFromThisClassTheOriginalFileIsUnchanged"
            : "materialDeletedSuccessfully",
        )}
      />,
    );
    if (materials.length === 1 && page > 1) setPage(page - 1);
    try {
      if (detach) await materialsApi.detachClass(currentClass.id, material.id);
      else await materialsApi.delete(material.id);
      void queryClient.invalidateQueries({
        queryKey: ["class-materials", currentClass.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["class-material-count", currentClass.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["session-materials"] });
    } catch (err) {
      undo();
      toast.error(
        <MentorNotice
          message={normalizeUiError(
            err,
            mentorMessage("failedToDeleteMaterial"),
          )}
        />,
      );
    }
  };

  // Handle Upload Submit
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadBusy) return;
    if (!uploadTitle.trim()) {
      toast.error(
        <MentorNotice message={mentorMessage("pleaseEnterATitle")} />,
      );
      return;
    }
    const targetSkillId = uploadSkillAreaId || skillAreas[0]?.id;
    if (!targetSkillId) {
      toast.error(
        <MentorNotice message={mentorMessage("pleaseSelectASkillArea")} />,
      );
      return;
    }
    if (uploadFileType === "Link" && !uploadExternalUrl.trim()) {
      toast.error(
        <MentorNotice
          message={mentorMessage("pleaseProvideAnExternalUrlForLinkMaterials")}
        />,
      );
      return;
    }
    if (uploadFileType !== "Link" && !uploadFile) {
      toast.error(
        <MentorNotice message={mentorMessage("pleaseChooseAFileToUpload")} />,
      );
      return;
    }

    setUploadBusy(true);
    try {
      await materialsApi.upload({
        classId: currentClass.id,
        title: uploadTitle.trim(),
        fileType: uploadFileType,
        skillAreaId: Number(targetSkillId),
        level: uploadLevel,
        description: uploadDescription.trim() || undefined,
        file: uploadFile || undefined,
        externalUrl:
          uploadFileType === "Link" ? uploadExternalUrl.trim() : undefined,
      });

      toast.success(
        <MentorNotice
          message={mentorMessage("materialUploadedSuccessfully")}
        />,
      );
      setUploadModalOpen(false);
      // Reset form
      setUploadTitle("");
      setUploadFile(null);
      setUploadExternalUrl("");
      setUploadDescription("");
      void queryClient.invalidateQueries({
        queryKey: ["class-materials", currentClass.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["material-library"] });
      void queryClient.invalidateQueries({
        queryKey: ["class-material-count", currentClass.id],
      });
    } catch (err) {
      toast.error(
        <MentorNotice
          message={normalizeUiError(
            err,
            mentorMessage("failedToUploadMaterial"),
          )}
        />,
      );
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col bg-transparent p-4 sm:p-6">
      {/* 1. Header Bar */}
      <div className="flex min-w-0 flex-col gap-4 border-b border-line pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 [overflow-wrap:anywhere]">
              {currentClass.name}
            </span>
            <span className="text-ink-muted">•</span>
            <span className="text-xs tabular-nums text-ink-muted">
              {t("academic:classSessions.materialCount", {
                count: materialsPage?.totalCount ?? materials.length,
              })}
            </span>
          </div>
          <h2 className="mt-2 text-xl font-semibold text-ink">
            {mentorText("classMaterials")}{" "}
          </h2>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            {mentorText(
              "documentsAudioFilesLectureNotesAndLearningResourcesForThisClass",
            )}{" "}
          </p>
        </div>

        {isMentor && (
          <div className="flex flex-col gap-2 min-[400px]:flex-row xl:shrink-0">
            <Button
              size="sm"
              variant="secondary"
              icon={FolderOpen}
              onClick={() => setLibraryOpen(true)}
            >
              {mentorText("fromLibrary")}{" "}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={Plus}
              onClick={() => {
                setUploadSkillAreaId(skillAreas[0]?.id ?? "");
                setUploadModalOpen(true);
              }}
            >
              {mentorText("uploadMaterial")}{" "}
            </Button>
          </div>
        )}
      </div>

      {/* 2. Search & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
          <input
            type="text"
            maxLength={255}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label={mentorText("searchMaterialsByTitle")}
            placeholder={mentorText("searchMaterialsByTitle2")}
            className="h-10 w-full pl-9 pr-3 text-base md:text-sm rounded-xl border border-line bg-white text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 transition-all"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={skillAreaId}
            onChange={(e) => {
              setSkillAreaId(e.target.value ? Number(e.target.value) : "");
              setPage(1);
            }}
            aria-label={mentorText("filterBySkillArea")}
            className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-base text-ink md:h-10 md:text-sm"
          >
            <option value="">{mentorText("allSkillAreas")}</option>
            {skillAreas.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 3. Materials Content: Table List Layout */}
      <div className="flex-1 space-y-4">
        {isLoading ? (
          <SkeletonState />
        ) : isError ? (
          <ErrorState
            error={normalizeApiError(error)}
            onRetry={() => void refetch()}
          />
        ) : materials.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-4 text-center sm:p-6 my-2">
            <FolderOpen className="h-10 w-10 text-slate-300 mx-auto mb-2" />
            <div className="text-base font-semibold text-ink">
              {mentorText("noMaterialsUploaded")}{" "}
            </div>
            <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
              {search || skillAreaId
                ? mentorText("noMaterialsMatchedYourSearchQueryOrSkillFilter")
                : mentorText("noLearningResourcesHaveBeenAddedToThisClassYet")}
            </p>
          </div>
        ) : (
          <MaterialTable
            materials={materials}
            actions={(m) => {
              const canManage =
                isMentor &&
                !m.isShared &&
                !!m.updatedAt &&
                (m.uploadedBy === user?.id || m.classId === currentClass.id);
              const canDelete = isMentor;
              const canPreview =
                m.fileType !== "Audio" &&
                m.fileType !== "Docx" &&
                m.fileType !== "Link";
              return (
                <>
                  {m.fileType === "Audio" ? (
                    <MaterialAudioButton material={m} />
                  ) : canPreview ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="size-9 min-h-9 shrink-0 p-0"
                      title={mentorText("previewMaterial", { title: m.title })}
                      aria-label={mentorText("previewMaterialFile", {
                        title: m.title,
                      })}
                      onClick={() => void handlePreview(m)}
                      disabled={previewingId !== null}
                    >
                      {previewingId === m.id ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Eye className="size-4" aria-hidden />
                      )}
                    </Button>
                  ) : (
                    <ActionSlot />
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="size-9 min-h-9 shrink-0 p-0"
                    title={
                      m.fileType === "Link"
                        ? mentorText("openLink")
                        : mentorText("download")
                    }
                    aria-label={`${
                      m.fileType === "Link"
                        ? mentorText("openLink")
                        : mentorText("download")
                    } ${m.title}`}
                    onClick={() => void handleAccess(m)}
                    disabled={accessingId !== null}
                  >
                    {accessingId === m.id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : m.fileType === "Link" ? (
                      <ExternalLink className="size-4" aria-hidden />
                    ) : (
                      <Download className="size-4" aria-hidden />
                    )}
                  </Button>
                  {canDelete ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-9 min-h-9 shrink-0 border-transparent bg-rose-500/10 p-0 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700"
                      onClick={() => setDeletingMaterial(m)}
                      title={
                        removesFromClass(m)
                          ? mentorText("removeFromClass")
                          : mentorText("deleteMaterial")
                      }
                      aria-label={
                        removesFromClass(m)
                          ? mentorText("removeMaterialFromClass", {
                              title: m.title,
                            })
                          : mentorText("deleteMaterialNamed", {
                              title: m.title,
                            })
                      }
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  ) : (
                    <ActionSlot />
                  )}
                  {canManage ? (
                    <ActionMenu
                      label={t("materials:actionsFor", { name: m.title })}
                      items={[
                        {
                          label: t("materials:editMaterial"),
                          disabled: isFetching || !!m.isArchived,
                          onSelect: () => setEditingMaterial(m),
                        },
                        {
                          label: t(
                            m.isArchived
                              ? "materials:restore"
                              : "materials:archive",
                          ),
                          disabled: isFetching,
                          onSelect: () => {
                            setArchiveError("");
                            setArchivingMaterial(m);
                          },
                        },
                      ]}
                    />
                  ) : (
                    <ActionSlot />
                  )}
                </>
              );
            }}
          />
        )}

        {editingMaterial && (
          <MaterialEditDialog
            key={editingMaterial.id}
            material={editingMaterial}
            onClose={() => setEditingMaterial(null)}
            onRefresh={() => {
              void queryClient.invalidateQueries({
                queryKey: ["class-materials"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["material-library"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["session-materials"],
              });
            }}
          />
        )}
        {/* Pagination */}
        {materialsPage && (
          <div className="pt-2">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={materialsPage?.totalCount}
              pageSize={pageSize}
              onChange={setPage}
              hideOnSinglePage
            />
          </div>
        )}
      </div>

      {/* 4. Upload Material Modal */}
      {libraryOpen && (
        <MaterialLibraryPicker
          key={currentClass.id}
          classId={currentClass.id}
          onClose={() => setLibraryOpen(false)}
          onAttached={(count) => {
            setLibraryOpen(false);
            void refetch();
            void queryClient.invalidateQueries({
              queryKey: ["class-material-count", currentClass.id],
            });
            toast.success(
              <MentorNotice
                message={
                  count
                    ? mentorMessage("materialsAdded", { count })
                    : mentorMessage("theSelectedMaterialsAreAlreadyAttached")
                }
              />,
            );
          }}
        />
      )}
      {uploadModalOpen && (
        <Modal
          open={uploadModalOpen}
          title={mentorText("uploadClassMaterial")}
          size="sm"
          closeOnBackdrop={false}
          onClose={uploadBusy ? undefined : () => setUploadModalOpen(false)}
        >
          <form
            onSubmit={handleUploadSubmit}
            className="space-y-4"
            aria-busy={uploadBusy}
          >
            <fieldset disabled={uploadBusy} className="min-w-0 space-y-4">
              <div>
                <label
                  htmlFor={titleInputId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  {mentorText("materialTitle")}{" "}
                </label>
                <input
                  id={titleInputId}
                  type="text"
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder={mentorText("eGUnit3ReadingComprehensionHandout")}
                  className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={fileTypeSelectId}
                    className="block text-xs font-bold text-ink mb-1"
                  >
                    {mentorText("type")}{" "}
                  </label>
                  <select
                    id={fileTypeSelectId}
                    value={uploadFileType}
                    onChange={(e) =>
                      setUploadFileType(e.target.value as FileType)
                    }
                    className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                  >
                    <option value="Pdf">{mentorText("pdfDocument")}</option>
                    <option value="Docx">{mentorText("wordDocument")}</option>
                    <option value="Audio">{t("materials:audio")}</option>
                    <option value="Video">{mentorText("video")}</option>
                    <option value="Link">
                      {mentorText("externalWebLink")}
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={skillAreaSelectId}
                    className="block text-xs font-bold text-ink mb-1"
                  >
                    {mentorText("skillArea2")}{" "}
                  </label>
                  <select
                    id={skillAreaSelectId}
                    value={uploadSkillAreaId}
                    onChange={(e) =>
                      setUploadSkillAreaId(
                        e.target.value ? Number(e.target.value) : "",
                      )
                    }
                    className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                  >
                    {skillAreas.map((skill) => (
                      <option key={skill.id} value={skill.id}>
                        {skill.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor={levelSelectId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  {mentorText("difficultyLevel")}{" "}
                </label>
                <select
                  id={levelSelectId}
                  value={uploadLevel}
                  onChange={(e) =>
                    setUploadLevel(e.target.value as MaterialLevel)
                  }
                  className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                >
                  <option value="Beginner">{mentorText("beginner")}</option>
                  <option value="Elementary">{mentorText("elementary")}</option>
                  <option value="Intermediate">
                    {mentorText("intermediate")}
                  </option>
                  <option value="All">{mentorText("allLevels")}</option>
                </select>
              </div>

              {uploadFileType === "Link" ? (
                <div>
                  <label
                    htmlFor={externalUrlInputId}
                    className="block text-xs font-bold text-ink mb-1"
                  >
                    {mentorText("externalResourceUrl")}{" "}
                  </label>
                  <input
                    key="external-resource-url"
                    id={externalUrlInputId}
                    type="url"
                    required
                    value={uploadExternalUrl}
                    onChange={(e) => setUploadExternalUrl(e.target.value)}
                    placeholder="https://example.com/lecture-notes"
                    className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor={fileUploadInputId}
                    className="block text-xs font-bold text-ink mb-1"
                  >
                    {mentorText("fileBinary")}{" "}
                  </label>
                  <input
                    key="material-file"
                    id={fileUploadInputId}
                    type="file"
                    required
                    accept={MATERIAL_FILE_ACCEPT}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setUploadFile(file);
                      const detected = file && materialFileType(file.name);
                      if (detected) setUploadFileType(detected);
                    }}
                    className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor={descInputId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  {mentorText("descriptionOptional")}{" "}
                </label>
                <textarea
                  id={descInputId}
                  rows={2}
                  value={uploadDescription}
                  onChange={(e) => setUploadDescription(e.target.value)}
                  placeholder={mentorText(
                    "notesForStudentsOnHowToUseThisMaterial",
                  )}
                  className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                />
              </div>
            </fieldset>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <Button
                type="button"
                variant="ghost"
                disabled={uploadBusy}
                onClick={() => setUploadModalOpen(false)}
              >
                {mentorText("cancel")}{" "}
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={uploadBusy}
                icon={uploadBusy ? Loader2 : Upload}
              >
                {uploadBusy
                  ? mentorText("uploading")
                  : mentorText("uploadMaterial")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        open={!!archivingMaterial}
        title={t(
          archivingMaterial?.isArchived
            ? "materials:restore"
            : "materials:archive",
        )}
        description={archivingMaterial?.title}
        helpText={t("materials:archiveHelp")}
        confirmLabel={t(
          archivingMaterial?.isArchived
            ? "materials:restore"
            : "materials:archive",
        )}
        busy={false}
        error={archiveError}
        onCancel={() => setArchivingMaterial(null)}
        onConfirm={() => {
          if (!archivingMaterial?.updatedAt) return;
          const material = archivingMaterial;
          const archived = !material.isArchived;
          setArchivingMaterial(null);
          setArchiveError("");
          const undo = patchCachedLists<Material>(
            queryClient,
            ["class-materials"],
            replaceItem(material.id, (row) => ({
              ...row,
              isArchived: archived,
            })),
          );
          void materialsApi
            .archive(material.id, archived, material.updatedAt!)
            .then(() => {
              void queryClient.invalidateQueries({
                queryKey: ["class-materials"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["material-library"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["session-materials"],
              });
            })
            .catch((err) => {
              undo();
              toast.error(
                <MentorNotice
                  message={getErrorMessage(normalizeApiError(err))}
                />,
              );
            });
        }}
      />
      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deletingMaterial}
        title={
          deletingMaterial && removesFromClass(deletingMaterial)
            ? mentorText("removeFromClass2")
            : mentorText("deleteMaterial2")
        }
        description={deletingMaterial?.title}
        helpText={
          deletingMaterial && removesFromClass(deletingMaterial)
            ? mentorText(
                "onlyThisClassLinkWillBeRemovedTheOriginalFileAndSession",
              )
            : mentorText("thisCannotBeUndone")
        }
        confirmLabel={
          deletingMaterial && removesFromClass(deletingMaterial)
            ? mentorText("remove")
            : mentorText("delete")
        }
        tone="danger"
        busy={false}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeletingMaterial(null)}
      />
    </div>
  );
}
