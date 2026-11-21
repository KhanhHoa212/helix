import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
} from "lucide-react";
import { Toaster } from "sonner";
import { useTranslation } from "@/shared/i18n";

export default function AppToaster() {
  const { t } = useTranslation();
  // The app header is 53px including its border. Keep a clear gap below it,
  // including on notched mobile screens, without changing queue/expiry behavior.
  const top = "calc(72px + env(safe-area-inset-top, 0px))";
  return (
    <Toaster
      className="app-toaster"
      position="top-right"
      offset={{ top, right: 24 }}
      mobileOffset={{ top, right: 12, left: 12 }}
      expand
      visibleToasts={3}
      gap={10}
      closeButton
      duration={5000}
      icons={{
        success: <CheckCircle2 size={20} className="text-emerald-600" />,
        error: <AlertCircle size={20} className="text-red-600" />,
        warning: <AlertTriangle size={20} className="text-amber-600" />,
        info: <Info size={20} className="text-brand-600" />,
        close: <X size={16} />,
      }}
      containerAriaLabel={t("toast.label")}
      toastOptions={{ closeButtonAriaLabel: t("toast.dismiss") }}
    />
  );
}
