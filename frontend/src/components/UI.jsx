import React, { useEffect, useId, useRef, useState } from "react";
import {
  X,
  Search,
  Inbox,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronRight,
  UploadCloud,
} from "lucide-react";

const buttonBaseClasses =
  "button inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-[5px] border border-solid border-transparent px-4 py-[9px] text-[14px] font-[760] no-underline transition-[background,border-color,transform,box-shadow] duration-150 active:enabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-[0.48]";
const buttonVariantClasses = {
  primary:
    "button--primary border-accent-600 bg-accent-600 text-white shadow-[0_2px_0_rgba(157,67,17,0.14)] hover:enabled:border-accent-700 hover:enabled:bg-accent-700",
  secondary:
    "button--secondary border-brand-700 bg-white text-brand-800 hover:bg-brand-50",
  ghost:
    "button--ghost border-transparent bg-transparent px-2 text-brand-800 hover:bg-brand-50",
  light:
    "button--light border-[rgba(255,255,255,0.55)] bg-white text-brand-900",
  danger: "button--danger",
};
const buttonSizeClasses = {
  sm: "button--sm min-h-[34px] px-[11px] py-1.5 text-[12px]",
  md: "button--md",
  lg: "button--lg min-h-12 px-5 py-[11px]",
};
const badgeToneClasses = {
  success:
    "badge--success border-[#c5e7d4] bg-[var(--green-100)] text-[var(--green-700)]",
  warning:
    "badge--warning border-[#f0dc9d] bg-[var(--yellow-100)] text-[var(--yellow-800)]",
  danger:
    "badge--danger border-[#efc7c5] bg-[var(--red-100)] text-[var(--red-700)]",
  info: "badge--info border-[#c5e1ef] bg-brand-100 text-brand-800",
  neutral: "badge--neutral border-[#dbe2e6] bg-[#edf1f3] text-ink-muted",
};
const noticeToneClasses = {
  info: "inline-notice--info border-[#c6dfe9] border-l-brand-700 bg-brand-50 text-brand-900",
  danger:
    "inline-notice--danger border-[#efcbc8] border-l-[var(--red-700)] bg-[#fff7f6] text-[var(--red-700)]",
  success:
    "inline-notice--success border-[#cbe8d7] border-l-[var(--green-700)] bg-[#f2fbf6] text-[var(--green-700)]",
  warning:
    "inline-notice--warning border-[#f1dea7] border-l-[#d18b00] bg-[#fffaf0] text-[var(--yellow-800)]",
};

