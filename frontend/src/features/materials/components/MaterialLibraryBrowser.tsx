import { MaterialAudioButton } from "./MaterialAudioButton";
import type { ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { UiNotice } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Eye,
  Download,
  ExternalLink,
  Folder,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
  Search,
  RotateCw,
  X,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Field, Modal } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import {
  MaterialTypeBadge,
  MaterialTypeIcon,
} from "@/features/materials/components/MaterialTable";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { materialsApi } from "@/features/materials/api/materialsApi";
import type { Material, MaterialFolder } from "@/features/materials/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import { MaterialLibraryUploadDialog } from "@/features/materials/components/MaterialLibraryUploadDialog";
import { MaterialEditDialog } from "@/features/materials/components/MaterialEditDialog";
import ActionMenu from "@/components/common/ActionMenu";
import type { MaterialLevel, FileType } from "@/features/materials/types";
import { SelectControl } from "@/components/common/SelectControl";
import { formatDate } from "@/shared/utils/date";
import { formatNumber } from "@/shared/i18n/formatting";

export interface LibrarySelection {
  materialIds: number[];
  folderIds: number[];
}

interface MaterialLibraryBrowserProps {
  shared: boolean;
  ownerId: number;
  canManage?: boolean;
  audioOnly?: boolean;
  onChoose?: (material: Material) => void;
  selection?: LibrarySelection;
  onSelectionChange?: (selection: LibrarySelection) => void;
}

