import { useState, useEffect } from 'react'
import { Video, Calendar, Clock, Sparkles } from 'lucide-react'
import { UpcomingSessionCard, AssignmentDetailModal, StudentLoadingSkeleton } from '../components'
import { studentApi } from '../api/studentApi'
import type { StudentSession, StudentAssignment } from '../types/student'

export function StudentSessionsPage() {
  const [sessions, setSessions] = useState<StudentSession[]>([])
  const [assignments, setAssignments] = useState<StudentAssignment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [sessionFilter, setSessionFilter] = useState<'all' | 'Upcoming' | 'Completed'>('all')

  // Assignment Modal for connected learning loop
  const [selectedAssignment, setSelectedAssignment] = useState<StudentAssignment | null>(null)
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false)

  useEffect(() => {
    let isMounted = true
    const loadData = async () => {
      try {
        const [sData, aData] = await Promise.all([
          studentApi.getSessions(),
          studentApi.getAssignments(),
        ])
        if (isMounted) {
          setSessions(sData)
          setAssignments(aData)
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    loadData()
    return () => {
      isMounted = false
    }
  }, [])

  const filteredSessions = sessions.filter((s) => {
    if (sessionFilter === 'all') return true
    return s.status === sessionFilter
  })

  const upcomingCount = sessions.filter((s) => s.status === 'Upcoming' || s.status === 'Live').length
  const completedCount = sessions.filter((s) => s.status === 'Completed').length

  const handleOpenAssignment = (assignmentId: string) => {
    const target = assignments.find((a) => a.id === assignmentId)
    if (target) {
      setSelectedAssignment(target)
      setIsAssignmentModalOpen(true)
    }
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
    // Update session badge
    setSessions((prev) =>
      prev.map((s) =>
        s.assignmentId === assignmentId ? { ...s, assignmentStatus: 'Submitted' } : s
      )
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
              Thời khóa biểu & Phòng học
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <Video className="w-6 h-6 text-orange-500" />
              <span>Buổi học & Tài liệu bài giảng</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl leading-relaxed">
              Truy cập nhanh vào phòng học Google Meet, tải slide bài giảng đọc trước và làm bài tập sau buổi học một cách liền mạch.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              <span>Chuyên cần: 100% (12/12 buổi)</span>
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="pt-2 flex items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl self-start max-w-full overflow-x-auto border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSessionFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sessionFilter === 'all'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('Upcoming')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sessionFilter === 'Upcoming'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sắp diễn ra ({upcomingCount})
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('Completed')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              sessionFilter === 'Completed'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã kết thúc ({completedCount})
          </button>
        </div>
      </div>

      {/* Sessions List */}
      <div className="space-y-4">
        {filteredSessions.map((session, idx) => (
          <UpcomingSessionCard
            key={session.id}
            session={session}
            featured={idx === 0 && session.status === 'Upcoming'}
            onOpenAssignment={handleOpenAssignment}
          />
        ))}

        {filteredSessions.length === 0 && (
          <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 space-y-2">
            <Calendar className="w-10 h-10 mx-auto text-slate-300" />
            <h3 className="font-bold text-sm text-slate-700">Không có buổi học nào trong mục này</h3>
            <p className="text-xs">Vui lòng chọn tab khác để xem thời khóa biểu.</p>
          </div>
        )}
      </div>

      {/* Helpful tips for online learning */}
      <div className="rounded-3xl bg-slate-100/70 border border-slate-200/80 p-5 sm:p-6 text-xs text-slate-600 space-y-2">
        <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Clock className="w-4 h-4 text-orange-500" />
          <span>Lưu ý khi tham gia lớp học trực tuyến</span>
        </h4>
        <ul className="list-disc pl-5 space-y-1 text-slate-600 text-[11px] leading-relaxed">
          <li>Các em vào phòng học trước 5 phút để kiểm tra micro và camera.</li>
          <li>Tải trước tài liệu hoặc slide bài đọc trước để chuẩn bị từ vựng.</li>
          <li>Nếu có lý do ốm hoặc bận việc đột xuất, hãy nhắn trước cho Mentor hoặc thầy cô phụ trách tại Trường Hy Vọng để được điểm danh có phép nhé!</li>
        </ul>
      </div>

      {/* Interactive Assignment Detail Modal */}
      <AssignmentDetailModal
        isOpen={isAssignmentModalOpen}
        assignment={selectedAssignment}
        onClose={() => setIsAssignmentModalOpen(false)}
        onSuccessSubmit={handleSuccessSubmit}
      />
    </div>
  )
}

export default StudentSessionsPage
