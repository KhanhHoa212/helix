import { useState, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { MaterialTable } from "@/features/materials/components/MaterialTable";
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
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";

interface ClassMaterialsViewProps {
  currentClass: ClassRecord;
  isMentor?: boolean;
}

export function ClassMaterialsView({
  currentClass,
  isMentor = true,
}: ClassMaterialsViewProps) {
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
  const [deletingBusy, setDeletingBusy] = useState(false);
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
      );
    } catch (err) {
      toast.error(normalizeApiError(err, "Unable to preview file.").message);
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
        toast.error("File download link is unavailable.");
        return;
      }
      await downloadMaterial(
        response.url,
        materialDownloadName(material.title, material.fileType),
      );
    } catch (err) {
      toast.error(normalizeApiError(err, "Unable to download file.").message);
    } finally {
      setAccessingId(null);
    }
  };

  // Handle Delete
  const handleDeleteConfirm = async () => {
    if (!deletingMaterial || deletingBusy) return;
    setDeletingBusy(true);
    try {
      if (deletingMaterial.isAttachedToClass) {
        await materialsApi.detachClass(currentClass.id, deletingMaterial.id);
        toast.success(
          "Removed from this class. The original file is unchanged.",
        );
      } else {
        await materialsApi.delete(deletingMaterial.id);
        toast.success("Material deleted successfully.");
      }
      if (materials.length === 1 && page > 1) setPage(page - 1);
      await queryClient.invalidateQueries({
        queryKey: ["class-materials", currentClass.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["class-material-count", currentClass.id],
      });
      setDeletingMaterial(null);
    } catch (err) {
      toast.error(normalizeApiError(err, "Failed to delete material.").message);
    } finally {
      setDeletingBusy(false);
    }
  };

  // Handle Upload Submit
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadBusy) return;
    if (!uploadTitle.trim()) {
      toast.error("Please enter a title.");
      return;
    }
    const targetSkillId = uploadSkillAreaId || skillAreas[0]?.id;
    if (!targetSkillId) {
      toast.error("Please select a skill area.");
      return;
    }
    if (uploadFileType === "Link" && !uploadExternalUrl.trim()) {
      toast.error("Please provide an external URL for link materials.");
      return;
    }
    if (uploadFileType !== "Link" && !uploadFile) {
      toast.error("Please choose a file to upload.");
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

      toast.success("Material uploaded successfully.");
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
      toast.error(normalizeApiError(err, "Failed to upload material.").message);
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="flex-1 flex min-w-0 flex-col h-full overflow-y-auto bg-transparent p-4 sm:p-6">
      {/* 1. Header Bar */}
      <div className="flex min-w-0 flex-col gap-4 border-b border-line pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 [overflow-wrap:anywhere]">
              {currentClass.name}
            </span>
            <span className="text-ink-muted">•</span>
            <span className="text-xs tabular-nums text-ink-muted">
              {materialsPage?.totalCount ?? materials.length}{" "}
              {(materialsPage?.totalCount ?? materials.length) === 1
                ? "material"
                : "materials"}
            </span>
          </div>
          <h1 className="mt-2 text-xl font-semibold text-ink">
            Class Materials
          </h1>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            Documents, audio files, lecture notes, and learning resources for
            this class.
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
              From library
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
              Upload Material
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
            aria-label="Search materials by title"
            placeholder="Search materials by title…"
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
            aria-label="Filter by skill area"
            className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-base text-ink md:h-10 md:text-sm"
          >
            <option value="">All Skill Areas</option>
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
              No materials uploaded
            </div>
            <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
              {search || skillAreaId
                ? "No materials matched your search query or skill filter."
                : "No learning resources have been added to this class yet."}
            </p>
            {isMentor && !search && !skillAreaId && (
              <div className="mt-4 flex flex-col items-stretch justify-center gap-2 sm:flex-row">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={FolderOpen}
                  onClick={() => setLibraryOpen(true)}
                >
                  From library
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={Upload}
                  onClick={() => setUploadModalOpen(true)}
                >
                  Upload First Material
                </Button>
              </div>
            )}
          </div>
        ) : (
          <MaterialTable
            materials={materials}
            actions={(m) => (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="size-9 min-h-9 shrink-0 p-0"
                  title={`Preview ${m.title}`}
                  aria-label={`Preview file ${m.title}`}
                  onClick={() => void handlePreview(m)}
                  disabled={previewingId !== null}
                >
                  {previewingId === m.id ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-9 text-xs"
                  icon={
                    accessingId === m.id
                      ? Loader2
                      : m.fileType === "Link"
                        ? ExternalLink
                        : Download
                  }
                  onClick={() => void handleAccess(m)}
                  disabled={accessingId !== null}
                >
                  {m.fileType === "Link" ? "Open link" : "Download"}
                </Button>
                {isMentor &&
                  (m.isAttachedToClass || m.classId === currentClass.id) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-9 min-h-9 shrink-0 border-transparent bg-rose-500/10 p-0 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700"
                      onClick={() => setDeletingMaterial(m)}
                      title={
                        m.isAttachedToClass
                          ? "Remove from class"
                          : "Delete material"
                      }
                      aria-label={
                        m.isAttachedToClass
                          ? `Remove ${m.title} from class`
                          : `Delete ${m.title}`
                      }
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
              </>
            )}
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
              count
                ? `${count} materials added.`
                : "The selected materials are already attached.",
            );
          }}
        />
      )}
      {uploadModalOpen && (
        <Modal
          open={uploadModalOpen}
          title="Upload Class Material"
          size="sm"
          closeOnBackdrop={false}
          onClose={() => {
            if (!uploadBusy) setUploadModalOpen(false);
          }}
        >
          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div>
              <label
                htmlFor={titleInputId}
                className="block text-xs font-bold text-ink mb-1"
              >
                Material Title *
              </label>
              <input
                id={titleInputId}
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Unit 3 Reading Comprehension Handout"
                className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={fileTypeSelectId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  Type
                </label>
                <select
                  id={fileTypeSelectId}
                  value={uploadFileType}
                  onChange={(e) =>
                    setUploadFileType(e.target.value as FileType)
                  }
                  className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
                >
                  <option value="Pdf">PDF Document</option>
                  <option value="Docx">Word Document</option>
                  <option value="Video">Video</option>
                  <option value="Link">External Web Link</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={skillAreaSelectId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  Skill Area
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
                Difficulty Level
              </label>
              <select
                id={levelSelectId}
                value={uploadLevel}
                onChange={(e) =>
                  setUploadLevel(e.target.value as MaterialLevel)
                }
                className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
              >
                <option value="Beginner">Beginner</option>
                <option value="Elementary">Elementary</option>
                <option value="Intermediate">Intermediate</option>
                <option value="All">All Levels</option>
              </select>
            </div>

            {uploadFileType === "Link" ? (
              <div>
                <label
                  htmlFor={externalUrlInputId}
                  className="block text-xs font-bold text-ink mb-1"
                >
                  External Resource URL *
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
                  File Binary *
                </label>
                <input
                  key="material-file"
                  id={fileUploadInputId}
                  type="file"
                  required
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100"
                />
              </div>
            )}

            <div>
              <label
                htmlFor={descInputId}
                className="block text-xs font-bold text-ink mb-1"
              >
                Description (Optional)
              </label>
              <textarea
                id={descInputId}
                rows={2}
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="Notes for students on how to use this material…"
                className="w-full px-3 py-2 text-base md:text-sm rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <Button
                type="button"
                variant="ghost"
                disabled={uploadBusy}
                onClick={() => setUploadModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={uploadBusy}
                icon={uploadBusy ? Loader2 : Upload}
              >
                {uploadBusy ? "Uploading…" : "Upload Material"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deletingMaterial}
        title={
          deletingMaterial?.isAttachedToClass
            ? "Remove from class?"
            : "Delete material?"
        }
        description={deletingMaterial?.title}
        helpText={
          deletingMaterial?.isAttachedToClass
            ? "Only this class link will be removed. The original file and session links stay unchanged."
            : "This cannot be undone."
        }
        confirmLabel={deletingMaterial?.isAttachedToClass ? "Remove" : "Delete"}
        tone="danger"
        busy={deletingBusy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeletingMaterial(null)}
      />
    </div>
  );
}
