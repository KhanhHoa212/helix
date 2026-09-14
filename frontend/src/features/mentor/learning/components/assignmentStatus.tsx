import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FileCheck2,
  FileEdit,
  Send,
  SquareX,
} from "lucide-react";
import type {
  AssignmentDto,
  AssignmentStatus,
  SubmissionDto,
  SubmissionStatus,
} from "@/features/mentor/learning/types";

export interface AssignmentStatusConfig {
  key: AssignmentStatus;
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
}

export function getAssignmentStatusConfig(
  status: AssignmentStatus,
  isPastDue?: boolean,
): AssignmentStatusConfig {
  // If status is published but past due, show alert tone
  if (isPastDue && status !== "Closed") {
    return {
      key: "PastDue",
      label: "Đã hết hạn",
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      icon: <AlertCircle className="h-3 w-3 shrink-0 text-amber-600" />,
    };
  }

  switch (status) {
    case "Published":
      return {
        key: "Published",
        label: "Đã đăng",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: <Send className="h-3 w-3 shrink-0 text-emerald-600" />,
      };
    case "PastDue":
      return {
        key: "PastDue",
        label: "Quá hạn",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        icon: <AlertCircle className="h-3 w-3 shrink-0 text-amber-600" />,
      };
    case "Closed":
      return {
        key: "Closed",
        label: "Đã đóng",
        badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
        icon: <SquareX className="h-3 w-3 shrink-0 text-slate-500" />,
      };
    case "Draft":
    default:
      return {
        key: "Draft",
        label: "Bản nháp",
        badgeClass: "bg-slate-50 text-slate-700 border-slate-300",
        icon: <FileEdit className="h-3 w-3 shrink-0 text-slate-500" />,
      };
  }
}

export interface SubmissionStatusConfig {
  key: SubmissionStatus;
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
}

export function getSubmissionStatusConfig(status: SubmissionStatus): SubmissionStatusConfig {
  switch (status) {
    case "Submitted":
      return {
        key: "Submitted",
        label: "Đúng hạn",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
        icon: <CheckCircle2 className="h-3 w-3 shrink-0 text-sky-600" />,
      };
    case "Late":
      return {
        key: "Late",
        label: "Nộp muộn",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        icon: <Clock3 className="h-3 w-3 shrink-0 text-amber-600" />,
      };
    case "Graded":
      return {
        key: "Graded",
        label: "Đã chấm (Chưa trả)",
        badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
        icon: <FileCheck2 className="h-3 w-3 shrink-0 text-indigo-600" />,
      };
    case "Returned":
      return {
        key: "Returned",
        label: "Đã trả kết quả",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />,
      };
    case "NotSubmitted":
    default:
      return {
        key: "NotSubmitted",
        label: "Chưa nộp",
        badgeClass: "bg-slate-100 text-slate-500 border-slate-200",
        icon: <Clock3 className="h-3 w-3 shrink-0 text-slate-400" />,
      };
  }
}
