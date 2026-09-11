import { useState, type ChangeEvent, type FormEvent } from 'react'
import { X, UploadCloud, CheckCircle2, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui'
import { toast } from 'sonner'
import type { StudentAssignment } from '../types/student'

interface SubmissionModalProps {
  assignment: StudentAssignment | null
  isOpen: boolean
  onClose: () => void
  onSuccessSubmit: (assignmentId: string, submissionData: { fileName: string; textAnswer: string }) => void
}

export function SubmissionModal({
  assignment,
  isOpen,
  onClose,
  onSuccessSubmit,
}: SubmissionModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [textAnswer, setTextAnswer] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen || !assignment) return null

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0]
      if (file.size > 25 * 1024 * 1024) {
        toast.error('Dung lượng file tối đa là 25MB.')
        return
      }
      setSelectedFile(file)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedFile && !textAnswer.trim()) {
      toast.error('Vui lòng tải lên file bài làm hoặc nhập câu trả lời.')
      return
    }

    setIsSubmitting(true)
    setTimeout(() => {
      setIsSubmitting(false)
      toast.success(`Nộp bài thành công cho "${assignment.title}"!`)
      onSuccessSubmit(assignment.id, {
        fileName: selectedFile ? selectedFile.name : 'No_file_attached',
        textAnswer,
      })
      setSelectedFile(null)
      setTextAnswer('')
      onClose()
    }, 600)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden text-left animate-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div>
            <span className="text-[11px] font-bold text-orange-600 uppercase tracking-wider block">
              Nộp bài tập trực tuyến
            </span>
            <h3 className="font-black text-base text-slate-900 leading-snug truncate max-w-sm">
              {assignment.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Instructions reminder */}
          <div className="p-3.5 rounded-2xl bg-orange-50/80 border border-orange-200/70 text-xs text-orange-950 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-orange-800">
              <AlertCircle className="w-4 h-4 text-orange-600 shrink-0" />
              <span>Hướng dẫn nộp bài</span>
            </div>
            <p className="text-[11px] leading-relaxed text-orange-900/80">
              Học sinh có thể tải file bài làm (PDF, Word, Audio MP3, Video MP4) hoặc nhập trực tiếp câu trả lời vào ô bên dưới.
            </p>
          </div>

          {/* File Upload Box */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              File đính kèm (Tối đa 25MB):
            </label>
            <label className="border-2 border-dashed border-slate-200 hover:border-orange-400 rounded-2xl p-5 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-orange-50/30 group">
              <input
                type="file"
                className="hidden"
                onChange={handleFileChange}
                accept=".pdf,.docx,.doc,.mp3,.wav,.mp4,.zip"
              />
              <div className="w-10 h-10 rounded-2xl bg-orange-100 group-hover:bg-orange-200/70 text-orange-600 flex items-center justify-center transition-colors">
                <UploadCloud className="w-5 h-5" />
              </div>
              {selectedFile ? (
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {selectedFile.name}
                  </span>
                  <p className="text-[11px] text-slate-400">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Nhấp để đổi file khác
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-slate-700 group-hover:text-orange-600 transition-colors">
                    Nhấp để chọn file hoặc kéo thả file vào đây
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Hỗ trợ file âm thanh (.mp3), tài liệu (.docx, .pdf), video (.mp4)
                  </p>
                </div>
              )}
            </label>
          </div>

          {/* Text Response / Note */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              Ghi chú hoặc câu trả lời của em gửi Mentor:
            </label>
            <textarea
              rows={3}
              value={textAnswer}
              onChange={(e) => setTextAnswer(e.target.value)}
              placeholder="Nhập nội dung bài làm hoặc lời nhắn cho thầy/cô (ví dụ: Em đã ghi âm xong bài đọc Unit 5 ạ)..."
              className="w-full text-xs p-3 rounded-2xl border border-slate-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none resize-none transition-all placeholder:text-slate-400"
            />
          </div>

          {/* Modal Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="text-xs font-bold px-4 py-2"
              disabled={isSubmitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="text-xs font-bold px-5 py-2 flex items-center gap-1.5 shadow-sm"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <span>Đang nộp bài...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Xác nhận nộp bài</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
