import { Clock, Award, UploadCloud, CheckCircle2, ChevronRight, FileText } from 'lucide-react'
import { Button } from '@/components/ui'
import type { StudentAssignment } from '../types/student'

interface AssignmentItemCardProps {
  assignment: StudentAssignment
  onSubmitClick: (assignment: StudentAssignment) => void
  onViewGradeClick?: (assignment: StudentAssignment) => void
}

export function AssignmentItemCard({
  assignment,
  onSubmitClick,
  onViewGradeClick,
}: AssignmentItemCardProps) {
  // Format readable deadline
  const formatDeadline = (deadlineStr: string) => {
    try {
      const date = new Date(deadlineStr)
      return date.toLocaleDateString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    } catch {
      return deadlineStr
    }
  }

  return (
    <div className="p-5 rounded-3xl bg-white border border-slate-200/90 hover:border-orange-200 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200/60">
            {assignment.courseTitle}
          </span>

          {/* Status Badge */}
          {assignment.status === 'Graded' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full">
              <Award className="w-3 h-3 text-sky-600" />
              <span>Điểm: {assignment.score}/{assignment.maxScore}</span>
            </span>
          )}

          {assignment.status === 'Submitted' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              <span>Đã nộp bài</span>
            </span>
          )}

          {assignment.status === 'Pending' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
              <Clock className="w-3 h-3 text-amber-600" />
              <span>Cần nộp</span>
            </span>
          )}
        </div>

        <h4 className="font-bold text-base text-slate-900 leading-snug">
          {assignment.title}
        </h4>

        <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
          {assignment.description}
        </p>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
          <span className="flex items-center gap-1 text-slate-500 font-medium">
            <Clock className="w-3.5 h-3.5 text-orange-500" />
            Hạn nộp: <strong className="text-slate-700">{formatDeadline(assignment.deadline)}</strong>
          </span>

          {assignment.referenceMaterialTitle && (
            <span className="flex items-center gap-1 text-sky-600 bg-sky-50 px-2 py-0.5 rounded-md font-semibold text-[11px] truncate max-w-xs">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Học liệu: {assignment.referenceMaterialTitle}</span>
            </span>
          )}

          {assignment.submission?.fileName && (
            <span className="flex items-center gap-1 text-slate-500 truncate max-w-xs">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              File: {assignment.submission.fileName}
            </span>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2 self-start sm:self-center shrink-0 w-full sm:w-auto">
        {assignment.status === 'Graded' && onViewGradeClick ? (
          <Button
            variant="outline"
            onClick={() => onViewGradeClick(assignment)}
            className="w-full sm:w-auto min-h-[44px] text-xs font-bold border-sky-200 text-sky-700 hover:bg-sky-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-amber-500" />
            <span>Xem điểm & Lời phê</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        ) : assignment.status === 'Submitted' ? (
          <Button
            variant="outline"
            onClick={() => onSubmitClick(assignment)}
            className="w-full sm:w-auto min-h-[44px] text-xs font-bold border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Xem bài / Nộp lại</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => onSubmitClick(assignment)}
            className="w-full sm:w-auto min-h-[44px] text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Nộp bài ngay</span>
          </Button>
        )}
      </div>
    </div>
  )
}
