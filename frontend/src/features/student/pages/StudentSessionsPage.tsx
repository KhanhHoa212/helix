import { useState } from 'react'
import { Video, Calendar, Clock, Sparkles } from 'lucide-react'
import { UpcomingSessionCard } from '../components'
import { mockStudentSessions } from '../data/studentMockData'

export function StudentSessionsPage() {
  const [sessionFilter, setSessionFilter] = useState<'all' | 'Upcoming' | 'Completed'>('all')

  const filteredSessions = mockStudentSessions.filter((s) => {
    if (sessionFilter === 'all') return true
    return s.status === sessionFilter
  })

  const upcomingCount = mockStudentSessions.filter((s) => s.status === 'Upcoming').length
  const completedCount = mockStudentSessions.filter((s) => s.status === 'Completed').length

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
              Truy cập nhanh vào phòng học Google Meet, tải slide bài giảng đọc trước và xem lại lịch sử điểm danh của em.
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
        <div className="pt-2 flex items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl self-start max-w-fit border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSessionFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              sessionFilter === 'all'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả ({mockStudentSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSessionFilter('Upcoming')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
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
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              sessionFilter === 'Completed'
                ? 'bg-white text-orange-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã hoàn thành ({completedCount})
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
    </div>
  )
}

export default StudentSessionsPage
