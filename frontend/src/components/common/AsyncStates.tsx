import type { ReactNode } from "react";
import {
  AlertTriangle,
  Inbox,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";

const stateClasses =
  "grid min-h-72 place-content-center place-items-center gap-3 p-8 text-center text-[var(--ink,#17233c)]";
const descriptionClasses = "m-0 max-w-xl text-ink-muted";

export function LoadingState({ label }: { label?: string }) {
  return <DolphinLoader label={label} />;
}

export function SkeletonState({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  // Keep roughly the height the list will take so the page does not jump.
  return (
    <div style={{ minHeight: `${Math.min(rows, 6) * 3.5}rem` }}>
      <DolphinLoader compact label={t("states.loadingContent")} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className={stateClasses}>
      <Inbox size={30} />
      <h2>{title ?? t("states.empty")}</h2>
      <p className={descriptionClasses}>
        {description ?? t("states.emptyDescription")}
      </p>
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error?: { message?: string; code?: string } | null;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={`${stateClasses} text-[#a62323]`} role="alert">
      <AlertTriangle size={30} />
      <h2>{t("states.loadFailed")}</h2>
      <p className={descriptionClasses}>
        {error ? getErrorMessage(error) : t("states.retryDescription")}
      </p>
      {onRetry ? (
        <Button icon={RotateCcw} onClick={onRetry}>
          {t("actions.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function UnavailableState({
  title,
  description,
}: {
  title?: string;
  description?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className={stateClasses}>
      <Wrench size={30} />
      <h2>{title ?? t("states.unavailable")}</h2>
      <p className={descriptionClasses}>
        {description ?? t("states.unavailableDescription")}
      </p>
    </div>
  );
}

export function UnauthorizedState() {
  const { t } = useTranslation();
  return (
    <div className={stateClasses}>
      <ShieldAlert size={34} />
      <h1>{t("states.accessDenied")}</h1>
      <p className={descriptionClasses}>
        {t("states.accessDeniedDescription")}
      </p>
    </div>
  );
}
