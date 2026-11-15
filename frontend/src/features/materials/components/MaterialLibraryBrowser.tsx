import { MaterialAudioButton } from "./MaterialAudioButton";
import type { ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { UiNotice } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { useRef, useState } from "react";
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
import { fieldControlClassName } from "@/components/ui";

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
  const [folderPage, setFolderPage] = useState(1);
  const [filePage, setFilePage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [materialEditing, setMaterialEditing] = useState<Material | null>(null);
  const [archiving, setArchiving] = useState<Material | null>(null);
  const [search, setSearch] = useState("");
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
          search: search.trim() || undefined,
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
        search,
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
      toast.success(<UiNotice message={{ key: "materials:folderSaved" }} />);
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
      await refresh();
      setRemoving(null);
      toast.success(<UiNotice message={{ key: "materials:deleted" }} />);
    } catch (cause) {
      setError(normalizeApiError(cause));
    } finally {
      setBusy(false);
    }
  };
  const [fileActionId, setFileActionId] = useState<number | null>(null);
  const fileActionLock = useRef(false);
  const openFile = async (file: Material) => {
    if (fileActionLock.current) return;
    fileActionLock.current = true;
    setFileActionId(file.id);
    try {
      if (["Docx", "Audio"].includes(file.fileType))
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
  const currentFolder = data?.breadcrumbs.at(-1);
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
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
          <h2 className="min-w-0 break-words text-base font-semibold text-ink">
            {currentFolder?.name ??
              (shared ? t("materials:shared") : t("materials:personal"))}
          </h2>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={FolderPlus}
              onClick={() => startEdit("new")}
            >
              {t("materials:newFolder")}
            </Button>
            <Button icon={Upload} onClick={() => setUploadOpen(true)}>
              {t("materials:upload")}
            </Button>
          </div>
        )}
      </div>
      {folderId !== null && (
        <Button variant="ghost" onClick={() => navigate(null)}>
          {t("materials:allFolders")}
        </Button>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t("common:actions.search")}>
          <input
            type="search"
            maxLength={100}
            className={fieldControlClassName}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFilePage(1);
            }}
          />
        </Field>
        <Field label={t("materials:level")}>
          <select
            className={fieldControlClassName}
            value={level}
            onChange={(e) => {
              setLevel(e.target.value as MaterialLevel | "");
              setFilePage(1);
            }}
          >
            <option value="">{t("materials:allLevels")}</option>
            {(["All", "Beginner", "Elementary", "Intermediate"] as const).map(
              (v) => (
                <option key={v} value={v}>
                  {t(`materials:level${v}`)}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label={t("materials:format")}>
          <select
            className={fieldControlClassName}
            value={audioOnly ? "Audio" : fileType}
            disabled={audioOnly}
            onChange={(e) => {
              setFileType(e.target.value as FileType | "");
              setFilePage(1);
            }}
          >
            <option value="">{t("materials:allFormats")}</option>
            {["Pdf", "Docx", "Video", "Audio", "Link"].map((v) => (
              <option key={v} value={v}>
                {v === "Audio"
                  ? t("materials:audio")
                  : v === "Pdf"
                    ? "PDF"
                    : v === "Docx"
                      ? "Word"
                      : v === "Link"
                        ? t("academic:classContent.fileLink")
                        : v}
              </option>
            ))}
          </select>
        </Field>
        {canManage && !selection && (
          <Field label={t("materials:status")}>
            <select
              className={fieldControlClassName}
              value={String(archived)}
              onChange={(e) => {
                setArchived(e.target.value === "true");
                setFilePage(1);
              }}
            >
              <option value="false">{t("materials:active")}</option>
              <option value="true">{t("materials:archived")}</option>
            </select>
          </Field>
        )}
      </div>
      {resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.loading ? (
        <SkeletonState rows={3} />
      ) : (
        data && (
          <div
            className="overflow-hidden rounded-xl border border-line bg-surface"
            aria-busy={resource.refreshing}
          >
            {!data.folders.totalCount && !data.files.totalCount && (
              <EmptyState
                title={t("materials:empty")}
                description={
                  canManage
                    ? t("materials:emptyManage")
                    : t("materials:emptyRead")
                }
              />
            )}
            {data.folders.totalCount > 0 && (
              <section aria-label={t("materials:folders")}>
                <ul className="divide-y divide-line">
                  {data.folders.items.map((folder) => (
                    <li
                      key={folder.id}
                      className="flex flex-wrap items-center gap-2 p-3 sm:px-4"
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
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 transition-colors"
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
                <ul className="divide-y divide-line">
                  {data.files.items.map((file) => {
                    return (
                      <li
                        key={file.id}
                        className="flex min-w-0 flex-wrap items-center gap-3 p-4"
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
