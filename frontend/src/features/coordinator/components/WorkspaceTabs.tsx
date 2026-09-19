import { NavLink } from "react-router-dom";
import { cn } from "@/shared/utils/cn";

interface WorkspaceTab {
  label: string;
  to: string;
  end?: boolean;
}

export default function WorkspaceTabs({
  items,
  label,
}: {
  items: WorkspaceTab[];
  label: string;
}) {
  return (
    <nav
      className="mb-6 flex items-stretch gap-7 overflow-x-auto border-b border-line bg-white px-5 pt-1 [scrollbar-width:none]"
      aria-label={label}
    >
      <span
        className="flex shrink-0 items-center border-r border-line pr-5 text-[10px] font-extrabold uppercase tracking-[0.09em] text-ink-subtle max-sm:hidden"
        aria-hidden="true"
      >
        {label}
      </span>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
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