export function MaterialLibraryBrowser({
  shared,
  ownerId,
  canManage = false,
  audioOnly = false,
  onChoose,
  selection,
  onSelectionChange,
}: MaterialLibraryBrowserProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [folderId, setFolderId] = useState<number | null>(null);
  const [folderPath, setFolderPath] = useState<MaterialFolder[]>([]);
  const [folderPage, setFolderPage] = useState(1);
  const [filePage, setFilePage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [materialEditing, setMaterialEditing] = useState<Material | null>(null);
  const [archiving, setArchiving] = useState<Material | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      300,
    );
    return () => window.clearTimeout(timeout);
  }, [search]);
  const [archived, setArchived] = useState(false);
  const [level, setLevel] = useState<MaterialLevel | "">("");
  const [fileType, setFileType] = useState<FileType | "">("");
  const [editing, setEditing] = useState<MaterialFolder | "new" | null>(null);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<{
    kind: "folder" | "file";
    id: number;
    name: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const resource = useApiResource(
    (signal) =>
      materialsApi.library(
        {
          shared,
          folderId,
          folderPage,
          filePage,
          pageSize: 20,
          search: debouncedSearch || undefined,
          archived,
          level: level || undefined,
          fileType: audioOnly ? "Audio" : fileType || undefined,
        },
        { signal },
      ),
    [],
    {
      queryKey: [
        "material-library",
        ownerId,
        shared,
        folderId,
        folderPage,
        filePage,
        debouncedSearch,
        archived,
        level,
        fileType,
        audioOnly,
      ],
    },
  );
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["material-library", ownerId] });
  const navigate = (id: number | null) => {
    const path = resource.data?.breadcrumbs ?? folderPath;
    const index = path.findIndex((folder) => folder.id === id);
    const child = resource.data?.folders.items.find(
      (folder) => folder.id === id,
    );
    setFolderPath(
      id === null
        ? []
        : index >= 0
          ? path.slice(0, index + 1)
          : child
            ? [...path, child]
            : path,
    );
    setFolderId(id);
    setFolderPage(1);
    setFilePage(1);
  };
  const toggle = (kind: keyof LibrarySelection, id: number) => {
    if (!selection || !onSelectionChange) return;
    const current = selection[kind];
    onSelectionChange({
      ...selection,
      [kind]: current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    });
  };
  const startEdit = (folder: MaterialFolder | "new") => {
    setEditing(folder);
    setName(folder === "new" ? "" : folder.name);
    setError(null);
  };
  const saveFolder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing || busy) return;
    setBusy(true);
    setError(null);
    try {
      await materialsApi.saveFolder({
        name: name.trim(),
        shared,
        parentId: editing === "new" ? folderId : editing.parentId,
        id: editing === "new" ? undefined : editing.id,
      });
      setEditing(null);
      await refresh();
      toast.success(<UiNotice message={{ key: "materials:folderSaved" }} />, {
        id: `material-library:${ownerId}`,
        duration: 2500,
      });
    } catch (cause) {
      setError(normalizeApiError(cause));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (removing.kind === "folder")
        await materialsApi.deleteFolder(removing.id, shared);
      else await materialsApi.delete(removing.id);
      // Deleting the last row must reveal the preceding page instead of an empty one.
      if (
        removing.kind === "folder" &&
        resource.data?.folders.items.length === 1
      )
        setFolderPage((page) => Math.max(1, page - 1));
      if (removing.kind === "file" && resource.data?.files.items.length === 1)
        setFilePage((page) => Math.max(1, page - 1));
      await refresh();
      setRemoving(null);
      toast.success(<UiNotice message={{ key: "materials:deleted" }} />, {
        id: `material-library:${ownerId}`,
        duration: 2500,
      });
    } catch (cause) {
      setError(normalizeApiError(cause));
    } finally {
      setBusy(false);
    }
  };
  const [fileActionId, setFileActionId] = useState<number | null>(null);
  const fileActionLock = useRef(false);
  const openFile = async (file: Material, download = false) => {
    if (fileActionLock.current) return;
    fileActionLock.current = true;
    setFileActionId(file.id);
    try {
      if (download || ["Docx", "Audio"].includes(file.fileType))
        await downloadMaterial(
          (await materialsApi.download(file.id)).url,
          materialDownloadName(file.title, file.fileType),
        );
      else
        await openMaterialPreview(
          async () => (await materialsApi.access(file.id)).url,
          file.fileType,
        );
    } catch (cause) {
      toast.error(<UiNotice message={normalizeApiError(cause)} />);
    } finally {
      fileActionLock.current = false;
      setFileActionId(null);
    }
  };
  const data = resource.data;
  const breadcrumbs = data?.breadcrumbs ?? folderPath;
  const currentFolder = breadcrumbs.at(-1);
  const hasFilters = Boolean(
    search || level || (!audioOnly && fileType) || archived,
  );
  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setLevel("");
    setFileType("");
    setArchived(false);
    setFilePage(1);
  };
  const selectButton = (
    kind: keyof LibrarySelection,
    id: number,
    label: string,
  ) =>
    selection && (
      <button
        type="button"
        aria-label={label}
        aria-pressed={selection[kind].includes(id)}
        onClick={() => toggle(kind, id)}
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line transition-colors",
          selection[kind].includes(id)
            ? "bg-brand-700 text-white"
            : "bg-surface text-ink-muted hover:bg-surface-muted",
        )}
      >
        <Check
          className={cn(
            "h-4 w-4",
            !selection[kind].includes(id) && "opacity-20",
          )}
          aria-hidden
        />
      </button>
    );
  return (
    <div
      className="min-w-0 rounded-2xl border border-line bg-surface"
      data-material-library
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          {folderId !== null && (
            <Button
              variant="secondary"
              icon={ArrowLeft}
              onClick={() => navigate(currentFolder?.parentId ?? null)}
            >
              {t("materials:back")}
            </Button>
          )}
          <h2 className="min-w-0 break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
            {currentFolder?.name ??
              (shared ? t("materials:shared") : t("materials:personal"))}
          </h2>
          <button
            type="button"
            aria-label={t("common:actions.refresh")}
            disabled={resource.loading || resource.refreshing}
            onClick={() => void refresh()}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted disabled:opacity-50"
          >
            <RotateCw
              className={cn(
                "size-4",
                resource.refreshing &&
                  "animate-spin motion-reduce:animate-none",
              )}
              aria-hidden
            />
          </button>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={FolderPlus}
              onClick={() => startEdit("new")}
            >
              {t("materials:newFolder")}
            </Button>
            <Button size="sm" icon={Upload} onClick={() => setUploadOpen(true)}>
              {t("materials:upload")}
            </Button>
          </div>
        )}
      </div>
      {folderId !== null && (
        <nav
          className="flex min-w-0 flex-wrap items-center gap-1 border-t border-line px-4 py-2 text-xs sm:px-5"
          aria-label={t("materials:folderPath")}
        >
          <button
            type="button"
            onClick={() => navigate(null)}
            className="min-h-8 rounded-lg px-2 text-brand-700 hover:bg-brand-50"
          >
            {t("materials:allFolders")}
          </button>
          {breadcrumbs.map((folder, index) => (
            <span
              key={folder.id}
              className="flex min-w-0 max-w-full items-center gap-1"
            >
              <ChevronRight
                className="size-3 shrink-0 text-ink-muted"
                aria-hidden
              />
              <button
                type="button"
                onClick={() => navigate(folder.id)}
                aria-current={
                  index === breadcrumbs.length - 1 ? "page" : undefined
                }
                className="min-h-8 min-w-0 max-w-full break-words rounded-lg px-2 text-ink-muted hover:bg-surface-muted [overflow-wrap:anywhere]"
              >
                {folder.name}
              </button>
            </span>
          ))}
        </nav>
      )}
      <div className="mx-4 mb-4 grid gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:grid-cols-2 sm:mx-5 lg:grid-cols-[minmax(12rem,1fr)_minmax(9rem,.55fr)_minmax(9rem,.55fr)_minmax(9rem,.55fr)]">
        <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium text-ink-muted">
          {t("common:actions.search")}
          <span className="relative block">
            <Search
              className="pointer-events-none absolute left-3 top-3 size-4 text-ink-muted"
              aria-hidden
            />
            <input
              type="search"
              maxLength={100}
              placeholder={t("materials:searchFiles")}
              className="min-h-10 w-full min-w-0 rounded-xl border border-line-dark bg-surface py-2 pl-9 pr-3 text-sm font-normal text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/10"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setFilePage(1);
              }}
            />
          </span>
        </label>
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-ink-muted">
            {t("materials:level")}
          </p>
          <SelectControl
            label={t("materials:level")}
            value={level}
            onChange={(value) => {
              setLevel(value);
              setFilePage(1);
            }}
            options={[
              { value: "", label: t("materials:allLevels") },
              ...(
                ["All", "Beginner", "Elementary", "Intermediate"] as const
              ).map((value) => ({
                value,
                label: t(
                  value === "All"
                    ? "materials:levelAllOnly"
                    : `materials:level${value}`,
                ),
              })),
            ]}
          />
        </div>
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-ink-muted">
            {t("materials:format")}
          </p>
          <SelectControl
            label={t("materials:format")}
            value={audioOnly ? "Audio" : fileType}
            disabled={audioOnly}
            onChange={(value) => {
              setFileType(value);
              setFilePage(1);
            }}
            options={[
              { value: "", label: t("materials:allFormats") },
              ...(["Pdf", "Docx", "Video", "Audio", "Link"] as const).map(
                (value) => ({
                  value,
                  label:
                    value === "Audio"
                      ? t("materials:audio")
                      : value === "Pdf"
                        ? "PDF"
                        : value === "Docx"
                          ? "Word"
                          : value === "Link"
                            ? t("academic:classContent.fileLink")
                            : "Video",
                }),
              ),
            ]}
          />
        </div>
        {canManage && !selection && (
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-ink-muted">
              {t("materials:status")}
            </p>
            <SelectControl
              label={t("materials:status")}
              value={String(archived)}
              onChange={(value) => {
                setArchived(value === "true");
                setFilePage(1);
              }}
              options={[
                { value: "false", label: t("materials:active") },
                { value: "true", label: t("materials:archived") },
              ]}
            />
          </div>
        )}
      </div>
      {hasFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 text-xs text-ink-muted sm:px-5">
          <span>{t("materials:filterHint")}</span>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-brand-700 hover:bg-brand-50"
          >
            <X className="size-3.5" aria-hidden />
            {t("materials:clearFilters")}
          </button>
        </div>
      )}
      {resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.loading ? (
        <SkeletonState rows={3} />
      ) : (
        data && (
          <div
            className="min-w-0 overflow-hidden rounded-b-2xl border-t border-line bg-surface"
            aria-busy={resource.refreshing}
          >
            {!data.folders.totalCount && !data.files.totalCount && (
              <EmptyState
                title={t(
                  hasFilters ? "materials:noMatches" : "materials:empty",
                )}
                description={
                  hasFilters
                    ? t("materials:adjustFilters")
                    : canManage
                      ? t("materials:emptyManage")
                      : t("materials:emptyRead")
                }
              />
            )}
            {data.folders.totalCount > 0 && (
              <section aria-label={t("materials:folders")}>
                <h3 className="flex items-center gap-2 bg-surface-muted/70 px-4 py-2.5 text-xs font-medium text-ink-muted sm:px-5">
                  {t("materials:folders")}
                  <span className="tabular-nums">
                    {formatNumber(data.folders.totalCount)}
                  </span>
                </h3>
                <ul className="divide-y divide-line">
                  {data.folders.items.map((folder) => (
                    <li
                      key={folder.id}
                      className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-1.5 sm:px-4"
                    >
                      {selectButton(
                        "folderIds",
                        folder.id,
                        t("materials:selectFolder", { name: folder.name }),
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(folder.id)}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left hover:bg-surface-muted"
                      >
                        <Folder
                          className="h-5 w-5 shrink-0 text-brand-700"
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 break-words text-sm font-medium">
                          {folder.name}
                        </span>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-ink-muted"
                          aria-hidden
                        />
                      </button>
                      {canManage && (
                        <div className="ml-auto flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(folder)}
                            title={t("materials:renameFolderNamed", {
                              name: folder.name,
                            })}
                            aria-label={t("materials:renameFolderAction", {
                              name: folder.name,
                            })}
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-dark bg-surface text-ink-muted hover:bg-brand-50 hover:text-brand-700 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setRemoving({
                                kind: "folder",
                                id: folder.id,
                                name: folder.name,
                              });
                            }}
                            title={t("materials:deleteFolderNamed", {
                              name: folder.name,
                            })}
                            aria-label={t("materials:deleteFolderAction", {
                              name: folder.name,
                            })}
                            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line-dark bg-surface text-ink-muted transition-colors hover:border-rose-200 hover:bg-rose-500/10 hover:text-rose-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={folderPage}
                  totalPages={data.folders.totalPages}
                  totalCount={data.folders.totalCount}
                  pageSize={20}
                  onChange={setFolderPage}
                  hideOnSinglePage
                />
              </section>
            )}
            {data.files.totalCount > 0 && (
              <section
                aria-label={t("materials:files")}
                className="border-t border-line first:border-t-0"
              >
                <h3 className="flex items-center gap-2 bg-surface-muted/70 px-4 py-2.5 text-xs font-medium text-ink-muted sm:px-5">
                  {t("materials:files")}
                  <span className="tabular-nums">
                    {formatNumber(data.files.totalCount)}
                  </span>
                </h3>
                <ul className="divide-y divide-line">
                  {data.files.items.map((file) => {
                    return (
                      <li
                        key={file.id}
                        className="flex min-w-0 flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
                      >
                        {selectButton(
                          "materialIds",
                          file.id,
                          t("materials:selectFile", { name: file.title }),
                        )}
                        <MaterialTypeIcon type={file.fileType} />
                        <div className="min-w-0 flex-1">
                          {["Docx", "Audio"].includes(file.fileType) ? (
                            <p className="break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
                              {file.title}
                            </p>
                          ) : (
                            <button
                              type="button"
                              disabled={fileActionId !== null}
                              onClick={() => void openFile(file)}
                              className="min-h-8 w-full break-words text-left text-sm font-medium text-ink hover:text-brand-700 [overflow-wrap:anywhere]"
                            >
                              {file.title}
                            </button>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <MaterialTypeBadge type={file.fileType} />
                            <span className="inline-block rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">
                              {file.skillAreaName || t("materials:general")}
                            </span>
                            <span className="text-xs text-ink-muted">
                              {t(`materials:level${file.level || "All"}`)}
                            </span>
                            {file.createdAt && (
                              <span className="text-xs tabular-nums text-ink-muted">
                                · {formatDate(file.createdAt)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ml-auto flex max-w-full flex-wrap items-center gap-1.5">
                          {onChoose && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onChoose(file)}
                            >
                              {t("materials:chooseAudio")}
                            </Button>
                          )}
                          {file.fileType === "Audio" && (
                            <MaterialAudioButton material={file} />
                          )}
                          {!["Docx", "Audio", "Link"].includes(
                            file.fileType,
                          ) && (
                            <button
                              type="button"
                              onClick={() => void openFile(file, true)}
                              disabled={fileActionId !== null}
                              aria-label={t("materials:downloadNamed", {
                                name: file.title,
                              })}
                              title={t("materials:downloadNamed", {
                                name: file.title,
                              })}
                              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-dark bg-surface text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
                            >
                              <Download className="size-4" aria-hidden />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openFile(file)}
                            disabled={fileActionId !== null}
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-dark bg-surface text-ink-muted hover:bg-brand-50 hover:text-brand-700 transition-colors"
                            title={t(
                              ["Docx", "Audio"].includes(file.fileType)
                                ? "materials:downloadNamed"
                                : file.fileType === "Link"
                                  ? "materials:openNamed"
                                  : "materials:previewNamed",
                              { name: file.title },
                            )}
                            aria-label={t(
                              ["Docx", "Audio"].includes(file.fileType)
                                ? "materials:downloadNamed"
                                : file.fileType === "Link"
                                  ? "materials:openNamed"
                                  : "materials:previewNamed",
                              { name: file.title },
                            )}
                          >
                            {["Docx", "Audio"].includes(file.fileType) ? (
                              <Download className="w-4 h-4" aria-hidden />
                            ) : file.fileType === "Link" ? (
                              <ExternalLink className="w-4 h-4" aria-hidden />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden />
                            )}
                          </button>
                          {canManage && (
                            <ActionMenu
                              label={t("materials:actionsFor", {
                                name: file.title,
                              })}
                              items={[
                                {
                                  label: t("materials:editMaterial"),
                                  icon: Pencil,
                                  disabled:
                                    busy ||
                                    resource.refreshing ||
                                    !!file.isArchived ||
                                    !file.updatedAt,
                                  onSelect: () => setMaterialEditing(file),
                                },
                                {
                                  label: t(
                                    file.isArchived
                                      ? "materials:restore"
                                      : "materials:archive",
                                  ),
                                  disabled:
                                    busy ||
                                    resource.refreshing ||
                                    !file.updatedAt,
                                  onSelect: () => {
                                    setError(null);
                                    setArchiving(file);
                                  },
                                },
                                {
                                  label: t("common:actions.delete"),
                                  icon: Trash2,
                                  tone: "danger",
                                  disabled: busy,
                                  onSelect: () => {
                                    setError(null);
                                    setRemoving({
                                      kind: "file",
                                      id: file.id,
                                      name: file.title,
                                    });
                                  },
                                },
                              ]}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <Pagination
                  page={filePage}
                  totalPages={data.files.totalPages}
                  totalCount={data.files.totalCount}
                  pageSize={20}
                  onChange={setFilePage}
                  hideOnSinglePage
                />
              </section>
            )}
            {data.folders.totalCount > 0 &&
              !data.files.totalCount &&
              hasFilters && (
                <EmptyState
                  title={t("materials:noMatches")}
                  description={t("materials:adjustFilters")}
                />
              )}
          </div>
        )
      )}
      <Modal
        open={editing !== null}
        title={
          editing === "new"
            ? t("materials:newFolder")
            : t("materials:renameFolder")
        }
        onClose={busy ? undefined : () => setEditing(null)}
        size="sm"
        closeOnBackdrop={false}
      >
        <form onSubmit={saveFolder} className="space-y-4">
          <Field
            label={t("materials:folderName")}
            required
            error={getErrorMessage(error)}
          >
            <input
              autoFocus
              required
              maxLength={255}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-base md:h-10 md:text-sm"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? t("materials:saving") : t("materials:saveFolder")}
            </Button>
          </div>
        </form>
      </Modal>
      {materialEditing && (
        <MaterialEditDialog
          key={materialEditing.id}
          material={materialEditing}
          onClose={() => setMaterialEditing(null)}
          onRefresh={() => {
            void refresh();
            void queryClient.invalidateQueries({
              queryKey: ["class-materials"],
            });
            void queryClient.invalidateQueries({
              queryKey: ["session-materials"],
            });
          }}
        />
      )}
      <ConfirmDialog
        open={!!archiving}
        title={t(
          archiving?.isArchived ? "materials:restore" : "materials:archive",
        )}
        description={archiving?.title}
        helpText={t("materials:archiveHelp")}
        confirmLabel={t(
          archiving?.isArchived ? "materials:restore" : "materials:archive",
        )}
        busy={busy}
        error={getErrorMessage(error)}
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          if (!archiving?.updatedAt || busy) return;
          setBusy(true);
          setError(null);
          void materialsApi
            .archive(archiving.id, !archiving.isArchived, archiving.updatedAt)
            .then(() => {
              toast.success(
                <UiNotice
                  message={{
                    key: archiving.isArchived
                      ? "materials:restoredSuccess"
                      : "materials:archivedSuccess",
                  }}
                />,
                { id: `material-library:${ownerId}`, duration: 2500 },
              );
              if (resource.data?.files.items.length === 1)
                setFilePage((page) => Math.max(1, page - 1));
              setArchiving(null);
              void queryClient.invalidateQueries({
                queryKey: ["class-materials"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["session-materials"],
              });
              return refresh();
            })
            .catch((e) => setError(normalizeApiError(e)))
            .finally(() => setBusy(false));
        }}
      />
      {uploadOpen && (
        <MaterialLibraryUploadDialog
          shared={shared}
          folderId={folderId}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            setUploadOpen(false);
            void refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title={t(
          removing?.kind === "folder"
            ? "materials:deleteFolder"
            : "materials:deleteFile",
        )}
        description={removing?.name}
        helpText={t("materials:deleteHelp")}
        confirmLabel={t("common:actions.delete")}
        error={getErrorMessage(error)}
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
