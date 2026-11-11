import { useEffect, useRef, useState } from "react";

import {
  ArrowLeft,
  FileText,
  Columns2,
  PanelLeftClose,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

import { Button, Modal } from "@/components/ui";

import ConfirmDialog from "@/components/common/ConfirmDialog";

import { useTranslation } from "@/shared/i18n";

import { AiDocumentUpload } from "./AiDocumentUpload";

import { aiWorkspaceStore as store } from "./aiWorkspaceStore";

import { catalogSourceLocation } from "../directory/catalogLabels";
import { inputsLocked, type AiRun } from "./aiWorkspaceModel";

export function AiSourcePanel({ run }: { run: AiRun }) {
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

  return (
    <aside
      aria-label={t("assessments:aiWorkspace.sources")}
      className="flex h-full min-h-0 min-w-0 flex-col border-r border-slate-200 bg-slate-50/70"
    >
      <div className="flex items-center justify-between border-b border-slate-200 bg-white/80 px-3.5 py-3 backdrop-blur-xs">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
            <FileText size={15} />
          </span>

          <h2
            ref={heading}
            tabIndex={-1}
            className="text-sm font-bold text-slate-900 outline-none"
          >
            {t("assessments:aiWorkspace.sources")}{" "}
            <span className="text-xs font-normal tabular-nums text-slate-500">
              ({activeSources.length})
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 xl:block"
            aria-label={t("assessments:aiWorkspace.resizeSource")}
            aria-pressed={Boolean(run.view.sourceWide)}
            onClick={() =>
              store.view(run.id, { sourceWide: !run.view.sourceWide })
            }
          >
            <Columns2 size={16} />
          </button>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
            aria-label={t("assessments:aiWorkspace.hideSources")}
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

      <div
        ref={region}
        className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-200"
      >
        {source ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs font-semibold text-slate-700 hover:text-sky-700"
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
                className="h-8 px-2 text-xs font-semibold text-slate-700"
                onClick={() => setAdd(true)}
              >
                <Plus size={13} className="mr-1" />

                {t("assessments:aiWorkspace.addSource")}
              </Button>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-sm font-bold text-slate-900">
                    {source.name}
                  </h3>

                  <p className="mt-0.5 text-xs text-slate-500">
                    {t(
                      source.kind === "remote"
                        ? "assessments:live.sourceRead"
                        : source.kind === "sample"
                          ? "assessments:aiWorkspace.sampleSource"
                          : "assessments:aiWorkspace.localSource",
                    )}
                    {" · "}
                    {Math.ceil(source.size / 1024)} KB
                  </p>
                </div>
              </div>

              {/* Source selection toggle */}

              <label className="flex items-center gap-2 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={source.selected}
                  onChange={(e) =>
                    store.selectSource(run.id, source.id, e.target.checked)
                  }
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />

                <span>{t("assessments:live.toggleSourceSelection")}</span>
              </label>
            </div>

            {source.warnings && source.warnings.length > 0 && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900"
              >
                <ul className="list-disc pl-4">
                  {source.warnings.map((w) => (
                    <li key={w}>
                      {t(`assessments:live.sourceWarnings.${w.split(":")[0]}`, {
                        page: w.split(":")[1],

                        defaultValue: t(
                          "assessments:live.sourceWarnings.checkOriginal",
                        ),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Compact AI Source Guide Banner */}

            <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950 shadow-2xs">
              <Sparkles size={14} className="shrink-0 text-indigo-600" />

              <span className="leading-snug">
                {source.kind === "remote"
                  ? t("assessments:live.sourceTextHelp", {
                      count: source.segments.length,
                    })
                  : source.template === "reading"
                    ? t("assessments:aiWorkspace.sourceSummaryReading")
                    : source.template === "language"
                      ? t("assessments:aiWorkspace.sourceSummaryLanguage")
                      : t("assessments:aiWorkspace.sourceSummaryLocal")}
              </span>
            </div>

            {source.kind !== "local" && source.segments.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs">
                <summary className="cursor-pointer font-semibold text-slate-700 hover:text-slate-900 select-none">
                  {t("assessments:aiWorkspace.sourceOutline", {
                    count: source.segments.length,
                  })}
                </summary>

                <ul className="mt-2 space-y-1 text-slate-600 pl-2 border-l-2 border-indigo-200">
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
                        className="truncate block w-full text-left text-xs text-indigo-600 hover:text-indigo-800 hover:underline"
                      >
                        {catalogSourceLocation(t, segment.location)}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="space-y-2.5">
              {source.segments.map((segment) => (
                <section
                  key={segment.id}
                  tabIndex={-1}
                  data-source-segment={segment.id}
                  className={`rounded-xl border p-3.5 text-xs leading-6 outline-none transition-all shadow-2xs ${
                    run.view.segmentId === segment.id
                      ? "border-sky-400 bg-sky-50/90 ring-2 ring-sky-200"
                      : "border-slate-200/90 bg-white"
                  }`}
                >
                  <h4 className="mb-1.5 text-xs font-bold text-sky-800">
                    {catalogSourceLocation(t, segment.location)}
                  </h4>

                  <p className="whitespace-pre-wrap break-words text-slate-700 font-normal">
                    {segment.text}
                  </p>
                </section>
              ))}
            </div>

            {!source.segments.length && (
              <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-6 text-slate-700 shadow-2xs">
                {source.text || t("assessments:aiWorkspace.metadataOnly")}
              </p>
            )}

            {run.sources.find((s) => s.id === source.id)?.removed && (
              <p className="text-xs leading-5 text-amber-800 bg-amber-50 rounded-lg p-2.5 border border-amber-200">
                {t("assessments:aiWorkspace.removedSource")}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-center border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100/80 font-semibold"
              disabled={locked}
              onClick={() => {
                setAdd(true);
              }}
            >
              <Plus size={16} className="mr-1" />

              {t("assessments:aiWorkspace.addSource")}
            </Button>

            <div className="flex items-center justify-between px-1 text-xs text-slate-500">
              <span>
                {t(
                  run.live
                    ? "assessments:live.documentSourceSelectionHelp"
                    : "assessments:aiWorkspace.sourceSelectionHelp",
                )}
              </span>

              <button
                type="button"
                className="font-medium text-sky-700 hover:underline disabled:opacity-50 select-none"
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
                  className={`rounded-xl border p-3 transition-all shadow-2xs ${
                    s.selected
                      ? "border-sky-300 bg-sky-50/40 ring-1 ring-sky-200"
                      : "border-slate-200/90 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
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
                      className="min-w-0 flex-1 break-words text-left text-xs font-semibold leading-5 text-slate-800 hover:text-sky-700"
                      onClick={() =>
                        store.view(run.id, { sourceId: s.id, segmentId: null })
                      }
                    >
                      <div className="flex items-center gap-1.5 text-slate-900">
                        <FileText size={14} className="shrink-0 text-sky-600" />

                        <span className="truncate">{s.name}</span>
                      </div>

                      <p className="mt-1 text-[11px] font-normal text-slate-500">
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
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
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
                <p className="p-4 text-center text-xs text-slate-500">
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
