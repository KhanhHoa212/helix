import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "@/components/common/BrandLogo";
import WelcomeIntro from "@/components/common/WelcomeIntro";
import { Modal } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import LanguageSelector from "@/components/common/LanguageSelector";
import { useTranslation } from "@/shared/i18n";

export default function LoginShell({
  children,
  busy,
  initialFocusRef,
  title,
  closeTo = "/welcome",
  closeLabel,
}: {
  children: ReactNode;
  busy: boolean;
  initialFocusRef?: RefObject<HTMLInputElement | null>;
  title?: string;
  closeTo?: string;
  closeLabel?: string;
}) {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!closing) return;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 100;
    const timeout = window.setTimeout(() => navigate(closeTo), delay);
    return () => window.clearTimeout(timeout);
  }, [closing, closeTo, navigate]);

  const close = () => {
    if (!busy) setClosing(true);
  };

  return (
    <div className="app-canvas min-h-screen text-ink">
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden blur-[3px]"
        aria-hidden="true"
        inert
      >
        <WelcomeIntro decorative />
      </div>
      <Modal
        open
        title={title ?? t("signInTitle")}
        hideHeader
        onClose={busy ? undefined : close}
        closeOnBackdrop={false}
        initialFocusRef={initialFocusRef}
        overlayClassName={cn("login-modal", closing && "login-modal-closing")}
        dialogClassName="login-card min-w-0 w-full max-w-[560px] rounded-[24px] border-0"
        contentClassName="p-5 sm:p-8"
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <BrandLogo />
          <LanguageSelector className="ml-auto" />
          <button
            type="button"
            aria-label={closeLabel ?? t("backWelcome")}
            className="grid size-10 shrink-0 place-items-center rounded-xl border-0 bg-transparent text-ink-muted transition-colors hover:bg-brand-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-50"
            onClick={close}
            disabled={busy || closing}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div inert={closing || undefined}>{children}</div>
      </Modal>
      <footer className="fixed inset-x-0 bottom-4 text-center text-xs text-ink-muted">
        © 2026 Hope School · HELIX
      </footer>
    </div>
  );
}
