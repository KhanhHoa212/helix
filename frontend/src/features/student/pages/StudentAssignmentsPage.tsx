import { useState, useEffect } from 'react'
import { ListTodo, Clock, Sparkles } from 'lucide-react'
import { AssignmentItemCard, AssignmentDetailModal, StudentLoadingSkeleton } from '../components'
import { studentApi } from '../api/studentApi'
import type { AssignmentSubmissionUpdate, StudentAssignment } from '../types/student'

export function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<StudentAssignment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'all' | 'Pending' | 'Submitted' | 'Graded'>('all')
  const [selectedAssignment, setSelectedAssignment] = useState<StudentAssignment | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  useEffect(() => {
    let isMounted = true
    const loadAssignments = async () => {
      try {
        const data = await studentApi.getAssignments()
        if (isMounted) setAssignments(data)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    loadAssignments()
    return () => {
      isMounted = false
    }
  }, [])

  const pendingCount = assignments.filter((a) => a.status === 'Pending').length
  const submittedCount = assignments.filter((a) => a.status === 'Submitted').length
  const gradedCount = assignments.filter((a) => a.status === 'Graded').length

  const filteredAssignments = assignments.filter((a) => {
    if (activeTab === 'all') return true
    return a.status === activeTab
  })

  const handleOpenDetail = (assignment: StudentAssignment) => {
    setSelectedAssignment(assignment)
    setIsModalOpen(true)
  }

  const handleSuccessSubmit = (
    assignmentId: string,
    submissionData: AssignmentSubmissionUpdate
  ) => {
    const applySubmission = (item: StudentAssignment): StudentAssignment => ({
      ...item,
      status: 'Submitted',
      submission: submissionData,
    })
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId ? applySubmission(item) : item
      )
    )
    setSelectedAssignment((current) =>
      current?.id === assignmentId ? applySubmission(current) : current
    )
  }

  const handleWithdraw = (assignmentId: string) => {
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              status: 'Pending',
              submission: undefined,
            }
          : item
      )
    )
    setSelectedAssignment((current) =>
      current?.id === assignmentId
        ? { ...current, status: 'Pending', submission: undefined }
        : current
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
        <div className="h-28 bg-slate-200 rounded-3xl animate-pulse" />
        <StudentLoadingSkeleton type="session" count={3} />
      </div>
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
              Làm bài tập về nhà, ghi âm phản xạ phát âm và xem lời nhận xét chi tiết, lời khen từ Mentor trường Hy Vọng.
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
        <div className="pt-2 flex items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl self-start max-w-full border-t border-slate-100 overflow-x-auto">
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
            Chờ chấm ({submittedCount})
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

      {/* Assignment Items List */}
      <div className="space-y-4">
        {filteredAssignments.map((assignment) => (
          <AssignmentItemCard
            key={assignment.id}
            assignment={assignment}
            onSubmitClick={handleOpenDetail}
            onViewGradeClick={handleOpenDetail}
          />
        ))}

        {filteredAssignments.length === 0 && (
          <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 space-y-2">
            <Sparkles className="w-10 h-10 mx-auto text-slate-300" />
            <h3 className="font-bold text-sm text-slate-700">Không có bài tập nào trong mục này</h3>
            <p className="text-xs">Em đã hoàn thành xuất sắc hoặc hãy chọn tab khác nhé!</p>
          </div>
        )}
      </div>

      {/* Interactive All-in-One Assignment Modal */}
      <AssignmentDetailModal
        isOpen={isModalOpen}
        assignment={selectedAssignment}
        onClose={() => setIsModalOpen(false)}
        onSuccessSubmit={handleSuccessSubmit}
        onWithdraw={handleWithdraw}
      />
    </div>
  )
}

export default StudentAssignmentsPage
