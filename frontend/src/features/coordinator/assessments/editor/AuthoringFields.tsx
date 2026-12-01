import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import type { QuestionLinterIssueDto } from "../types/catalog";

export const AuthoringIssues = createContext<QuestionLinterIssueDto[]>([]);
export const controlClass =
  "block h-10 w-full min-w-0 rounded-xl border border-line-dark bg-surface px-3 text-sm text-ink shadow-2xs outline-none transition-colors hover:border-slate-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 disabled:bg-surface-muted disabled:text-ink-subtle";
type InputA11y = {
  id: string;
  "data-field": string;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
};

export function AuthoringField({
  name,
  label,
  hint,
  labelTrailing,
  required,
  className,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  labelTrailing?: ReactNode;
  required?: boolean;
  className?: string;
  children: (attributes: InputA11y) => ReactNode;
}) {
  const { t } = useTranslation();
  const issues = useContext(AuthoringIssues).filter(
    (i) => i.field === name && i.severity === "blocker",
  );
  const id = `authoring-${name.replaceAll(".", "-")}`;
  const message = issues[0];
  const description = message ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2 min-h-[1.375rem]">
        <label
          htmlFor={id}
          className="block text-xs font-semibold tracking-tight text-ink-muted sm:text-sm break-words"
          title={label}
        >
          {label}
          {required && (
            <span className="ml-1 text-rose-600 font-bold" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {labelTrailing}
      </div>
      <div>
        {children({
          id,
          "data-field": name,
          "aria-invalid": Boolean(message),
          "aria-describedby": description,
        })}
      </div>
      {message ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="break-words text-xs font-medium leading-5 text-rose-700"
        >
          {t(message.i18nKey, {
            defaultValue: t("assessments:authoring.validation.checkField"),
            ...message.params,
          })}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs leading-5 text-ink-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function GrowingTextArea({
  value,
  minHeight = 42,
  maxHeight = 600,
  rows = 1,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  minHeight?: number;
  maxHeight?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const style = window.getComputedStyle(el);
    const border =
      (parseFloat(style.borderTopWidth) || 0) +
      (parseFloat(style.borderBottomWidth) || 0);
    const measuredHeight = Math.ceil(el.scrollHeight + border + 1);
    const isClamped = measuredHeight > maxHeight;
    const nextHeight = isClamped
      ? maxHeight
      : Math.max(minHeight, measuredHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = isClamped ? "auto" : "hidden";
  }, [minHeight, maxHeight]);

  useLayoutEffect(() => {
    resize();
  }, [value, resize]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let lastWidth = el.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== lastWidth) {
        lastWidth = el.clientWidth;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(resize);
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [resize]);

  return (
    <textarea
      {...props}
      ref={ref}
      value={value}
      rows={rows}
      className={cn(
        controlClass,
        "h-auto resize-none py-2 leading-6 overflow-hidden custom-scrollbar",
        className,
      )}
    />
  );
}
