import { useState, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Upload,
  Download,
  ExternalLink,
  Trash2,
  Search,
  Plus,
  Loader2,
  X,
  FolderOpen,
} from "lucide-react";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { MaterialLibraryPicker } from "@/features/materials/components/MaterialLibraryPicker";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import type {
  Material,
  FileType,
  MaterialLevel,
} from "@/features/materials/types";
import type { ClassRecord } from "@/features/coordinator/types";
import type { SkillArea } from "@/features/lookups/types";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { toast } from "sonner";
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
  const { data: skillAreas = [] } = useQuery<SkillArea[]>({
    queryKey: ["lookups", "skill-areas"],
    queryFn: () => lookupsApi.skillAreas(),
  });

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

  // Handle Download / Access URL
  const handleAccess = async (material: Material) => {
    setAccessingId(material.id);
    try {
      const response = await materialsApi.access(material.id);
      if (response?.url) {
        window.open(response.url, "_blank", "noopener,noreferrer");
      } else {
        toast.error("File download link is unavailable.");
      }
    } catch (err) {
      toast.error(normalizeApiError(err, "Unable to access file.").message);
    } finally {
      setAccessingId(null);
    }
  };

  // Handle Delete
  const handleDeleteConfirm = async () => {
    if (!deletingMaterial) return;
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
      setDeletingMaterial(null);
      void queryClient.invalidateQueries({
        queryKey: ["class-materials", currentClass.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["class-material-count", currentClass.id],
      });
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
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-surface p-4 sm:p-6 lg:p-8">
      {/* 1. Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-line">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-700 bg-brand-50 px-2 py-0.5 rounded">
              {currentClass.name}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight mt-1">
            Class Materials
          </h1>
          <p className="text-xs text-ink-2 mt-0.5">
            Documents, audio files, lecture notes, and learning resources for
            this class.
          </p>
        </div>

        {isMentor && (
          <div className="flex flex-wrap gap-2">
            <Button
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3 pointer-events-none" />
          <input
            type="text"
            maxLength={255}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search materials by title…"
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-line bg-surface text-ink placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={skillAreaId}
            onChange={(e) => {
              setSkillAreaId(e.target.value ? Number(e.target.value) : "");
              setPage(1);
            }}
            className="text-xs rounded-xl border border-line bg-surface py-1.5 px-3 text-ink-2 focus:outline-none focus:ring-1 focus:ring-brand-600"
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

      {/* 3. Materials Content Grid */}
      <div className="flex-1 space-y-4">
        {isLoading ? (
          <SkeletonState />
        ) : isError ? (
          <ErrorState
            error={normalizeApiError(error)}
            onRetry={() => void refetch()}
          />
        ) : materials.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-line rounded-2xl bg-surface-2/20 my-4">
            <FolderOpen className="h-10 w-10 text-ink-3 mx-auto mb-2" />
            <div className="text-base font-bold text-ink">
              No materials uploaded
            </div>
            <p className="text-xs text-ink-2 mt-1 max-w-sm mx-auto">
              {search || skillAreaId
                ? "Try clearing your search query or skill filter."
                : "No learning resources have been added to this class yet."}
            </p>
            {isMentor && !search && !skillAreaId && (
              <Button
                size="sm"
                variant="primary"
                icon={Upload}
                className="mt-4"
                onClick={() => setUploadModalOpen(true)}
              >
                Upload First Material
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {materials.map((m) => {
              const isAccessing = accessingId === m.id;

              return (
                <div
                  key={m.id}
                  className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-2xs hover:border-brand-300 hover:shadow-xs transition-all"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-800 border border-brand-100">
                      {m.skillAreaName || "General"}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-surface-2 text-ink-2 border border-line uppercase">
                      {m.fileType}
                    </span>
                  </div>

                  <h3
                    className="text-sm font-bold text-ink truncate mb-1"
                    title={m.title}
                  >
                    {m.title}
                  </h3>

                  {m.description && (
                    <p className="text-xs text-ink-2 line-clamp-2 mb-3">
                      {m.description}
                    </p>
                  )}

                  <div className="mt-auto pt-3 border-t border-line/60 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-3 font-medium">
                      Level: {m.level || "General"}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAccess(m)}
                        disabled={isAccessing}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg border border-line bg-surface text-brand-700 hover:bg-brand-50 transition-colors disabled:opacity-50"
                      >
                        {isAccessing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : m.fileType === "Link" ? (
                          <ExternalLink className="h-3.5 w-3.5" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {m.fileType === "Link" ? "Visit" : "Download"}
                        </span>
                      </button>

                      {isMentor &&
                        (m.isAttachedToClass ||
                          m.classId === currentClass.id) && (
                          <button
                            type="button"
                            onClick={() => setDeletingMaterial(m)}
                            className="p-1 rounded-lg text-ink-3 hover:text-red-700 hover:bg-red-50 transition-colors"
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
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {materialsPage && (
          <div className="pt-4">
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
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="relative w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-line mb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-brand-600" />
                <h3 className="text-base font-bold text-ink">
                  Upload Class Material
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1 rounded-lg text-ink-3 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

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
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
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
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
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
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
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
                    id={externalUrlInputId}
                    type="url"
                    required
                    value={uploadExternalUrl}
                    onChange={(e) => setUploadExternalUrl(e.target.value)}
                    placeholder="https://example.com/lecture-notes"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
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
                    id={fileUploadInputId}
                    type="file"
                    required
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100"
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
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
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
          </div>
        </div>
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
