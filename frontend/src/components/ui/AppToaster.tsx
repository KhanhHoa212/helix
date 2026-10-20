import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
} from "lucide-react";
import { Toaster } from "sonner";

export default function AppToaster() {
  return (
    <Toaster
      className="app-toaster"
      position="top-right"
      offset={{ top: 16, right: 24 }}
      mobileOffset={{ top: 12, right: 12, left: 12 }}
      expand
      visibleToasts={3}
      gap={8}
      closeButton
      duration={5000}
      icons={{
        success: <CheckCircle2 size={20} className="text-emerald-600" />,
        error: <AlertCircle size={20} className="text-red-600" />,
        warning: <AlertTriangle size={20} className="text-amber-600" />,
        info: <Info size={20} className="text-brand-600" />,
        close: <X size={16} />,
      }}
      toastOptions={{ closeButtonAriaLabel: "Dismiss notification" }}
    />
  );
}
