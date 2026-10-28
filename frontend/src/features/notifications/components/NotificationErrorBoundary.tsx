import { useTranslation } from "@/shared/i18n";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";

interface NotificationErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  compact?: boolean;
  onReset?: () => void;
  retryLabel?: string;
}

interface NotificationErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class NotificationErrorBoundaryInner extends Component<
  NotificationErrorBoundaryProps,
  NotificationErrorBoundaryState
> {
  constructor(props: NotificationErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(
    error: Error,
  ): NotificationErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(
      "Notification component error boundary caught an error:",
      error,
      errorInfo,
    );
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.fallbackTitle;
    const message = this.props.fallbackMessage;

    if (this.props.compact) {
      return (
        <div className="flex flex-col items-center justify-center p-4 text-center">
          <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <AlertTriangle size={16} />
          </div>
          <p className="text-xs font-semibold text-slate-800">{title}</p>
          <p className="mt-1 max-w-[220px] text-xs text-slate-500 line-clamp-2">
            {message}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3 text-xs"
            onClick={this.handleRetry}
          >
            <RotateCcw size={12} className="mr-1" />
            {this.props.retryLabel}
          </Button>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-6 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <AlertTriangle size={20} />
        </div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
          {message}
        </p>
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="outline" onClick={this.handleRetry}>
            <RotateCcw size={14} className="mr-1.5" />
            {this.props.retryLabel}
          </Button>
        </div>
      </div>
    );
  }
}

/** Keep fallback copy reactive while the class boundary preserves its error state. */
export function NotificationErrorBoundary(
  props: NotificationErrorBoundaryProps,
) {
  const { t } = useTranslation();
  return (
    <NotificationErrorBoundaryInner
      {...props}
      fallbackTitle={
        props.fallbackTitle ?? t("notifications:serviceUnavailable")
      }
      fallbackMessage={props.fallbackMessage ?? t("notifications:serviceHelp")}
      retryLabel={props.retryLabel ?? t("notifications:retry")}
    />
  );
}
