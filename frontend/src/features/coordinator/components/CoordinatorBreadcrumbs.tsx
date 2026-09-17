import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

interface BreadcrumbItem {
  label: string;
  to?: string;
}

export default function CoordinatorBreadcrumbs({
  items,
}: {
  items: BreadcrumbItem[];
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => {
          const current = index === items.length - 1;
          return (
            <li className="flex min-w-0 items-center gap-1.5" key={`${item.label}-${index}`}>
              {index > 0 ? (
                <ChevronRight size={13} aria-hidden="true" />
              ) : null}
              {item.to && !current ? (
                <Link
                  className="truncate font-semibold text-brand-700 hover:text-brand-900 hover:underline"
                  to={item.to}
                >
                  {item.label}
                </Link>
              ) : (
                <span className="truncate" aria-current={current ? "page" : undefined}>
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
