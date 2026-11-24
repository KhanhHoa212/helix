import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Columns2,
  FileText,
  PanelLeftClose,
  Plus,
  Trash2,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { AiDocumentUpload } from "./AiDocumentUpload";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";
import { catalogSourceLocation } from "../directory/catalogLabels";
import { analyzeSource, inputsLocked, type AiRun } from "./aiWorkspaceModel";

export function AiSourcePanel({
  run,
  isWide,
  onToggleWide,
  embedded = false,
}: {
  run: AiRun;
  isWide?: boolean;
  onToggleWide?: () => void;
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const [add, setAdd] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // A cancelled or failed job without results no longer locks the sources.
  const locked = inputsLocked(run);

  const source =
    run.sourceSnapshot.find((s) => s.id === run.view.sourceId) ??
    run.sources.find((s) => s.id === run.view.sourceId);

  useEffect(() => {
    if (!run.view.segmentId) return;

    const node = [
      ...(region.current?.querySelectorAll<HTMLElement>(
        "[data-source-segment]",
      ) ?? []),
    ].find((el) => el.dataset.sourceSegment === run.view.segmentId);

    node?.scrollIntoView({ block: "nearest" });
    node?.focus({ preventScroll: true });
  }, [run.view.sourceId, run.view.segmentId, run.view.sourceReveal]);

  useEffect(() => {
    if (!run.view.segmentId) heading.current?.focus({ preventScroll: true });
  }, [run.view.segmentId]);

  const activeSources = run.sources.filter((s) => !s.removed);
  const selectableSources = activeSources.filter((s) => s.kind !== "local");
  const allSelected =
    selectableSources.length > 0 && selectableSources.every((s) => s.selected);
  const widePressed = isWide ?? Boolean(run.view.sourceWide);
  const sourceWordCount = source ? analyzeSource(source.text).wordCount : 0;

  return (
    <aside
      aria-label={t("assessments:aiWorkspace.sources")}
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col bg-white",
        !embedded && "border-r border-line",
      )}
    >
      {!embedded && (
        <div className="flex items-center justify-between border-b border-line bg-white px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700">
              <FileText size={15} />
            </span>

            <h2
              ref={heading}
              tabIndex={-1}
              className="truncate text-sm font-bold text-ink outline-none"
            >
              {t("assessments:aiWorkspace.sources")}{" "}
              <span className="text-xs font-normal tabular-nums text-ink-subtle">
                ({activeSources.length})
              </span>
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              className="hidden rounded-lg p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink lg:block"
              aria-label={t("assessments:aiWorkspace.resizeSource")}
              title={t("assessments:aiWorkspace.resizeSource")}
              aria-pressed={widePressed}
              onClick={() => {
                if (onToggleWide) onToggleWide();
                else store.view(run.id, { sourceWide: !run.view.sourceWide });
              }}
            >
              <Columns2 size={16} />
            </button>

            <Button
              data-ai-source-close
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 text-ink-subtle hover:text-ink"
              aria-label={t("assessments:aiWorkspace.hideSources")}
              title={t("assessments:aiWorkspace.hideSources")}
              onClick={() => {
                store.view(run.id, { sourceOpen: false });
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLElement>("[data-ai-source-trigger]")
                    ?.focus(),
                );
              }}
            >
              <PanelLeftClose size={18} />
            </Button>
          </div>
        </div>
      )}

      <div
        ref={region}
        className="scrollbar-thin min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3"
      >
        {source ? (
          <div className="assessments-fade-enter space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs font-semibold text-ink-muted hover:text-brand-700"
                onClick={() =>
                  store.view(run.id, { sourceId: null, segmentId: null })
                }
              >
                <ArrowLeft size={14} className="mr-1" />
                {t("assessments:aiWorkspace.sourceList")}
              </Button>

              <Button
                size="sm"
                variant="outline"
                disabled={locked}
                className="h-7 px-2.5 text-xs font-semibold"
                onClick={() => setAdd(true)}
              >
                <Plus size={13} className="mr-1" />
                {t("assessments:aiWorkspace.addSource")}
              </Button>
            </div>

            {activeSources.length > 1 && (
              <div
                aria-label={t("assessments:live.sourcePreviewTitle")}
                className="flex flex-wrap gap-1.5"
              >
                {activeSources.map((s) => {
                  const viewing = s.id === source.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      data-source-view-pill={s.id}
                      aria-pressed={viewing}
                      onClick={() =>
                        store.view(run.id, { sourceId: s.id, segmentId: null })
                      }
                      className={cn(
                        "inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors",
                        viewing
                          ? "border-brand-300 bg-brand-50 text-brand-900"
                          : "border-line bg-surface text-ink-muted hover:border-line-dark hover:text-ink",
                      )}
                    >
                      <FileText
                        size={12}
                        className={
                          viewing ? "text-brand-600" : "text-ink-subtle"
                        }
                      />
                      <span className="max-w-[140px] truncate">{s.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-line bg-surface-muted/40 px-3 py-2.5">
              <div className="min-w-0">
                <h3 className="break-words text-xs font-bold text-brand-950">
                  {source.name}
                </h3>

                <p className="mt-0.5 text-[11px] tabular-nums text-ink-subtle">
                  {t(
                    source.kind === "remote"
                      ? "assessments:live.sourceRead"
                      : source.kind === "sample"
                        ? "assessments:aiWorkspace.sampleSource"
                        : "assessments:aiWorkspace.localSource",
                  )}
                  {" · "}
                  {Math.ceil(source.size / 1024)} KB
                  {sourceWordCount > 0 && (
                    <>
                      {" · "}
                      {t("assessments:live.sourceWordCount", {
                        count: sourceWordCount,
                      })}
                    </>
                  )}
                </p>
              </div>

              <label className="flex cursor-pointer select-none items-center gap-2 border-t border-line pt-1.5 text-[11.5px] font-semibold text-ink-muted">
                <input
                  type="checkbox"
                  disabled={locked || source.kind === "local"}
                  checked={source.selected}
                  aria-label={t("assessments:aiWorkspace.useSource", {
                    name: source.name,
                  })}
                  onChange={(e) =>
                    store.selectSource(run.id, source.id, e.target.checked)
                  }
                  className="rounded accent-brand-600"
                />
                <span>{t("assessments:live.toggleSourceSelection")}</span>
              </label>

              {source.warnings && source.warnings.length > 0 && (
                <p
                  role="status"
                  className="flex items-start gap-1.5 border-t border-line/70 pt-1.5 text-[10.5px] leading-4 text-amber-800"
                >
                  <AlertTriangle
                    size={12}
                    className="mt-0.5 shrink-0 text-amber-600"
                  />
                  <span>
                    {source.warnings
                      .map((w) =>
                        t(
                          `assessments:live.sourceWarnings.${w.split(":")[0]}`,
                          {
                            page: w.split(":")[1],
                            defaultValue: t(
                              "assessments:live.sourceWarnings.checkOriginal",
                            ),
                          },
                        ),
                      )
                      .join(" · ")}
                  </span>
                </p>
              )}
            </div>

            {source.kind !== "local" && source.segments.length > 1 && (
              <details className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-2xs">
                <summary className="cursor-pointer select-none font-semibold text-ink-muted hover:text-ink">
                  {t("assessments:aiWorkspace.sourceOutline", {
                    count: source.segments.length,
                  })}
                </summary>

                <ul className="mt-2 space-y-1 border-l-2 border-brand-200 pl-2 text-ink-muted">
                  {source.segments.map((segment) => (
                    <li key={segment.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const el = document.querySelector(
                            `[data-source-segment="${segment.id}"]`,
                          );
                          el?.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                          });
                          store.view(run.id, { segmentId: segment.id });
                        }}
                        className="block w-full truncate text-left text-xs text-brand-700 hover:text-brand-800 hover:underline"
                      >
                        {catalogSourceLocation(t, segment.location)}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="space-y-2">
              {source.segments.map((segment) => (
                <section
                  key={segment.id}
                  tabIndex={-1}
                  data-source-segment={segment.id}
                  className={cn(
                    "rounded-xl border p-3 text-xs leading-6 shadow-2xs outline-none transition-all",
                    run.view.segmentId === segment.id
                      ? "border-brand-500 bg-brand-50/90 ring-2 ring-brand-200"
                      : "border-line bg-surface",
                  )}
                >
                  <h4 className="mb-1 text-xs font-bold text-brand-800">
                    {catalogSourceLocation(t, segment.location)}
                  </h4>

                  <p className="whitespace-pre-wrap break-words font-normal text-ink-muted">
                    {segment.text}
                  </p>
                </section>
              ))}
            </div>

            {!source.segments.length && (
              <p className="whitespace-pre-wrap break-words rounded-xl border border-line bg-surface p-3.5 text-xs leading-6 text-ink-muted shadow-2xs">
                {source.text || t("assessments:aiWorkspace.metadataOnly")}
              </p>
            )}

            {run.sources.find((s) => s.id === source.id)?.removed && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-amber-800">
                {t("assessments:aiWorkspace.removedSource")}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-center border-brand-200 bg-brand-50/70 font-semibold text-brand-700 hover:bg-brand-100/80"
              disabled={locked}
              onClick={() => {
                setAdd(true);
              }}
            >
              <Plus size={16} className="mr-1" />
              {t("assessments:aiWorkspace.addSource")}
            </Button>

            <div className="flex items-center justify-between px-1 text-xs text-ink-subtle">
              <span>
                {t(
                  run.live
                    ? "assessments:live.documentSourceSelectionHelp"
                    : "assessments:aiWorkspace.sourceSelectionHelp",
                )}
              </span>

              <button
                type="button"
                className="select-none font-semibold text-brand-700 hover:underline disabled:opacity-50"
                disabled={locked || !selectableSources.length}
                onClick={() => {
                  const targetState = !allSelected;
                  for (const s of selectableSources) {
                    store.selectSource(run.id, s.id, targetState);
                  }
                }}
              >
                {allSelected
                  ? t(
                      run.live
                        ? "assessments:live.documentClearSources"
                        : "assessments:aiWorkspace.clearSampleSources",
                    )
                  : t(
                      run.live
                        ? "assessments:live.documentSelectSources"
                        : "assessments:aiWorkspace.selectSampleSources",
                      {
                        count: selectableSources.length,
                      },
                    )}
              </button>
            </div>

            <div className="space-y-2">
              {activeSources.map((s) => (
                <div
                  key={s.id}
                  className={cn(
                    "rounded-xl border p-3 shadow-2xs transition-all",
                    s.selected
                      ? "border-brand-300 bg-brand-50/40 ring-1 ring-brand-200"
                      : "border-line bg-surface hover:border-line-dark",
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 rounded accent-brand-600"
                      checked={s.selected}
                      disabled={locked || s.kind === "local"}
                      aria-label={t("assessments:aiWorkspace.useSource", {
                        name: s.name,
                      })}
                      onChange={(e) =>
                        store.selectSource(run.id, s.id, e.target.checked)
                      }
                    />

                    <button
                      type="button"
                      className="min-w-0 flex-1 break-words text-left text-xs font-semibold leading-5 text-ink hover:text-brand-700"
                      onClick={() =>
                        store.view(run.id, { sourceId: s.id, segmentId: null })
                      }
                    >
                      <div className="flex items-center gap-1.5 text-ink">
                        <FileText
                          size={14}
                          className="shrink-0 text-brand-600"
                        />
                        <span className="truncate">{s.name}</span>
                      </div>

                      <p className="mt-1 text-[11px] font-normal tabular-nums text-ink-subtle">
                        {Math.ceil(s.size / 1024)} KB ·{" "}
                        {t(
                          s.kind === "remote"
                            ? "assessments:live.sourceRead"
                            : s.kind === "sample"
                              ? "assessments:aiWorkspace.sample"
                              : "assessments:aiWorkspace.previewOnly",
                        )}
                        {s.segments.length > 0 &&
                          ` · ${t("assessments:aiWorkspace.segmentsCount", { count: s.segments.length })}`}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={locked}
                      className="rounded-lg p-1 text-ink-subtle transition-colors hover:bg-rose-500/10 hover:text-rose-700 disabled:opacity-50"
                      aria-label={t("assessments:aiWorkspace.removeSource", {
                        name: s.name,
                      })}
                      onClick={() => setRemove(s.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}

              {!activeSources.length && (
                <p className="p-4 text-center text-xs text-ink-subtle">
                  {t(
                    run.live
                      ? "assessments:live.documentNoSources"
                      : "assessments:aiWorkspace.noSources",
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={add}
        title={t("assessments:aiWorkspace.addSource")}
        onClose={run.busy ? undefined : () => setAdd(false)}
      >
        <AiDocumentUpload run={run} onUploaded={() => setAdd(false)} />
      </Modal>

      <ConfirmDialog
        open={Boolean(remove)}
        title={t("assessments:aiWorkspace.removeTitle")}
        description={t("assessments:aiWorkspace.removeHelp")}
        helpText=""
        onCancel={() => setRemove(null)}
        onConfirm={() => {
          if (remove) store.removeSource(run.id, remove);
          setRemove(null);
        }}
      />
    </aside>
  );
}
