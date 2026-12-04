import { useEffect, useRef, useState } from "react";

/**
 * Search box for a URL-backed list filter. The text box binds to local state so
 * every keystroke renders synchronously (required for Vietnamese IMEs, which
 * rewrite the text with Backspace + replacement characters); only the debounced
 * value is committed to the URL.
 *
 * `urlValue` changes that did not come from our own commit (Reset button, clear
 * chip, browser Back/Forward) replace the draft. The echo of our own commit is
 * ignored, so text typed while the URL catches up is never overwritten.
 */
export function useUrlSearchInput(
  urlValue: string,
  commit: (value: string) => void,
  delayMs = 300,
): [string, (value: string) => void] {
  const [draft, setDraft] = useState(urlValue);
  const [lastCommitted, setLastCommitted] = useState(urlValue);
  const [previousUrlValue, setPreviousUrlValue] = useState(urlValue);

  // Adjust state during render: sync the draft only for external URL changes.
  if (urlValue !== previousUrlValue) {
    setPreviousUrlValue(urlValue);
    if (urlValue !== lastCommitted) {
      setLastCommitted(urlValue);
      setDraft(urlValue);
    }
  }

  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    if (draft === lastCommitted) return undefined;
    // Any newer keystroke (or external sync) re-runs this effect and cancels the timer.
    const timer = setTimeout(() => {
      setLastCommitted(draft);
      commitRef.current(draft);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [draft, lastCommitted, delayMs]);

  return [draft, setDraft];
}
