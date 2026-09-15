import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeApiError } from "../api/apiError";
import { DEFAULT_PAGE_SIZE } from "../constants/pagination";

export function useApiResource(loader, dependencies = []) {
  const [state, setState] = useState({
    data: null,
    error: null,
    loading: true,
    refreshing: false,
  });
  const requestRef = useRef(null);
  const loaderRef = useRef(loader);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    loaderRef.current = loader;
  });

  const dependencyKey = JSON.stringify(dependencies);
  const reload = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    // The serialized key intentionally gives callers value-based dependencies.
    void dependencyKey;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setState((current) => ({
          ...current,
          error: null,
          loading: current.data === null,
          refreshing: current.data !== null,
        }));
      }
    });
    Promise.resolve(loaderRef.current(controller.signal))
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ data, error: null, loading: false, refreshing: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState((current) => ({
            ...current,
            error: normalizeApiError(error),
            loading: false,
            refreshing: false,
          }));
      });
    return () => {
      controller.abort();
      if (requestRef.current === controller) requestRef.current = null;
    };
  }, [dependencyKey, revision]);

  return {
    ...state,
    reload,
    setData: (data) =>
      setState((current) => ({
        ...current,
        data: typeof data === "function" ? data(current.data) : data,
      })),
  };
}

export function pageItems(page) {
  return Array.isArray(page) ? page : page?.items || [];
}

export function pageCount(page) {
  if (!page || Array.isArray(page)) return 1;
  return (
    page.totalPages ||
    Math.max(
      1,
      Math.ceil(
        (page.totalCount || page.items?.length || 0) /
          (page.pageSize || DEFAULT_PAGE_SIZE),
      ),
    )
  );
}
