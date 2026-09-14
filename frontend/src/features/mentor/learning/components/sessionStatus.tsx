import React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import type { SessionStatus } from "@/features/mentor/learning/types";

export interface SessionStatusConfig {
  key: SessionStatus;
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
}

export function getSessionStatusConfig(
  status: SessionStatus,
): SessionStatusConfig {
  switch (status) {
    case "Done":
      return {
        key: "Done",
        label: "Đã hoàn thành",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />,
      };
    case "Cancelled":
      return {
        key: "Cancelled",
        label: "Đã hủy",
        badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
        icon: <XCircle className="h-3 w-3 shrink-0 text-slate-500" />,
      };
    case "Upcoming":
    default:
      return {
        key: "Upcoming",
        label: "Sắp diễn ra",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
        icon: (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 animate-pulse" />
        ),
      };
  }
}
