import { NavLink, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

interface WorkspaceTab {
  label: ReactNode;
  to: string;
  end?: boolean;
}

interface WorkspaceTabsProps {
  items: WorkspaceTab[];
  label: string;
  showLabel?: boolean;
  className?: string;
}

export default function WorkspaceTabs({
  items,
  label,
  showLabel = true,
  className,
}: WorkspaceTabsProps) {
  const location = useLocation();
  return (
    <nav
      className={cn(
        "mb-6 flex items-stretch gap-7 overflow-x-auto border-b border-line bg-white px-5 pt-1 [scrollbar-width:none]",
        className,
      )}
      aria-label={label}
    >
      {showLabel ? (
        <span
          className="flex shrink-0 items-center border-r border-line pr-5 text-[10px] font-extrabold uppercase tracking-[0.09em] text-ink-subtle max-sm:hidden"
          aria-hidden="true"
        >
          {label}
        </span>
      ) : null}
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          state={location.state}
          end={item.end}
          className={({ isActive }) =>
            cn(
              "relative flex min-h-12 items-center whitespace-nowrap text-sm font-bold text-ink-muted transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-transparent",
              isActive && "text-brand-800 after:bg-brand-600",
              !isActive && "hover:text-brand-700",
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
