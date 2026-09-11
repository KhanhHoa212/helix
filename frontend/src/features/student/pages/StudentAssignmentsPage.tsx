import { useState } from 'react'
import { ListTodo, CheckCircle2, Award, Clock } from 'lucide-react'
import { AssignmentItemCard, SubmissionModal, GradeBreakdownCard } from '../components'
import { mockStudentAssignments } from '../data/studentMockData'
import type { StudentAssignment } from '../types/student'

export function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<StudentAssignment[]>(mockStudentAssignments)
  const [activeTab, setActiveTab] = useState<'all' | 'Pending' | 'Submitted' | 'Graded'>('all')
  const [selectedForSubmit, setSelectedForSubmit] = useState<StudentAssignment | null>(null)
  const [selectedForGradeView, setSelectedForGradeView] = useState<StudentAssignment | null>(null)
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)

  const pendingCount = assignments.filter((a) => a.status === 'Pending').length
  const submittedCount = assignments.filter((a) => a.status === 'Submitted').length
  const gradedCount = assignments.filter((a) => a.status === 'Graded').length

  const filteredAssignments = assignments.filter((a) => {
    if (activeTab === 'all') return true
    return a.status === activeTab
  })

  const handleOpenSubmit = (assignment: StudentAssignment) => {
    setSelectedForSubmit(assignment)
    setIsSubmitModalOpen(true)
  }

  const handleViewGrade = (assignment: StudentAssignment) => {
    setSelectedForGradeView(assignment)
    // Scroll smoothly to feedback breakdown if needed
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }

  const handleSuccessSubmit = (
    assignmentId: string,
    submissionData: { fileName: string; textAnswer: string }
  ) => {
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              status: 'Submitted',
              submission: {
                submittedAt: new Date().toISOString(),
                fileName: submissionData.fileName,
                textAnswer: submissionData.textAnswer,
                resubmitAllowed: true,
                resubmitCount: (item.submission?.resubmitCount || 0) + 1,
              },
            }
          : item
      )
    )
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600 block">
              Nhiệm vụ rèn luyện
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <ListTodo className="w-6 h-6 text-orange-500" />
              <span>Danh sách bài tập & Nộp bài</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl leading-relaxed">
              Hoàn thành các bài tập về nhà, ghi âm phát âm và tải file bài làm để nhận điểm thưởng và lời nhận xét chi tiết từ Mentor.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-200/70 text-amber-900 text-xs font-bold flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>{pendingCount} bài cần nộp</span>
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="pt-2 flex items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl self-start max-w-fit border-t border-slate-100 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả ({assignments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('Pending')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'Pending'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cần nộp ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('Submitted')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'Submitted'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã nộp ({submittedCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('Graded')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'Graded'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã có điểm ({gradedCount})
          </button>
        </div>
      </div>

      {/* Assignments List */}
      <div className="space-y-4">
        {filteredAssignments.map((assignment) => (
          <AssignmentItemCard
            key={assignment.id}
            assignment={assignment}
            onSubmitClick={handleOpenSubmit}
            onViewGradeClick={handleViewGrade}
          />
        ))}

        {filteredAssignments.length === 0 && (
          <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 space-y-2">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500" />
            <h3 className="font-bold text-sm text-slate-700">Không có bài tập trong mục này</h3>
            <p className="text-xs">Em đã hoàn thành tốt các nhiệm vụ của mình!</p>
          </div>
        )}
      </div>

      {/* Selected Grade Feedback View Panel */}
      {selectedForGradeView && (
        <div className="space-y-2 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-sky-600" />
              <span>Chi tiết nhận xét của Thầy/Cô</span>
            </h3>
            <button
              type="button"
              onClick={() => setSelectedForGradeView(null)}
              className="text-xs font-bold text-slate-400 hover:text-slate-600"
            >
              Đóng xem
            </button>
          </div>
          <GradeBreakdownCard assignment={selectedForGradeView} />
        </div>
      )}

      {/* Submission Modal Popup */}
      <SubmissionModal
        isOpen={isSubmitModalOpen}
        assignment={selectedForSubmit}
        onClose={() => setIsSubmitModalOpen(false)}
        onSuccessSubmit={handleSuccessSubmit}
      />
    </div>
  )
}

export default StudentAssignmentsPage
