import { useLocation, useSearchParams } from "react-router-dom";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";

/** Directory state survives refresh and browser Back, scoped to the entity URL. */
export function useWorkspacePagination() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const requestedPage = Number(params.get("page"));
  const requestedSize = Number(params.get("pageSize"));
  const pageNumber =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const pageSize =
    PAGE_SIZE_OPTIONS.find((size) => size === requestedSize) ??
    DEFAULT_PAGE_SIZE;

  const update = (page: number, size: number) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (page > 1) next.set("page", String(page));
        else next.delete("page");
        if (size !== DEFAULT_PAGE_SIZE) next.set("pageSize", String(size));
        else next.delete("pageSize");
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  return {
    pageNumber,
    pageSize,
    setPageNumber: (page: number) => update(page, pageSize),
    setPageSize: (size: number) => update(1, size),
  };
}
