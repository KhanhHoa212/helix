import { Award, CheckCircle2, AlertTriangle, User, Calendar, MessageSquareQuote } from 'lucide-react'
import type { StudentAssignment } from '../types/student'

interface GradeBreakdownCardProps {
  assignment: StudentAssignment
}

export function GradeBreakdownCard({ assignment }: GradeBreakdownCardProps) {
  if (assignment.status !== 'Graded' || !assignment.feedback) {
    return null
  }

  const { feedback, score, maxScore } = assignment

  return (
    <div className="rounded-3xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-sky-50/30 p-5 sm:p-6 shadow-xs text-left space-y-4">
      {/* Header: Score and Graded Date */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-sky-100">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 block">
            Kết quả đánh giá & Nhận xét
          </span>
          <h4 className="font-black text-base text-slate-900 leading-snug">
            {assignment.title}
          </h4>
        </div>

        {/* Score Pill */}
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-tr from-sky-600 to-blue-600 text-white shadow-xs self-start sm:self-auto">
          <Award className="w-5 h-5 text-amber-300" />
          <div className="text-right">
            <span className="text-lg font-black leading-none">{score}</span>
            <span className="text-xs text-white/80 font-semibold leading-none">/{maxScore}</span>
          </div>
        </div>
      </div>

      {/* Mentor Comment Box */}
      <div className="p-4 rounded-2xl bg-white border border-sky-100/80 shadow-2xs space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5 font-bold text-slate-800">
            <User className="w-3.5 h-3.5 text-sky-600" />
            <span>Mentor: {feedback.mentorName}</span>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <Calendar className="w-3 h-3" />
            <span>{new Date(feedback.gradedAt).toLocaleDateString('vi-VN')}</span>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed italic flex items-start gap-2">
          <MessageSquareQuote className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <span>"{feedback.comment}"</span>
        </p>
      </div>

      {/* Strengths & Improvements */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {/* Strengths */}
        {feedback.strengths.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 space-y-1.5 text-xs">
            <span className="font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Điểm nổi bật của em</span>
            </span>
            <ul className="space-y-1 pl-5 list-disc text-emerald-950 text-[11px] leading-snug">
              {feedback.strengths.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Improvements */}
        {feedback.improvements.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200/70 space-y-1.5 text-xs">
            <span className="font-bold text-amber-800 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Góp ý để tiến bộ hơn</span>
            </span>
            <ul className="space-y-1 pl-5 list-disc text-amber-950 text-[11px] leading-snug">
              {feedback.improvements.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
