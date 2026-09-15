import type { ReactNode } from "react";
import {
  AlertTriangle,
  Inbox,
  LoaderCircle,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui";

const stateClasses =
  "grid min-h-72 place-content-center place-items-center gap-3 p-8 text-center text-[var(--ink,#17233c)]";
const descriptionClasses = "m-0 max-w-xl text-[var(--muted,#66738b)]";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className={`async-state ${stateClasses}`} role="status">
      <LoaderCircle
        className="async-state__spin motion-safe:animate-spin"
        size={28}
      />
      <h2>{label}</h2>
    </div>
  );
}

export function SkeletonState({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className="skeleton-state grid gap-3 py-4"
      aria-label="Loading content"
      role="status"
    >
      {Array.from({ length: rows }, (_, index) => (
        <span
          className="block min-h-[4.5rem] rounded-2xl motion-reduce:animate-none"
          key={index}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title = "Nothing here yet",
  description = "New items will appear here when they are available.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className={`async-state ${stateClasses}`}>
      <Inbox size={30} />
      <h2>{title}</h2>
      <p className={descriptionClasses}>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error?: { message?: string } | null;
  onRetry?: () => void;
}) {
  return (
    <div
      className={`async-state async-state--error ${stateClasses} text-[#a62323]`}
      role="alert"
    >
      <AlertTriangle size={30} />
      <h2>We could not load this content</h2>
      <p className={descriptionClasses}>
        {error?.message || "Please try again."}
      </p>
      {onRetry ? (
        <Button icon={RotateCcw} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function UnavailableState({
  title = "This feature is not available yet",
  description = "The required server capability is not available.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className={`async-state ${stateClasses}`}>
      <Wrench size={30} />
      <h2>{title}</h2>
      <p className={descriptionClasses}>{description}</p>
    </div>
  );
}

export function UnauthorizedState() {
  return (
    <div className={`async-state ${stateClasses}`}>
      <ShieldAlert size={34} />
      <h1>Access denied</h1>
      <p className={descriptionClasses}>
        Your account does not have permission to view this page.
      </p>
    </div>
  );
}
