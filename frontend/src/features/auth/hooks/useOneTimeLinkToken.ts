import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Reads a single-use token (activation / password reset) from the emailed link once, then
 * removes it from the address bar so it does not stay in browser history, bookmarks or the
 * Referer of later requests. While the page is open, Referer is suppressed entirely.
 *
 * Reloading the page after this loses the token on purpose: the user opens the email link
 * again. Google Sign-In relies on Referer, so the policy is scoped to these pages only.
 */
export function useOneTimeLinkToken(param = "token"): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() =>
    new URLSearchParams(location.search).get(param),
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has(param)) return;
    params.delete(param);
    const search = params.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : "" },
      { replace: true, state: location.state },
    );
  }, [location.pathname, location.search, location.state, navigate, param]);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return token;
}