export function buttonClassName({
  variant = "primary",
  size = "md",
  className = "",
} = {}) {
  return `${buttonBaseClasses} ${buttonVariantClasses[variant] || `button--${variant}`} ${buttonSizeClasses[size] || `button--${size}`} ${className}`;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  icon: Icon,
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, className })}
      {...props}
    >
      {Icon ? <Icon size={17} aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Badge({ children, tone = "neutral" }) {
  return (
    <span
      className={`badge inline-flex min-h-6 items-center justify-center whitespace-nowrap rounded-full border border-solid border-transparent px-[9px] py-[3px] text-[10px] font-extrabold ${badgeToneClasses[tone] || badgeToneClasses.neutral}`}
    >
      {children}
    </span>
  );
}

export function statusTone(status = "") {
  const v = String(status).toLowerCase();
  if (
    ["active", "present", "completed", "returned", "success", "submitted"].some(
      (x) => v.includes(x),
    )
  )
    return "success";
  if (
    ["pending", "late", "draft", "grading", "upcoming", "warning"].some((x) =>
      v.includes(x),
    )
  )
    return "warning";
  if (
    ["inactive", "absent", "error", "locked", "needs mentor", "dropped"].some(
      (x) => v.includes(x),
    )
  )
    return "danger";
  if (["info", "excused", "transferred"].some((x) => v.includes(x)))
    return "info";
  return "neutral";
}

export function StatusBadge({ status }) {
  return <Badge tone={statusTone(status)}>{status}</Badge>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  breadcrumbs,
  variant = "default",
  meta,
}) {
  return (
    <header className={`page-header page-header--${variant}`}>
      <div className="page-header__copy">
        {breadcrumbs ? <div className="breadcrumbs">{breadcrumbs}</div> : null}
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
        {meta ? <div className="page-header__meta">{meta}</div> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
      {variant === "welcome" ? (
        <div className="page-header__architecture" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      ) : null}
    </header>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className = "",
}) {
  return (
    <section className={`section ${className}`}>
      {(title || actions) && (
        <div className="section__header">
          <div>
            {title ? <h2>{title}</h2> : null}
            {description ? <p>{description}</p> : null}
          </div>
          {actions ? <div className="section__actions">{actions}</div> : null}
        </div>
      )}
      <div className="section__body">{children}</div>
    </section>
  );
}

export function MetricStrip({ items }) {
  return (
    <div className="metric-strip" role="list">
      {items.map((item) => (
        <div className="metric-strip__item" key={item.label} role="listitem">
          <div className="metric-strip__label">{item.label}</div>
          <div className="metric-strip__value">{item.value}</div>
          {item.note ? (
            <div
              className={`metric-strip__note ${item.tone ? `text-${item.tone}` : ""}`}
            >
              {item.note}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
export function Progress({ value, label, compact = false }) {
  const safeValue = Math.min(100, Math.max(0, value));
  return (
    <div
      className={`progress min-w-[120px] ${compact ? "progress--compact" : ""}`}
    >
      {label ? (
        <div className="progress__meta mb-[7px] flex items-center justify-between gap-3 text-[11px] text-ink-muted">
          <span>{label}</span>
          <strong className="text-brand-800">{safeValue}%</strong>
        </div>
      ) : null}
      <div
        className={`progress__track h-[7px] overflow-hidden rounded-[1px] bg-[#e5eaed] ${compact ? "h-[5px]" : ""}`}
        role="progressbar"
        aria-label={label || "Progress"}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={safeValue}
      >
        <span
          className="block h-full bg-brand-600"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}
export function SearchField({ value, onChange, placeholder = "Search…" }) {
  return (
    <label className="search-field relative flex min-w-[min(360px,100%)] flex-1 items-center">
      <Search
        className="absolute left-3 text-ink-subtle"
        size={18}
        aria-hidden="true"
      />
      <input
        className="pl-10"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </label>
  );
}

export function Tabs({ items, active, onChange, label = "Content filters" }) {
  const handleKeyDown = (event, index) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) %
            items.length;
    const next = items[nextIndex];
    onChange?.(typeof next === "string" ? next : next.key);
    const tabs =
      event.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
    tabs?.[nextIndex]?.focus();
  };
  return (
    <div
      className="tabs mb-5 flex gap-7 overflow-x-auto border-b border-solid border-line [scrollbar-width:none]"
      role="tablist"
      aria-label={label}
    >
      {items.map((item, index) => {
        const key = typeof item === "string" ? item : item.key;
        const itemLabel = typeof item === "string" ? item : item.label;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active === key}
            tabIndex={active === key ? 0 : -1}
            className={`relative min-h-[46px] flex-none border-0 bg-transparent px-0.5 py-0 text-[13px] font-bold text-ink-muted ${active === key ? "is-active text-brand-800" : ""}`}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onClick={() => onChange?.(key)}
          >
            {itemLabel}
          </button>
        );
      })}
    </div>
  );
}

export function DataTable({
  columns,
  rows,
  emptyTitle = "No data yet",
  emptyText = "Data will appear here when it is created.",
  rowKey,
  pageSize = 20,
}) {
  const [page, setPage] = useState(1);
  if (!rows?.length)
    return <EmptyState title={emptyTitle} description={emptyText} />;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const visibleRows = rows.slice((page - 1) * pageSize, page * pageSize);
  return (
    <div className="table-wrap w-full overflow-x-auto">
      <table className="data-table min-w-[720px] w-full border-collapse">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                className="h-[42px] whitespace-nowrap border-b border-solid border-line-dark bg-surface-muted px-[13px] py-0 text-left text-[10px] uppercase tracking-[0.055em] text-ink-muted"
                key={col.key}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row, index) => (
            <tr
              className="last:[&>td]:border-b-0 hover:bg-[#fbfcfd]"
              key={rowKey ? row[rowKey] : row.id || row.code || index}
            >
              {columns.map((col) => (
                <td
                  className="min-h-[55px] border-b border-solid border-line p-[13px] align-middle text-[13px] text-ink-muted"
                  key={col.key}
                  data-label={col.label}
                >
                  {col.render ? col.render(row, index) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 ? (
        <div className="table-pagination" aria-label="Table pagination">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button
            type="button"
            disabled={page === pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({ title = "No data yet", description, action }) {
  return (
    <div className="empty-state grid min-h-[230px] place-content-center place-items-center p-[35px] text-center">
      <div
        className="empty-state__icon grid h-[49px] w-[49px] place-items-center rounded-full bg-brand-50 text-brand-700"
        aria-hidden="true"
      >
        <Inbox size={24} />
      </div>
      <h3 className="mb-[7px] mt-[14px]">{title}</h3>
      {description ? (
        <p className="max-w-[430px] text-[13px]">{description}</p>
      ) : null}
      {action}
    </div>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
}) {
  const headingRef = useRef(null);
  const dialogRef = useRef(null);
  const returnFocusRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handler = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [
        ...dialogRef.current.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ];
      if (!focusable.length) {
        event.preventDefault();
        headingRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handler);
    headingRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="modal-backdrop fixed inset-0 z-[90] grid place-items-center bg-[rgba(7,36,52,0.52)] p-6"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        ref={dialogRef}
        className={`modal modal--${size} max-h-[min(820px,calc(100vh-48px))] overflow-auto rounded bg-white shadow-md ${size === "lg" ? "w-[min(860px,100%)]" : "w-[min(580px,100%)]"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        aria-describedby={description ? "modal-description" : undefined}
      >
        <div className="modal__header sticky top-0 z-[2] flex items-start justify-between gap-4 border-b border-solid border-line bg-white px-[22px] py-5">
          <div>
            <h2
              className="m-0 text-[20px]"
              id="modal-title"
              tabIndex="-1"
              ref={headingRef}
            >
              {title}
            </h2>
            {description ? (
              <p className="mb-0 mt-1.5 text-[13px]" id="modal-description">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="modal__body p-[22px]">{children}</div>
        {footer ? (
          <div className="modal__footer sticky bottom-0 flex justify-end gap-[9px] border-t border-solid border-line bg-white px-[22px] py-[15px]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Toast({ tone = "success", children, onClose }) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "danger"
        ? AlertTriangle
        : Info;
  return (
    <div
      className={`toast toast--${tone} fixed right-6 top-[86px] z-[100] grid min-w-[310px] max-w-[440px] grid-cols-[auto_1fr_auto] items-center gap-[10px] rounded-sm border border-solid border-line border-l-4 bg-white px-[14px] py-[13px] text-[13px] font-[650] shadow-md ${tone === "danger" ? "border-l-[var(--red-700)]" : "border-l-[var(--green-700)]"}`}
      role={tone === "danger" ? "alert" : "status"}
      aria-live={tone === "danger" ? "assertive" : "polite"}
    >
      <Icon size={19} aria-hidden="true" />
      <span>{children}</span>
      {onClose ? (
        <button
          className="border-0 bg-transparent p-[3px]"
          type="button"
          onClick={onClose}
          aria-label="Close notification"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
function labelFieldControls(node, labelId, messageId) {
  if (!React.isValidElement(node)) return node;
  if (
    typeof node.type === "string" &&
    ["input", "select", "textarea"].includes(node.type)
  ) {
    const describedBy =
      [node.props["aria-describedby"], messageId].filter(Boolean).join(" ") ||
      undefined;
    return React.cloneElement(node, {
      "aria-labelledby":
        node.props["aria-label"] || node.props["aria-labelledby"]
          ? node.props["aria-labelledby"]
          : labelId,
      "aria-describedby": describedBy,
    });
  }
  if (node.type === "label") return node;
  if (!node.props.children) return node;
  return React.cloneElement(
    node,
    undefined,
    React.Children.map(node.props.children, (child) =>
      labelFieldControls(child, labelId, messageId),
    ),
  );
}

export function Field({ label, required, error, hint, children }) {
  const labelId = useId();
  const messageId = useId();
  const hasMessage = Boolean(error || hint);
  return (
    <div
      className={`field grid min-w-0 gap-[7px] ${error ? "field--error" : ""}`}
    >
      <span
        id={labelId}
        className="field__label text-[13px] font-[720] text-ink"
      >
        {label}
        {required ? (
          <b className="text-[var(--red-700)]" aria-hidden="true">
            {" "}
            *
          </b>
        ) : null}
      </span>
      {React.Children.map(children, (child) =>
        labelFieldControls(child, labelId, hasMessage ? messageId : undefined),
      )}
      {error ? (
        <span
          id={messageId}
          className="field__error text-[12px] leading-[1.45] text-[var(--red-700)]"
          role="alert"
        >
          {error}
        </span>
      ) : hint ? (
        <span
          id={messageId}
          className="field__hint text-[12px] leading-[1.45] text-ink-subtle"
        >
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function UploadZone({
  title = "Drop a file here",
  description = "Or choose a file from your device",
  accept = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp4,.png,.jpg,.jpeg",
  maxSizeMb = 10,
  onChange,
}) {
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const handleChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const extensions = accept
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.startsWith("."));
    const extension = file.name.includes(".")
      ? `.${file.name.split(".").pop().toLowerCase()}`
      : "";
    if (!file.size) {
      setError("Choose a file that is not empty.");
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    if (extensions.length && !extensions.includes(extension)) {
      setError(`Choose one of these file types: ${extensions.join(", ")}.`);
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(`File must be ${maxSizeMb} MB or smaller.`);
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    setError("");
    setSelected(file);
    onChange?.(file);
  };
  return (
    <label className="upload-zone flex min-h-[190px] cursor-pointer flex-col items-center justify-center gap-[7px] rounded-sm border border-dashed border-[#aebdc5] bg-surface-muted p-7 text-center text-brand-700 hover:border-brand-600 hover:bg-brand-50">
      <UploadCloud size={28} />
      <strong className="text-ink">{title}</strong>
      <span className="text-ink-subtle">{description}</span>
      <small className="text-ink-subtle">
        Supported formats: {accept} · Max {maxSizeMb} MB
      </small>
      <input
        className="pointer-events-none absolute opacity-0"
        type="file"
        accept={accept}
        onChange={handleChange}
      />
      {selected ? <small role="status">Selected: {selected.name}</small> : null}
      {error ? (
        <small className="text-danger" role="alert">
          {error}
        </small>
      ) : null}
    </label>
  );
}

export function InlineNotice({ tone = "info", title, children }) {
  const Icon =
    tone === "danger"
      ? AlertTriangle
      : tone === "success"
        ? CheckCircle2
        : Info;
  return (
    <div
      className={`inline-notice mb-[18px] grid grid-cols-[auto_1fr] items-start gap-[11px] rounded-sm border border-solid border-l-[3px] px-[14px] py-[13px] ${noticeToneClasses[tone] || noticeToneClasses.info}`}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon size={19} aria-hidden="true" />
      <div>
        <strong className="text-[13px]">{title}</strong>
        {children ? (
          <p className="mb-0 mt-1 text-[12px] leading-[1.5] text-inherit">
            {children}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ConflictNotice({ message, onReload }) {
  return (
    <div
      className={`inline-notice conflict-notice mb-[18px] grid grid-cols-[auto_1fr] items-start gap-[11px] rounded-sm border border-solid border-l-[3px] px-[14px] py-[13px] ${noticeToneClasses.danger}`}
      role="alert"
    >
      <AlertTriangle size={19} aria-hidden="true" />
      <div>
        <strong className="text-[13px]">Data changed on the server</strong>
        <p className="mb-0 mt-1 text-[12px] leading-[1.5] text-inherit">
          {message ||
            "Reload the latest version before trying again. Your current input has been preserved."}
        </p>
        <Button size="sm" variant="secondary" onClick={onReload}>
          Reload latest
        </Button>
      </div>
    </div>
  );
}

export function ConflictMessage({ message, onReload }) {
  return (
    <span className="conflict-message">
      <span>{message}</span>
      <button type="button" onClick={onReload}>
        Reload latest
      </button>
    </span>
  );
}
export function ListLink({ title, meta, right, onClick }) {
  return (
    <button type="button" className="list-link" onClick={onClick}>
      <span>
        <strong>{title}</strong>
        {meta ? <small>{meta}</small> : null}
      </span>
      <span className="list-link__right">
        {right}
        <ChevronRight size={18} />
      </span>
    </button>
  );
}
