import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import LoginShell from "@/features/auth/components/LoginShell";

/** Account recovery and activation share the approved Welcome-backed auth card. */
export default function AuthLayout({
  children,
  title,
  note,
  busy = false,
  initialFocusRef,
}: {
  children: ReactNode;
  title: string;
  note?: string;
  busy?: boolean;
  initialFocusRef?: RefObject<HTMLInputElement | null>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previousTitle = useRef(title);
  useEffect(() => {
    if (previousTitle.current !== title) {
      previousTitle.current = title;
      (initialFocusRef?.current ?? heading.current)?.focus();
    }
  }, [title, initialFocusRef]);

  return (
    <LoginShell title={title} busy={busy} initialFocusRef={initialFocusRef}>
      <header className="mb-6">
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink focus:outline-none max-sm:text-[26px]"
        >
          {title}
        </h1>
        {note ? (
          <p className="mb-0 mt-2 text-sm leading-6 text-ink-muted">{note}</p>
        ) : null}
      </header>
      {children}
    </LoginShell>
  );
}
