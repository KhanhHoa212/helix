import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { buttonClassName } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { toPagePx, toScreenPx } from "@/shared/utils/zoom";

export interface ActionMenuItem {
  label: string;
  icon?: LucideIcon;
  tone?: "default" | "danger";
  onSelect: () => void;
  disabled?: boolean;
  divider?: boolean;
  title?: string;
}

interface ActionMenuProps {
  items: ActionMenuItem[];
  label?: string;
  triggerClassName?: string;
  triggerIcon?: LucideIcon;
  size?: "sm" | "md";
  /** Shows a labelled button (with a caret) instead of the icon-only trigger. */
  triggerText?: string;
  triggerVariant?: "primary" | "outline";
}

export default function ActionMenu({
  items,
  label,
  triggerClassName,
  triggerIcon: TriggerIcon = MoreHorizontal,
  size = "md",
  triggerText,
  triggerVariant = "primary",
}: ActionMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [dialogOwner, setDialogOwner] = useState<string | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;

    const owner =
      rootRef.current
        ?.closest('[role="dialog"]')
        ?.getAttribute("aria-labelledby") ?? undefined;
    setDialogOwner(owner);

    const placeMenu = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuWidth = toScreenPx(menuRef.current?.offsetWidth || 176);
      const menuHeight = toScreenPx(menuRef.current?.offsetHeight || 140);
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= menuHeight + 8
          ? rect.bottom + 4
          : Math.max(8, rect.top - menuHeight - 4);
      // Icon-only triggers sit at the right edge, so the menu opens leftwards; a labelled trigger opens from its left edge.
      const left = Math.min(
        window.innerWidth - menuWidth - 8,
        Math.max(8, triggerText ? rect.left : rect.right - menuWidth),
      );
      setPosition({ top: toPagePx(top), left: toPagePx(left) });
    };

    placeMenu();
    menuRef.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, triggerText]);

  useEffect(() => {
    if (!open) return undefined;

    const close = (event: MouseEvent) => {
      if (
        !rootRef.current?.contains(event.target as Node) &&
        !menuRef.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        aria-label={
          triggerText ? undefined : (label ?? t("common:actions.more"))
        }
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={
          triggerText
            ? buttonClassName({
                variant: triggerVariant,
                size: "sm",
                className: triggerClassName,
              })
            : cn(
                "grid place-items-center rounded-lg border border-transparent bg-transparent text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                size === "sm" ? "h-8 w-8 min-h-0 min-w-0" : "min-h-11 min-w-11",
                triggerClassName,
              )
        }
      >
        <TriggerIcon size={size === "sm" ? 16 : 18} aria-hidden="true" />
        {triggerText && <span>{triggerText}</span>}
        {triggerText && <ChevronDown size={14} aria-hidden="true" />}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              data-dialog-owner={dialogOwner}
              onKeyDown={(event) => {
                if (
                  !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
                )
                  return;
                event.preventDefault();
                const controls = [
                  ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
                    "button:not(:disabled)",
                  ) ?? []),
                ];
                const index = controls.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? controls.length - 1
                      : (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          controls.length) %
                        controls.length;
                controls[next]?.focus();
              }}
              style={position}
              className="fixed z-[10000] min-w-44 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1 shadow-[0_10px_25px_-5px_rgba(6,43,74,0.1),0_4px_10px_-2px_rgba(6,43,74,0.05)]"
            >
              {items.map((item, index) => {
                const Icon = item.icon;
                return (
                  <div key={item.label || index}>
                    {item.divider && (
                      <div className="my-1 border-t border-slate-100" />
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      title={item.title}
                      disabled={item.disabled}
                      onClick={() => {
                        setOpen(false);
                        triggerRef.current?.focus();
                        item.onSelect();
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        item.tone === "danger"
                          ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      {Icon ? (
                        <Icon
                          size={14}
                          className={cn(
                            "shrink-0",
                            item.tone === "danger"
                              ? "text-rose-500"
                              : "text-slate-400",
                          )}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span>{item.label}</span>
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
