import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export default function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav className="min-w-0 overflow-hidden" aria-label="Breadcrumb">
      <ol className="m-0 flex min-w-0 items-center gap-1.5 overflow-x-auto p-0 [scrollbar-width:none]">
        {items.map((item, index) => {
          const current = index === items.length - 1;
          return (
            <li
              className="flex min-w-0 shrink-0 list-none items-center gap-1.5 last:shrink"
              key={`${item.label}-${index}`}
            >
              {index > 0 ? (
                <ChevronRight
                  className="shrink-0 text-ink-subtle"
                  size={13}
                  aria-hidden="true"
                />
              ) : null}
              {item.to && !current ? (
                <Link
                  className="max-w-56 truncate font-semibold text-brand-700 hover:text-brand-900 hover:underline"
                  title={item.label}
                  to={item.to}
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className="max-w-64 truncate font-semibold text-ink-muted"
                  title={item.label}
                  aria-current={current ? "page" : undefined}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
