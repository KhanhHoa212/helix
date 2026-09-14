import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { coordinatorApi } from '../api/coordinatorApi'
import type { CourseDto, CourseLevel, CourseStatus } from '../types'
import {
  BookOpen,
  Plus,
  Search,
  Layers,
  Sparkles,
  School,
  Edit2,
  Archive,
  Loader2,
  CheckCircle2,
  ArchiveX,
  X,
  Target,
  FileText,
  Calendar,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  UserCheck,
} from 'lucide-react'
import { Button, ConfirmDialog, Input, SlidePanel } from '@/components/ui'
import { toast } from 'sonner'
import { formatDate } from '@/shared/utils/date'
import { ROUTES } from '@/shared/constants'
import { AssignMentorModal, type AssignableClassInfo } from '../components/AssignMentorModal'

export function CoursesManagementPage() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialProgramId = searchParams.get('programId')

  const [selectedStatus, setSelectedStatus] = useState<CourseStatus | 'All'>('All')
  const [selectedLevel, setSelectedLevel] = useState<CourseLevel | 'All'>('All')
  const [selectedProgramId, setSelectedProgramId] = useState<number | 'All'>(
    initialProgramId ? Number(initialProgramId) : 'All'
  )
  const [searchTerm, setSearchTerm] = useState('')
  const [assigningClass, setAssigningClass] = useState<AssignableClassInfo | null>(null)

  // Handle URL updates when filter changes
  const handleProgramChange = (val: number | 'All') => {
    setSelectedProgramId(val)
    if (val === 'All') {
      searchParams.delete('programId')
    } else {
      searchParams.set('programId', val.toString())
    }
    setSearchParams(searchParams)
  }

  // Modals & Panels
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingCourse, setEditingCourse] = useState<CourseDto | null>(null)
  // For SlidePanel
  const [viewingCourseId, setViewingCourseId] = useState<number | null>(
    searchParams.get('openCourseId') ? Number(searchParams.get('openCourseId')) : null
  )
  const openSlidePanel = (id: number) => {
    setViewingCourseId(id)
    searchParams.set('openCourseId', id.toString())
    setSearchParams(searchParams)
  }
  const closeSlidePanel = () => {
    setViewingCourseId(null)
    searchParams.delete('openCourseId')
    setSearchParams(searchParams)
  }
  const [confirmation, setConfirmation] = useState<{
    action: 'archive' | 'restore'
    course: CourseDto
  } | null>(null)

  // Form states
  const [programId, setProgramId] = useState<number | ''>('')
  const [name, setName] = useState('')
  const [level, setLevel] = useState<CourseLevel>('Beginner')
  const [goal, setGoal] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<CourseStatus>('Active')

  // Queries
  const { data: coursesData, isLoading } = useQuery({
    queryKey: ['coordinator-courses', selectedProgramId, selectedLevel, selectedStatus, searchTerm],
    queryFn: () =>
      coordinatorApi.getCourses({
        programId: selectedProgramId === 'All' ? undefined : selectedProgramId,
        level: selectedLevel === 'All' ? undefined : selectedLevel,
        status: selectedStatus === 'All' ? undefined : selectedStatus,
        search: searchTerm.trim() || undefined,
        pageSize: 50,
      }),
  })

  // Load programs for dropdown filter & course creation selector
  const { data: programsData } = useQuery({
    queryKey: ['coordinator-programs-lookup'],
    queryFn: () => coordinatorApi.getPrograms({ pageSize: 100 }),
  })

  // Load course details for detail drawer/modal
  const { data: courseDetail, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['coordinator-course-detail', viewingCourseId],
    queryFn: () => (viewingCourseId ? coordinatorApi.getCourseById(viewingCourseId) : null),
    enabled: !!viewingCourseId,
  })

  // Create mutation
  const createMutation = useMutation({
    mutationFn: coordinatorApi.createCourse,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-courses'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Khởi tạo khóa học mới thành công!')
      closeModal()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể tạo khóa học mới.'
      toast.error(msg)
    },
  })

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      coordinatorApi.updateCourse(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-courses'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail'] })
      toast.success('Cập nhật khóa học thành công!')
      closeModal()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể cập nhật khóa học.'
      toast.error(msg)
    },
  })

  // Delete / Archive mutation
  const deleteMutation = useMutation({
    mutationFn: coordinatorApi.deleteCourse,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-courses'] })
      toast.success('Khóa học đã được lưu trữ (Archived)!')
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể lưu trữ khóa học này.'
      toast.error(msg)
    },
  })

  const openCreateModal = () => {
    setEditingCourse(null)
    const firstProg = programsData?.items?.[0]?.id || ''
    setProgramId(firstProg)
    setName('')
    setLevel('Beginner')
    setGoal('')
    setDescription('')
    setStatus('Active')
    setIsCreateModalOpen(true)
  }

  const openEditModal = (course: CourseDto) => {
    setEditingCourse(course)
    setProgramId(course.programId)
    setName(course.name)
    setLevel(course.level)
    setGoal(course.goal || '')
    setDescription(course.description || '')
    setStatus(course.status)
    setIsCreateModalOpen(true)
  }

  const closeModal = () => {
    setIsCreateModalOpen(false)
    setEditingCourse(null)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Vui lòng nhập tên khóa học.')
      return
    }

    if (!editingCourse && !programId) {
      toast.error('Theo quy tắc BR-07, khóa học bắt buộc phải gắn với một Chương trình đào tạo.')
      return
    }

    if (editingCourse) {
      updateMutation.mutate({
        id: editingCourse.id,
        data: {
          id: editingCourse.id,
          name: name.trim(),
          level,
          goal: goal.trim() || null,
          description: description.trim() || null,
          status,
        },
      })
    } else {
      createMutation.mutate({
        programId: Number(programId),
        name: name.trim(),
        level,
        goal: goal.trim() || null,
        description: description.trim() || null,
      })
    }
  }

  const handleDelete = (course: CourseDto) =>
    setConfirmation({ action: 'archive', course })

  const courses = coursesData?.items || []
  const totalCourses = coursesData?.totalCount || 0
  const activeCourses = courses.filter((c) => c.status === 'Active').length
  const beginnerCourses = courses.filter((c) => c.level === 'Beginner').length
  const totalClassesInCourses = courses.reduce((acc, c) => acc + (c.classesCount || 0), 0)

  const getLevelBadge = (lvl: CourseLevel) => {
    switch (lvl) {
      case 'Beginner':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Sparkles className="w-3 h-3 text-emerald-500" />
            Beginner (Khởi động)
          </span>
        )
      case 'Elementary':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
            <Target className="w-3 h-3 text-sky-500" />
            Elementary (Cơ bản)
          </span>
        )
      case 'Intermediate':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <BookOpen className="w-3 h-3 text-purple-500" />
            Intermediate (Trung cấp)
          </span>
        )
      default:
        return null
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-blue-700 via-sky-700 to-indigo-800 rounded-2xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-bold text-sky-100 mb-3 border border-white/20">
              <BookOpen className="w-3.5 h-3.5 text-sky-300" />
              QUẢN LÝ KHUNG ĐÀO TẠO
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Danh mục Khóa học (Courses)
            </h1>
            <p className="text-sky-100/90 text-sm mt-1.5 max-w-2xl">
              Thiết lập các khóa học, chuẩn đầu ra (Beginner, Elementary, Intermediate) và cấu trúc
              chương trình trực thuộc theo quy chuẩn BR-07.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              onClick={openCreateModal}
              className="bg-white hover:bg-sky-50 text-sky-800 font-bold px-4 py-2.5 rounded-xl shadow-md transition-all flex items-center gap-2 hover:scale-[1.02] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-sky-700" />
              Tạo khóa học mới
            </Button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/15">
          <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs border border-white/10">
            <span className="text-xs text-sky-200 font-medium">Tổng khóa học</span>
            <div className="text-xl sm:text-2xl font-black mt-0.5">{totalCourses}</div>
          </div>
          <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs border border-white/10">
            <span className="text-xs text-sky-200 font-medium">Đang hoạt động</span>
            <div className="text-xl sm:text-2xl font-black mt-0.5 text-emerald-300">{activeCourses}</div>
          </div>
          <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs border border-white/10">
            <span className="text-xs text-sky-200 font-medium">Cấp Beginner</span>
            <div className="text-xl sm:text-2xl font-black mt-0.5 text-amber-300">{beginnerCourses}</div>
          </div>
          <div className="bg-white/10 rounded-xl p-3 backdrop-blur-xs border border-white/10">
            <span className="text-xs text-sky-200 font-medium">Tổng lớp học đang mở</span>
            <div className="text-xl sm:text-2xl font-black mt-0.5 text-sky-200">{totalClassesInCourses}</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-full md:w-auto">
          {(['All', 'Active', 'Archived'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setSelectedStatus(st)}
              className={`flex-1 md:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedStatus === st
                  ? 'bg-white text-sky-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'All' ? 'Tất cả' : st === 'Active' ? 'Đang hoạt động' : 'Đã lưu trữ'}
            </button>
          ))}
        </div>

        {/* Level and Program Selectors + Search */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
          {/* Program Select Filter */}
          <div className="w-full sm:w-auto">
            <select
              value={selectedProgramId}
              onChange={(e) =>
                setSelectedProgramId(e.target.value === 'All' ? 'All' : Number(e.target.value))
              }
              className="w-full sm:w-48 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="All">Tất cả chương trình</option>
              {programsData?.items?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Level Filter */}
          <div className="w-full sm:w-auto">
            <select
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value as CourseLevel | 'All')}
              className="w-full sm:w-36 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="All">Tất cả cấp độ</option>
              <option value="Beginner">Beginner</option>
              <option value="Elementary">Elementary</option>
              <option value="Intermediate">Intermediate</option>
            </select>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Tìm theo tên khóa học..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-xs h-9 bg-slate-50 border-slate-200 rounded-xl focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Courses Grid */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-8 h-8 text-sky-600 animate-spin mb-3" />
          <p className="text-xs text-slate-500 font-medium">Đang tải danh sách khóa học...</p>
        </div>
      ) : courses.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
          <div className="w-16 h-16 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <BookOpen className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Chưa tìm thấy khóa học nào</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {searchTerm || selectedStatus !== 'All' || selectedLevel !== 'All' || selectedProgramId !== 'All'
              ? 'Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm để xem kết quả phù hợp.'
              : 'Hãy bắt đầu tạo khóa học đầu tiên để thiết lập giáo trình và các lớp học trực thuộc.'}
          </p>
          <Button
            onClick={openCreateModal}
            className="mt-5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tạo khóa học mới
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {courses.map((course) => {
            const isArchived = course.status === 'Archived'

            return (
              <div
                key={course.id}
                className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between overflow-hidden group ${
                  isArchived
                    ? 'border-slate-200/80 bg-slate-50/50 opacity-80'
                    : 'border-slate-200/90 hover:border-sky-300 hover:shadow-md'
                }`}
              >
                {/* Card Top Section */}
                <div className="p-5">
                  {/* Program Tag & Status */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold max-w-[200px] truncate">
                      <Layers className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{course.programName || 'Chương trình chung'}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isArchived ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600">
                          <ArchiveX className="w-3 h-3" />
                          Archived
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          Active
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Course Title */}
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-sky-700 transition-colors line-clamp-1">
                    {course.name}
                  </h3>

                  {/* Level Badge */}
                  <div className="mt-2">{getLevelBadge(course.level)}</div>

                  {/* Goal or Description */}
                  {course.goal ? (
                    <div className="mt-3 p-2.5 rounded-xl bg-sky-50/60 border border-sky-100 text-[11px] text-slate-700">
                      <div className="flex items-center gap-1 text-sky-800 font-bold mb-1">
                        <Target className="w-3 h-3 text-sky-600" />
                        <span>Mục tiêu đầu ra:</span>
                      </div>
                      <p className="line-clamp-2 leading-relaxed text-slate-600">{course.goal}</p>
                    </div>
                  ) : course.description ? (
                    <p className="mt-3 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {course.description}
                    </p>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400 italic">Chưa có thông tin mục tiêu khóa học.</p>
                  )}
                </div>

                {/* Card Footer Section */}
                <div className="px-5 py-3.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-xs">
                  {/* Classes Link */}
                  <Link
                    to={`${ROUTES.COORDINATOR_CLASSES}?courseId=${course.id}`}
                    className="inline-flex items-center gap-1.5 font-bold text-sky-700 hover:text-sky-900 hover:underline"
                    title="Xem các lớp học thuộc khóa này"
                  >
                    <School className="w-3.5 h-3.5 text-sky-600" />
                    <span>{course.classesCount || 0} lớp học</span>
                  </Link>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openSlidePanel(course.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
                      title="Xem chi tiết khóa học"
                    >
                      <FileText className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(course)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                      title="Chỉnh sửa khóa học"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {!isArchived ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(course)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Lưu trữ khóa học (Archive)"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmation({ action: 'restore', course })}
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                        title="Khôi phục khóa học về Active"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal: Create or Edit Course */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative">
            <button
              onClick={closeModal}
              className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sky-700 mb-1">
              <BookOpen className="w-5 h-5" />
              <h2 className="text-lg font-black text-slate-900">
                {editingCourse ? 'Chỉnh sửa khóa học' : 'Tạo khóa học mới'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-5">
              {editingCourse
                ? 'Cập nhật mục tiêu, cấp độ hoặc cấu hình của khóa học.'
                : 'Khóa học bắt buộc phải trực thuộc một Chương trình đào tạo (BR-07).'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* Program Selector */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Chương trình đào tạo trực thuộc <span className="text-red-500">*</span>
                </label>
                <select
                  value={programId}
                  disabled={!!editingCourse}
                  onChange={(e) => setProgramId(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60"
                  required
                >
                  <option value="" disabled>
                    -- Chọn chương trình --
                  </option>
                  {programsData?.items?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.status})
                    </option>
                  ))}
                </select>
                {editingCourse && (
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Không thể đổi chương trình của khóa học đã tạo theo quy tắc BR-07.
                  </span>
                )}
              </div>

              {/* Course Name */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Tên khóa học <span className="text-red-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Ví dụ: Tiếng Anh Giao Tiếp Cơ Bản - Block A"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              {/* Level Selector */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Cấp độ chuẩn đầu ra (Level) <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Beginner', 'Elementary', 'Intermediate'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLevel(lvl)}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer text-center ${
                        level === lvl
                          ? 'bg-sky-50 border-sky-500 text-sky-800 shadow-xs'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Goal */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Mục tiêu khóa học (Goal)</label>
                <textarea
                  rows={2}
                  placeholder="Ví dụ: Giúp học sinh tự tin giao tiếp các chủ đề hàng ngày, từ vựng 500 từ..."
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Mô tả chi tiết / Ghi chú</label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú về tài liệu, thời lượng hoặc giáo trình..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Status (when editing) */}
              {editingCourse && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Trạng thái khóa học</label>
                  <div className="flex items-center gap-3">
                    {(['Active', 'Archived'] as const).map((st) => (
                      <label key={st} className="flex items-center gap-1.5 cursor-pointer font-medium">
                        <input
                          type="radio"
                          name="courseStatus"
                          value={st}
                          checked={status === st}
                          onChange={() => setStatus(st)}
                          className="text-sky-600 focus:ring-sky-500"
                        />
                        <span className={st === 'Active' ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
                          {st === 'Active' ? 'Đang hoạt động (Active)' : 'Lưu trữ (Archived)'}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 mt-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeModal}
                  className="text-xs cursor-pointer"
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                >
                  {createMutation.isPending || updateMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : editingCourse ? (
                    'Cập nhật khóa học'
                  ) : (
                    'Tạo khóa học'
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SlidePanel: Course Detail View */}
      <SlidePanel
        isOpen={!!viewingCourseId}
        onClose={closeSlidePanel}
        title={courseDetail ? courseDetail.name : 'Chi tiết khóa học'}
        width="max-w-md lg:max-w-xl"
      >
        {isLoadingDetail ? (
          <div className="py-20 flex flex-col items-center justify-center">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin mb-2" />
            <span className="text-xs text-slate-500">Đang tải chi tiết khóa học...</span>
          </div>
        ) : courseDetail ? (
          <div className="p-5 space-y-6">
            <div className="flex items-center gap-2 mb-2">
              <BookOpen className="w-5 h-5 text-sky-600" />
              <h2 className="text-lg font-black text-slate-900">{courseDetail.name}</h2>
              {getLevelBadge(courseDetail.level)}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 mb-4 pb-3 border-b border-slate-100">
              <span>Chương trình: <strong>{courseDetail.programName}</strong></span>
              <span>•</span>
              <span>Ngày tạo: {formatDate(courseDetail.createdAt)}</span>
            </div>

            <div className="space-y-6 flex-1 text-xs">
              {/* Goal & Description */}
              <div className="space-y-4">
                {courseDetail.goal && (
                  <div className="bg-sky-50/70 p-4 rounded-xl border border-sky-100 shadow-sm">
                    <span className="font-bold text-sky-900 block mb-2 flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-sky-600" />
                      Mục tiêu khóa học
                    </span>
                    <p className="text-slate-700 leading-relaxed text-sm">{courseDetail.goal}</p>
                  </div>
                )}

                {courseDetail.description && (
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 shadow-sm">
                    <span className="font-bold text-slate-700 block mb-2">Mô tả giáo trình:</span>
                    <p className="text-slate-600 leading-relaxed text-sm">
                      {courseDetail.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Classes in this Course */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                  <span className="font-bold text-slate-800 flex items-center gap-2 text-sm">
                    <School className="w-4 h-4 text-sky-600" />
                    Danh sách lớp học trực thuộc ({courseDetail.classes?.length || 0})
                  </span>
                  <Link
                    to={`${ROUTES.COORDINATOR_CLASSES}?courseId=${courseDetail.id}`}
                    className="text-sky-600 hover:text-sky-800 font-bold flex items-center gap-1 hover:underline bg-sky-50 px-2 py-1 rounded"
                  >
                    Quản lý lớp <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {courseDetail.classes && courseDetail.classes.length > 0 ? (
                  <div className="space-y-3">
                    {courseDetail.classes.map((cls) => (
                      <div
                        key={cls.id}
                        className="p-4 rounded-xl border border-slate-200 bg-white hover:border-sky-300 transition-colors shadow-sm"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="font-bold text-slate-900 text-sm">{cls.name}</div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              cls.status === 'InProgress'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : cls.status === 'Upcoming'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : cls.status === 'Completed'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {cls.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100/80 mt-2">
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                            <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                              Mentor:{' '}
                              <span className="font-semibold text-slate-700">
                                {cls.mentorName || 'Chưa gán'}
                              </span>
                            </span>
                            <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                              Sĩ số:{' '}
                              <span className="font-semibold text-slate-700">
                                {cls.activeEnrollmentsCount}/{cls.capacity}
                              </span>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setAssigningClass({
                                id: cls.id,
                                name: cls.name,
                                courseName: courseDetail.name,
                                mentorId: cls.mentorId,
                                mentorName: cls.mentorName,
                                status: cls.status,
                              })
                            }
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <UserCheck className="w-3 h-3" />
                            {cls.mentorId ? 'Đổi Mentor' : 'Gán Mentor'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-500">
                    <AlertCircle className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                    <p>Chưa có lớp học nào được mở trong khóa học này.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-6 border-t border-slate-100 flex items-center justify-end">
              <Link to={`${ROUTES.COORDINATOR_CLASSES}?courseId=${courseDetail.id}`}>
                <Button className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer shadow-sm">
                  Mở lớp học mới
                </Button>
              </Link>
            </div>
          </div>
        ) : null}
      </SlidePanel>

      {/* Assign Mentor Modal */}
      <AssignMentorModal
        isOpen={!!assigningClass}
        onClose={() => setAssigningClass(null)}
        classItem={assigningClass}
        onSuccess={() => {
          queryClient.invalidateQueries({
            queryKey: ['coordinator-course-detail', viewingCourseId],
          })
        }}
      />

      <ConfirmDialog
        isOpen={confirmation !== null}
        title={confirmation?.action === 'archive' ? 'Lưu trữ khóa học?' : 'Khôi phục khóa học?'}
        description={confirmation ? (
          <>
            <strong>{confirmation.course.name}</strong>{' '}
            {confirmation.action === 'archive'
              ? confirmation.course.classesCount > 0
                ? `đang có ${confirmation.course.classesCount} lớp trực thuộc. Hệ thống sẽ kiểm tra điều kiện trước khi lưu trữ.`
                : 'sẽ được chuyển vào danh sách lưu trữ.'
              : 'sẽ được đưa về trạng thái hoạt động.'}
          </>
        ) : null}
        confirmLabel={confirmation?.action === 'archive' ? 'Lưu trữ' : 'Khôi phục'}
        tone={confirmation?.action === 'archive' ? 'warning' : 'primary'}
        isPending={deleteMutation.isPending || updateMutation.isPending}
        onClose={() => setConfirmation(null)}
        onConfirm={() => {
          if (!confirmation) return
          const { action, course } = confirmation
          if (action === 'archive') deleteMutation.mutate(course.id)
          else updateMutation.mutate({
            id: course.id,
            data: {
              id: course.id,
              name: course.name,
              level: course.level,
              goal: course.goal,
              description: course.description,
              status: 'Active',
            },
          })
          setConfirmation(null)
        }}
      />
    </div>
  )
}
