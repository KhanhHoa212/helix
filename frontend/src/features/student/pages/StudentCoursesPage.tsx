import { useState, useEffect } from 'react'
import { BookOpen, Sparkles, Search, CheckCircle2 } from 'lucide-react'
import { CourseCard, CourseDetailModal, StudentLoadingSkeleton } from '../components'
import { studentApi } from '../api/studentApi'
import type { StudentCourse } from '../types/student'

export function StudentCoursesPage() {
  const [courses, setCourses] = useState<StudentCourse[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'all' | 'Communication' | 'AI Speaking'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCourse, setSelectedCourse] = useState<StudentCourse | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  useEffect(() => {
    let isMounted = true
    const loadCourses = async () => {
      try {
        const data = await studentApi.getCourses()
        if (isMounted) setCourses(data)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    loadCourses()
    return () => {
      isMounted = false
    }
  }, [])

  const filteredCourses = courses.filter((course) => {
    const matchesTab = activeTab === 'all' || course.category === activeTab
    const matchesSearch =
      course.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      course.mentorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      course.code.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesTab && matchesSearch
  })

  const handleOpenDetail = (course: StudentCourse) => {
    setSelectedCourse(course)
    setIsModalOpen(true)
  }

  if (isLoading) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
        <div className="h-28 bg-slate-200 rounded-3xl animate-pulse" />
        <StudentLoadingSkeleton count={2} />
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
              Chương trình đào tạo
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <BookOpen className="w-6 h-6 text-orange-500" />
              <span>Khóa học của tôi</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl leading-relaxed">
              Theo dõi lộ trình các môn học tiếng Anh, giáo trình bài giảng và tài liệu học tập cùng các Mentor trường Hy Vọng.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <div className="px-4 py-2 rounded-2xl bg-orange-50 border border-orange-200/70 text-orange-800 text-xs font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-500" />
              <span>{courses.length} khóa đang tham gia</span>
            </div>
          </div>
        </div>

        {/* Filter Tabs & Search Bar */}
        <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-100">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl self-start overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({courses.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Communication')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'Communication'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Giao tiếp cơ bản
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('AI Speaking')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'AI Speaking'
                  ? 'bg-white text-orange-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Luyện âm AI
            </button>
          </div>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên môn học hoặc mentor..."
              className="w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none transition-all placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Courses Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredCourses.map((course) => (
          <div
            key={course.id}
            onClick={() => handleOpenDetail(course)}
            className="cursor-pointer"
          >
            <CourseCard
              course={course}
              onViewDetails={() => handleOpenDetail(course)}
            />
          </div>
        ))}
      </div>

      {filteredCourses.length === 0 && (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 space-y-2">
          <BookOpen className="w-10 h-10 mx-auto text-slate-300" />
          <h3 className="font-bold text-sm text-slate-700">Không tìm thấy khóa học phù hợp</h3>
          <p className="text-xs">Hãy thử đổi từ khóa tìm kiếm hoặc chọn tab khác.</p>
        </div>
      )}

      {/* Program Milestone Info Box */}
      <div className="rounded-3xl bg-amber-50/70 border border-amber-200/80 p-5 sm:p-6 text-xs text-amber-900 flex items-start gap-3.5">
        <CheckCircle2 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="font-bold text-amber-950 text-sm">
            Kế hoạch học tập học kỳ 1 · Hope School
          </h4>
          <p className="leading-relaxed text-amber-900/85">
            Mỗi môn học gồm 16 buổi trực tuyến cùng Mentor và các bài luyện phản xạ phát âm với trợ lý AI. Học sinh hoàn thành trên 80% thời lượng sẽ được cấp chứng chỉ ghi nhận thành tích từ Trường Hy Vọng và FPT University.
          </p>
        </div>
      </div>

      {/* Course Detail Modal */}
      <CourseDetailModal
        isOpen={isModalOpen}
        course={selectedCourse}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  )
}

export default StudentCoursesPage
