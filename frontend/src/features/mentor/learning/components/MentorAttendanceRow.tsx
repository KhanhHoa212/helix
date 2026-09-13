import { useEffect, useState } from "react";
import { Check, Lock, Save, User } from "lucide-react";
import { Button } from "@/components/ui";
import type {
  AttendanceDto,
  AttendanceStatus,
} from "@/features/mentor/learning/types";

interface MentorAttendanceRowProps {
  row: AttendanceDto;
  isSaving: boolean;
  onSave: (studentId: number, status: AttendanceStatus, note?: string) => void;
}

export function MentorAttendanceRow({
  row,
  isSaving,
  onSave,
}: MentorAttendanceRowProps) {
  const rowStatus = row.status;
  const [status, setStatus] = useState(rowStatus);
  const [note, setNote] = useState(row.note ?? "");
  const changed = status !== rowStatus || note.trim() !== (row.note ?? "");

  useEffect(() => {
    setStatus(row.status);
    setNote(row.note ?? "");
  }, [row.note, row.status]);

  const statusColors: Record<AttendanceStatus, string> = {
    Present: "text-emerald-700 bg-emerald-50 border-emerald-200",
    Late: "text-amber-700 bg-amber-50 border-amber-200",
    Absent: "text-red-700 bg-red-50 border-red-200",
    Excused: "text-sky-700 bg-sky-50 border-sky-200",
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-2xs transition-colors hover:border-emerald-200 sm:flex-row sm:items-center sm:justify-between">
      {/* Student Info */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-xs font-bold text-emerald-800">
          {row.studentName ? row.studentName.charAt(0).toUpperCase() : <User className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-slate-900 sm:text-sm">
            {row.studentName}
          </p>
          <div className="flex items-center gap-1.5 text-[11px]">
            {row.isRecorded ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                <Check className="h-3 w-3" />
                Đã ghi nhận
              </span>
            ) : (
              <span className="text-slate-400">Chưa ghi nhận</span>
            )}
            {row.isLocked && (
              <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                <Lock className="h-3 w-3" />
                Đã khóa
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Inputs: Status, Note, Save Button */}
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {/* Status select */}
        <select
          aria-label={`Điểm danh ${row.studentName}`}
          disabled={row.isLocked || isSaving}
          value={status}
          onChange={(event) => setStatus(event.target.value as AttendanceStatus)}
          className={`h-8 rounded-lg border px-2.5 text-xs font-bold outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50 disabled:opacity-75 ${statusColors[status] || "border-slate-300 bg-white text-slate-800"}`}
        >
          <option value="Present">Có mặt</option>
          <option value="Late">Đi muộn</option>
          <option value="Absent">Vắng mặt</option>
          <option value="Excused">Có phép</option>
        </select>

        {/* Note input */}
        <input
          type="text"
          placeholder="Ghi chú thêm..."
          maxLength={255}
          disabled={row.isLocked || isSaving}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="h-8 w-32 sm:w-44 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
        />

        {/* Save button */}
        <Button
          size="sm"
          disabled={row.isLocked || !changed}
          isLoading={isSaving}
          onClick={() => onSave(row.studentId, status, note.trim() || undefined)}
          className={`h-8 px-2.5 text-xs ${changed ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
          leadingIcon={<Save className="h-3.5 w-3.5" />}
        >
          Lưu
        </Button>
      </div>
    </div>
  );
}
