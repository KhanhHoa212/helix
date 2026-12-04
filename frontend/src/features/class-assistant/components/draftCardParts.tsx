import type { ComponentType, ReactNode, SVGProps } from "react";
import { AlertTriangle, Check, Info, Pencil, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { ClassAssistantNotice } from "../types";

/** Pieces shared by the class, course and program draft cards. */

type HeaderIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

/** Where the pages of the created things are, for the role that is using the assistant. */
export interface AssistantLinks {
  program(id: number): string;
  course(id: number): string;
  class(id: number): string;
}

export const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-2.5 text-sm text-ink transition-colors focus-visible:border-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20";

export function DraftCardShell({
  label,
  title,
  icon: Icon,
  canConfirm,
  notices,
  children,
}: {
  label: string;
  title: string;
  icon: HeaderIcon;
  canConfirm: boolean;
  notices: ClassAssistantNotice[] | null;
  children: ReactNode;
}) {
  const { t } = useTranslation("classAssistant");
  const hasBlocking = Boolean(notices?.some((notice) => notice.blocking));
  const tone = canConfirm ? "success" : hasBlocking ? "danger" : "info";
  const badgeKey = canConfirm
    ? "draft.badgeReady"
    : hasBlocking
      ? "draft.badgeNeedsFix"
      : "draft.badgeDrafting";

  return (
    <section
      aria-label={label}
      className="overflow-hidden rounded-2xl border border-brand-200/80 bg-white shadow-[0_6px_22px_rgb(8_46_79_/_0.07)]"
    >
      <div className="dashboard-hero-surface flex items-center justify-between gap-2 border-b border-brand-100 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border border-brand-200/80 bg-white text-brand-700 shadow-2xs"
          >
            <Icon size={13} />
          </span>
          <h3 className="m-0 truncate text-xs font-bold tracking-tight text-brand-950">
            {title}
          </h3>
        </div>
        <Badge tone={tone}>{t(badgeKey)}</Badge>
      </div>
      {children}
    </section>
  );
}

export function DraftRow({
  label,
  editLabel,
  onEdit,
  editing,
  disabled,
  children,
}: {
  label: string;
  editLabel: string;
  /** Without a handler the row has no pencil. */
  onEdit?: () => void;
  editing?: boolean;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[96px_1fr_auto] items-start gap-2.5 py-2.5">
      <dt className="pt-0.5 text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-sm text-ink tabular-nums">
        {children}
      </dd>
      {onEdit && !editing ? (
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          aria-label={editLabel}
          title={editLabel}
          className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-subtle transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Pencil size={13} aria-hidden="true" />
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

export function EditActions({
  onSave,
  onCancel,
  canSave,
  busy,
}: {
  onSave: () => void;
  onCancel: () => void;
  canSave: boolean;
  busy: boolean;
}) {
  const { t } = useTranslation("classAssistant");
  return (
    <div className="mt-2 flex gap-2">
      <button
        type="button"
        onClick={onSave}
        disabled={!canSave || busy}
        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Check size={14} aria-hidden="true" />
        {t("draft.save")}
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink-muted transition-colors hover:bg-slate-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <X size={14} aria-hidden="true" />
        {t("draft.cancel")}
      </button>
    </div>
  );
}

export interface DraftNoticeAction {
  label: string;
  onClick: () => void;
  icon?: "edit" | "use";
}

/** Concise alerts below the review fields: soft amber for optional warnings, red when blocking confirmation. */
export function DraftNotices({
  notices,
  actionsFor,
  scopeFor,
  disabled = false,
}: {
  notices: ClassAssistantNotice[] | null;
  actionsFor?: (
    notice: ClassAssistantNotice,
    index: number,
  ) => DraftNoticeAction[];
  scopeFor?: (notice: ClassAssistantNotice, index: number) => string | null;
  disabled?: boolean;
}) {
  const { t } = useTranslation("classAssistant");
  if (!notices?.length) return null;

  return (
    <ul
      aria-label={t("draft.notices")}
      className="m-0 list-none space-y-1.5 border-t border-slate-100 px-3.5 py-2.5"
    >
      {notices.map((notice, index) => {
        const Icon = notice.blocking ? AlertTriangle : Info;
        const actions = actionsFor?.(notice, index) ?? [];
        const scope = scopeFor?.(notice, index) ?? null;
        return (
          <li
            key={`${index}-${notice.code ?? ""}-${notice.text}`}
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs",
              notice.blocking
                ? "border-[#efcbc8] bg-[#fff7f6] text-[var(--red-700)]"
                : "border-amber-200/80 bg-amber-50/55 text-amber-900",
            )}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <Icon
                size={14}
                className={cn(
                  "mt-0.5 shrink-0",
                  notice.blocking ? "text-[var(--red-700)]" : "text-amber-600",
                )}
                aria-hidden="true"
              />
              <p className="m-0 min-w-0 whitespace-pre-wrap break-words leading-relaxed">
                {scope ? (
                  <span className="font-semibold">{scope}: </span>
                ) : null}
                {notice.text}
              </p>
            </div>
            {actions.length > 0 ? (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                {actions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    disabled={disabled}
                    onClick={action.onClick}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center rounded-lg border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-40",
                      action.icon === "use"
                        ? "border-brand-300 bg-white text-brand-800 hover:bg-brand-50"
                        : notice.blocking
                          ? "border-[#e9b6b2] bg-white text-[var(--red-700)] hover:bg-[#fae8e7]/50"
                          : "border-amber-300/80 bg-white text-amber-900 hover:bg-amber-100/60",
                    )}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What the footer line says when it is not about sessions: ready, blocked by a problem, or still missing something. */
export function footerKey(
  canConfirm: boolean,
  missingCount: number,
  notices: ClassAssistantNotice[] | null,
): "draft.ready" | "draft.blocked" | "draft.incomplete" {
  if (canConfirm) return "draft.ready";
  return missingCount === 0 && notices?.some((notice) => notice.blocking)
    ? "draft.blocked"
    : "draft.incomplete";
}

export function DraftFooter({
  text,
  canConfirm,
  locked,
  confirming,
  createLabel,
  onConfirm,
}: {
  text: string;
  canConfirm: boolean;
  locked: boolean;
  confirming: boolean;
  createLabel: string;
  onConfirm: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-3.5 py-3">
      <p
        className={cn(
          "m-0 text-xs font-medium tabular-nums",
          canConfirm ? "text-[var(--green-700)]" : "text-ink-muted",
        )}
        aria-live="polite"
      >
        {text}
      </p>
      <Button
        size="sm"
        onClick={onConfirm}
        isLoading={confirming}
        disabled={!canConfirm || locked}
      >
        {createLabel}
      </Button>
    </div>
  );
}
