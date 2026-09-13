import { useState, useEffect, type ChangeEvent, type FormEvent } from 'react'
import {
  X,
  Clock,
  Award,
  UploadCloud,
  FileText,
  FileAudio,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Download,
  Send,
  Loader2,
  BookOpen,
} from 'lucide-react'
import { Button, ConfirmDialog } from '@/components/ui'
import { toast } from 'sonner'
import { studentApi } from '../api/studentApi'
import type { AssignmentSubmissionUpdate, StudentAssignment } from '../types/student'

interface AssignmentDetailModalProps {
  isOpen: boolean
  assignment: StudentAssignment | null
  onClose: () => void
  onSuccessSubmit: (
    assignmentId: string,
    data: AssignmentSubmissionUpdate
  ) => void
  onWithdraw?: (assignmentId: string) => void
}

export function AssignmentDetailModal({
  isOpen,
  assignment,
  onClose,
  onSuccessSubmit,
  onWithdraw,
}: AssignmentDetailModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [textAnswer, setTextAnswer] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const [isResubmittingMode, setIsResubmittingMode] = useState(false)
  const [isWithdrawConfirmOpen, setIsWithdrawConfirmOpen] = useState(false)

  useEffect(() => {
    if (assignment) {
      setSelectedFile(null)
      setTextAnswer(assignment.submission?.textAnswer || '')
      setIsResubmittingMode(false)
    }
  }, [assignment, isOpen])

  if (!isOpen || !assignment) return null

  const isGraded = assignment.status === 'Graded'
  const isSubmitted = assignment.status === 'Submitted' && !isResubmittingMode
  const isPending = assignment.status === 'Pending' || isResubmittingMode

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 55 * 1024 * 1024) {
        toast.error('File không được vượt quá 55MB.')
        return
      }
      setSelectedFile(file)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()

    if (!selectedFile && !textAnswer.trim() && !assignment.submission) {
      toast.error('Vui lòng chọn 1 file bài làm hoặc nhập câu trả lời.')
      return
    }

    setIsSubmitting(true)
    try {
      const files = selectedFile ? [selectedFile] : []
      const res = await studentApi.submitAssignment({
        assignmentId: assignment.id,
        textResponse: textAnswer.trim(),
        files,
      })

      toast.success(res.message || 'Nộp bài tập thành công!')
      onSuccessSubmit(assignment.id, {
        id: res.submission.id,
        updatedAt: res.submission.updatedAt,
        submittedAt: res.submission.submittedAt ?? res.submission.updatedAt,
        fileName: res.submission.files[0]?.fileName,
        textAnswer: res.submission.textResponse ?? '',
        resubmitAllowed:
          assignment.allowResubmission === true &&
          res.submission.attemptNumber <= (assignment.maxResubmissionCount ?? 0),
        resubmitCount: res.submission.attemptNumber,
      })
      setIsResubmittingMode(false)
    } catch {
      toast.error('Không thể nộp bài tập. Vui lòng thử lại!')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleWithdraw = async () => {
    setIsWithdrawing(true)
    try {
      if (!assignment.submission) return
      await studentApi.withdrawSubmission(
        assignment.submission.id,
        assignment.submission.updatedAt,
      )
      toast.info('Đã mở quyền nộp lại bài tập!')
      setIsResubmittingMode(true)
      onWithdraw?.(assignment.id)
    } catch {
      toast.error('Không thể rút bài lúc này.')
    } finally {
      setIsWithdrawing(false)
    }
  }

  const formatDeadline = (dateStr: string) => {
    try {
      const date = new Date(dateStr)
      return date.toLocaleDateString('vi-VN', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return dateStr
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full sm:max-w-2xl max-h-[94vh] sm:max-h-[88vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Swipe Bar indicator */}
        <div className="sm:hidden w-full flex justify-center pt-2.5 pb-1">
          <div className="w-12 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Modal Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex items-start justify-between gap-4 bg-slate-50/70 shrink-0">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600 bg-orange-100/80 px-2.5 py-0.5 rounded-full">
                {assignment.courseTitle}
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  isGraded
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : isSubmitted
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {isGraded ? 'Đã chấm điểm' : isSubmitted ? 'Đã nộp bài' : 'Cần nộp'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-tight">
              {assignment.title}
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span>Hạn nộp: {formatDeadline(assignment.deadline)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors shrink-0 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="overflow-y-auto p-5 sm:p-7 space-y-5 flex-1 pb-8 sm:pb-7">
          {/* Step 1: Đề bài & Học liệu liên quan */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              1. Yêu cầu bài tập & Học liệu
            </h3>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs sm:text-sm text-slate-700 leading-relaxed space-y-2">
              <p>{assignment.description}</p>
            </div>

            {/* Attached Reference Material (Connected Learning Loop) */}
            {assignment.referenceMaterialTitle && (
              <div className="p-3.5 rounded-2xl bg-sky-50/80 border border-sky-200/80 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                    {assignment.referenceMaterialType === 'audio' ? (
                      <FileAudio className="w-4 h-4" />
                    ) : (
                      <BookOpen className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 block">
                      Học liệu ôn bài trước khi làm:
                    </span>
                    <p className="font-bold text-slate-800 truncate">
                      {assignment.referenceMaterialTitle}
                    </p>
                  </div>
                </div>

                <a
                  href={assignment.referenceMaterialUrl || '#'}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shrink-0 flex items-center gap-1 shadow-2xs transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xem tài liệu</span>
                </a>
              </div>
            )}
          </div>

          {/* Step 2: Vùng Trạng thái / Nộp bài / Kết quả */}
          {/* ========================================================= */}
          {/* CASE A: ĐÃ CHẤM ĐIỂM (GRADED)                             */}
          {/* ========================================================= */}
          {isGraded && assignment.feedback && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                2. Điểm số & Nhận xét của Mentor
              </h3>

              {/* Score Highlight Ribbon */}
              <div className="rounded-2xl p-5 bg-gradient-to-r from-emerald-500 to-teal-600 text-white flex items-center justify-between shadow-md shadow-emerald-500/15">
                <div className="space-y-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-100">
                    Điểm đánh giá
                  </span>
                  <h4 className="text-2xl sm:text-3xl font-black flex items-center gap-2">
                    <Award className="w-7 h-7 text-amber-300" />
                    <span>{assignment.score}</span>
                    <span className="text-sm font-semibold text-emerald-100">/ {assignment.maxScore} điểm</span>
                  </h4>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-white/20 backdrop-blur-md text-xs font-extrabold">
                  {Number(assignment.score) >= 9 ? 'Xuất sắc 🌟' : 'Rất tốt 👏'}
                </div>
              </div>

              {/* Mentor Comment */}
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-bold text-slate-800">
                    Lời nhận xét từ {assignment.feedback.mentorName}:
                  </span>
                  <span className="text-[11px]">
                    {new Date(assignment.feedback.gradedAt).toLocaleDateString('vi-VN')}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed italic">
                  "{assignment.feedback.comment}"
                </p>
              </div>

              {/* Strengths & Improvements */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {assignment.feedback.strengths.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 text-xs space-y-1.5">
                    <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Điểm em làm rất tốt:</span>
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-emerald-950">
                      {assignment.feedback.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {assignment.feedback.improvements.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-orange-50/70 border border-orange-200/70 text-xs space-y-1.5">
                    <span className="font-bold text-orange-800 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0" />
                      <span>Góp ý để em tiến bộ hơn:</span>
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-orange-950">
                      {assignment.feedback.improvements.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* View previous submission */}
              {assignment.submission && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span className="font-semibold truncate">
                    Bài em đã nộp: {assignment.submission.fileName}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0 ml-2">
                    {new Date(assignment.submission.submittedAt).toLocaleDateString('vi-VN')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* CASE B: ĐÃ NỘP BÀI - CHỜ CHẤM (SUBMITTED)                 */}
          {/* ========================================================= */}
          {isSubmitted && assignment.submission && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                2. Tình trạng bài làm
              </h3>

              <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200/90 space-y-3">
                <div className="flex items-center gap-2 text-sky-800 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-sky-600 shrink-0" />
                  <span>Em đã nộp bài thành công! Đang chờ Mentor chấm điểm.</span>
                </div>

                <div className="p-3 rounded-xl bg-white border border-sky-100 text-xs space-y-1.5 text-slate-700">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-sky-600" />
                      <span>{assignment.submission.fileName}</span>
                    </span>
                    <span className="text-slate-400 text-[11px]">
                      {new Date(assignment.submission.submittedAt).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  {assignment.submission.textAnswer && (
                    <p className="text-slate-500 italic text-[11px] pt-1 border-t border-slate-100">
                      Ghi chú: "{assignment.submission.textAnswer}"
                    </p>
                  )}
                </div>

                {/* Resubmit button if allowed */}
                {assignment.submission.resubmitAllowed && (
                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      Em muốn sửa lại bài trước hạn chót?
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsWithdrawConfirmOpen(true)}
                      disabled={isWithdrawing}
                      className="w-full sm:w-auto text-xs font-bold border-sky-300 text-sky-700 hover:bg-sky-100 flex items-center justify-center gap-1.5"
                    >
                      {isWithdrawing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>Nộp lại bài tập</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* CASE C: CHƯA NỘP HOẶC ĐANG NỘP LẠI (PENDING / FORM)       */}
          {/* ========================================================= */}
          {isPending && (
            <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  {isResubmittingMode ? '2. Nộp lại bài tập mới' : '2. Gửi bài làm của em'}
                </h3>
                {isResubmittingMode && (
                  <button
                    type="button"
                    onClick={() => setIsResubmittingMode(false)}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800"
                  >
                    Hủy nộp lại
                  </button>
                )}
              </div>

              {/* Upload Zone */}
              <div className="relative border-2 border-dashed border-orange-200 hover:border-orange-400 rounded-3xl p-5 sm:p-7 bg-orange-50/40 text-center transition-all">
                <input
                  type="file"
                  id="assignment-file-upload"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  accept=".pdf,.docx,.doc,.mp3,.mp4,.jpg,.jpeg,.png"
                />

                <div className="space-y-2 pointer-events-none">
                  <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto shadow-2xs">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-800">
                    {selectedFile ? selectedFile.name : 'Chạm để chọn file hoặc kéo thả bài làm'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Hỗ trợ file PDF, Word, Ảnh bài tập hoặc Audio/Video ghi âm (Tối đa 55MB)
                  </p>
                </div>
              </div>

              {/* Selected File Badge */}
              {selectedFile && (
                <div className="p-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-orange-500 shrink-0" />
                    <span className="font-bold text-slate-800 truncate">{selectedFile.name}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      ({(selectedFile.size / (1024 * 1024)).toFixed(1)} MB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="text-xs text-rose-500 hover:text-rose-700 font-bold ml-2 cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              )}

              {/* Optional Text note */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Lời nhắn / Ghi chú cho Thầy/Cô (Không bắt buộc):
                </label>
                <textarea
                  rows={2}
                  value={textAnswer}
                  onChange={(e) => setTextAnswer(e.target.value)}
                  placeholder="Thưa thầy/cô, em gửi file bài tập phát âm Unit 5 ạ..."
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                />
              </div>

              {/* Action Button */}
              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang tải bài lên...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>{isResubmittingMode ? 'Xác nhận nộp bài mới' : 'Xác nhận nộp bài'}</span>
                  </>
                )}
              </Button>
            </form>
          )}
        </div>

        <ConfirmDialog
          isOpen={isWithdrawConfirmOpen}
          title="Rút bài để làm lại?"
          description="Bài đã nộp sẽ được gỡ. Em cần nộp lại bài mới trước hạn để được ghi nhận."
          confirmLabel="Rút bài"
          tone="warning"
          isPending={isWithdrawing}
          onClose={() => setIsWithdrawConfirmOpen(false)}
          onConfirm={() => {
            setIsWithdrawConfirmOpen(false)
            void handleWithdraw()
          }}
        />
      </div>
    </div>
  )
}
