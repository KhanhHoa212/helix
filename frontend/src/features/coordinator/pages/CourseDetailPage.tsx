import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { coordinatorApi } from '../api/coordinatorApi'
import type { ClassStatus, CourseLevel, ClassSummaryDto } from '../types'
import {
  ChevronRight,
  Layers,
  BookOpen,
  GraduationCap,
  Plus,
  Edit2,
  Archive,
  RotateCcw,
  Calendar,
  Users,
  Loader2,
  ArrowLeft,
  Target,
  X,
  CheckCircle2,
  ArchiveX,
  AlertCircle,
  Clock,
  User,
  UserCheck,
  UserX,
  Hash,
  FileText,
} from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { AssignMentorModal } from '../components/AssignMentorModal'
import { toast } from 'sonner'
import { formatDate } from '@/shared/utils/date'
import { ROUTES } from '@/shared/constants'

// ─── Helpers ───────────────────────────────────────────────────────────────

const LEVEL_LABELS: Record<CourseLevel, string> = {
  Beginner: 'Sơ cấp',
  Elementary: 'Cơ bản',
  Intermediate: 'Trung cấp',
}

const LEVEL_COLORS: Record<CourseLevel, string> = {
  Beginner: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Elementary: 'bg-blue-100 text-blue-700 border-blue-200',
  Intermediate: 'bg-violet-100 text-violet-700 border-violet-200',
}

const CLASS_STATUS_CONFIG: Record<
  ClassStatus,
  { label: string; class: string; dotClass: string }
> = {
  Upcoming: {
    label: 'Sắp khai giảng',
    class: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-400',
  },
  InProgress: {
    label: 'Đang học',
    class: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-400',
  },
  Completed: {
    label: 'Đã hoàn thành',
    class: 'bg-slate-50 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
  Archived: {
    label: 'Đã lưu trữ',
    class: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-300',
  },
}

// ─── Component ─────────────────────────────────────────────────────────────

export function CourseDetailPage() {
  const { programId, courseId } = useParams<{ programId: string; courseId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const progId = Number(programId)
  const crsId = Number(courseId)

  // Modals
  const [isEditCourseOpen, setIsEditCourseOpen] = useState(false)
  const [isCreateClassOpen, setIsCreateClassOpen] = useState(false)
  const [editingClassId, setEditingClassId] = useState<number | null>(null)
  const [assigningClass, setAssigningClass] = useState<ClassSummaryDto | null>(null)

  // Edit course form
  const [editCourseName, setEditCourseName] = useState('')
  const [editCourseLevel, setEditCourseLevel] = useState<CourseLevel>('Beginner')
  const [editCourseGoal, setEditCourseGoal] = useState('')
  const [editCourseDescription, setEditCourseDescription] = useState('')

  // Create class form
  const [className, setClassName] = useState('')
  const [classCapacity, setClassCapacity] = useState(30)
  const [classStartDate, setClassStartDate] = useState('')
  const [classEndDate, setClassEndDate] = useState('')
  const [classSchedulePattern, setClassSchedulePattern] = useState('')
  const [classMentorId, setClassMentorId] = useState<number | ''>('')

  // Edit class form
  const [editClassName, setEditClassName] = useState('')
  const [editClassCapacity, setEditClassCapacity] = useState(30)
  const [editClassStatus, setEditClassStatus] = useState<ClassStatus>('Upcoming')
  const [editClassStartDate, setEditClassStartDate] = useState('')
  const [editClassEndDate, setEditClassEndDate] = useState('')
  const [editClassSchedulePattern, setEditClassSchedulePattern] = useState('')
  const [editClassMentorId, setEditClassMentorId] = useState<number | ''>('')

  // Class filter
  const [classStatusFilter, setClassStatusFilter] = useState<ClassStatus | 'All'>('All')

  // ── Queries ─────────────────────────────────────────────────────────────

  const {
    data: course,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['coordinator-course-detail', crsId],
    queryFn: () => coordinatorApi.getCourseById(crsId),
    enabled: !isNaN(crsId) && crsId > 0,
  })

  const { data: mentors } = useQuery({
    queryKey: ['coordinator-available-mentors'],
    queryFn: () => coordinatorApi.getAvailableMentors(),
  })

  const { data: editingClass } = useQuery({
    queryKey: ['coordinator-class-detail', editingClassId],
    queryFn: () => (editingClassId ? coordinatorApi.getClassById(editingClassId) : null),
    enabled: !!editingClassId,
  })

  // ── Mutations ────────────────────────────────────────────────────────────

  const updateCourseMutation = useMutation({
    mutationFn: (data: any) => coordinatorApi.updateCourse(crsId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail', crsId] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-program-detail', progId] })
      toast.success('Cập nhật khóa học thành công!')
      setIsEditCourseOpen(false)
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể cập nhật khóa học.'
      toast.error(msg)
    },
  })

  const archiveCourseMutation = useMutation({
    mutationFn: () => coordinatorApi.deleteCourse(crsId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail', crsId] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-program-detail', progId] })
      toast.success(
        course?.status === 'Archived' ? 'Đã khôi phục khóa học!' : 'Đã lưu trữ khóa học!'
      )
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Thao tác thất bại.'
      toast.error(msg)
    },
  })

  const createClassMutation = useMutation({
    mutationFn: coordinatorApi.createClass,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail', crsId] })
      toast.success('Tạo lớp học mới thành công!')
      closeCreateClass()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể tạo lớp học.'
      toast.error(msg)
    },
  })

  const updateClassMutation = useMutation({
    mutationFn: (data: any) => coordinatorApi.updateClass(editingClassId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail', crsId] })
      toast.success('Cập nhật lớp học thành công!')
      setEditingClassId(null)
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể cập nhật lớp học.'
      toast.error(msg)
    },
  })

  const archiveClassMutation = useMutation({
    mutationFn: (classId: number) => coordinatorApi.deleteClass(classId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail', crsId] })
      toast.success('Đã thay đổi trạng thái lớp học!')
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Thao tác thất bại.'
      toast.error(msg)
    },
  })

  // ── Handlers ─────────────────────────────────────────────────────────────

  function openEditCourse() {
    if (!course) return
    setEditCourseName(course.name)
    setEditCourseLevel(course.level)
    setEditCourseGoal(course.goal ?? '')
    setEditCourseDescription(course.description ?? '')
    setIsEditCourseOpen(true)
  }

  function handleUpdateCourseSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!course) return
    updateCourseMutation.mutate({
      id: crsId,
      name: editCourseName.trim(),
      level: editCourseLevel,
      goal: editCourseGoal.trim() || null,
      description: editCourseDescription.trim() || null,
      status: course.status,
    })
  }

  function openCreateClass() {
    setClassName('')
    setClassCapacity(30)
    setClassStartDate('')
    setClassEndDate('')
    setClassSchedulePattern('')
    setClassMentorId('')
    setIsCreateClassOpen(true)
  }

  function closeCreateClass() {
    setIsCreateClassOpen(false)
  }

  function handleCreateClassSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!className.trim()) {
      toast.error('Tên lớp học không được để trống.')
      return
    }
    createClassMutation.mutate({
      courseId: crsId,
      name: className.trim(),
      capacity: classCapacity,
      startDate: classStartDate || null,
      endDate: classEndDate || null,
      schedulePattern: classSchedulePattern.trim() || null,
      mentorId: classMentorId === '' ? null : classMentorId,
    })
  }

  function openEditClass(classId: number) {
    const cls = course?.classes.find((c) => c.id === classId)
    if (!cls) return
    setEditClassName(cls.name)
    setEditClassCapacity(cls.capacity)
    setEditClassStatus(cls.status)
    setEditClassStartDate(cls.startDate?.slice(0, 10) ?? '')
    setEditClassEndDate(cls.endDate?.slice(0, 10) ?? '')
    setEditClassSchedulePattern(cls.schedulePattern ?? '')
    setEditClassMentorId(cls.mentorId ?? '')
    setEditingClassId(classId)
  }

  function handleUpdateClassSubmit(e: React.FormEvent) {
    e.preventDefault()
    updateClassMutation.mutate({
      id: editingClassId,
      name: editClassName.trim(),
      capacity: editClassCapacity,
      status: editClassStatus,
      startDate: editClassStartDate || null,
      endDate: editClassEndDate || null,
      schedulePattern: editClassSchedulePattern.trim() || null,
      mentorId: editClassMentorId === '' ? null : editClassMentorId,
    })
  }

  // ── Derived ──────────────────────────────────────────────────────────────

  const filteredClasses = (course?.classes ?? []).filter((c) => {
    if (classStatusFilter === 'All') return true
    return c.status === classStatusFilter
  })

  const isArchived = course?.status === 'Archived'
  const programDetailPath = `/coordinator/programs/${progId}`

  // ── Render states ────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500" />
      </div>
    )
  }

  if (isError || !course) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-4 text-center">
        <AlertCircle className="h-12 w-12 text-red-400" />
        <p className="text-lg font-semibold text-slate-700">Không tìm thấy khóa học</p>
        <Button variant="ghost" onClick={() => navigate(programDetailPath)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Quay lại chương trình
        </Button>
      </div>
    )
  }

  const levelLabel = LEVEL_LABELS[course.level] ?? course.level
  const levelCls = LEVEL_COLORS[course.level] ?? 'bg-slate-100 text-slate-600 border-slate-200'

  return (
    <div className="space-y-6 pb-12">
      {/* ── Breadcrumb (2 cấp) ─────────────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-sm text-slate-500 flex-wrap">
        <Link
          to={ROUTES.COORDINATOR_PROGRAMS}
          className="flex items-center gap-1.5 font-medium text-brand-600 hover:text-brand-700 transition-colors"
        >
          <Layers className="h-4 w-4" />
          Chương trình
        </Link>
        <ChevronRight className="h-4 w-4 text-slate-300" />
        <Link
          to={programDetailPath}
          className="font-medium text-brand-600 hover:text-brand-700 transition-colors truncate max-w-[150px]"
        >
          {course.programName}
        </Link>
        <ChevronRight className="h-4 w-4 text-slate-300" />
        <span className="font-medium text-slate-700 truncate max-w-xs">{course.name}</span>
      </nav>

      {/* ── Course Header Card ─────────────────────────────────────────── */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div
          className={`h-1.5 w-full ${
            course.status === 'Active'
              ? 'bg-gradient-to-r from-brand-400 to-indigo-400'
              : 'bg-slate-200'
          }`}
        />

        <div className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            {/* Left: Info */}
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${levelCls}`}
                >
                  {levelLabel}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    course.status === 'Active'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  {course.status === 'Active' ? (
                    <CheckCircle2 className="mr-1 h-3 w-3" />
                  ) : (
                    <ArchiveX className="mr-1 h-3 w-3" />
                  )}
                  {course.status === 'Active' ? 'Đang hoạt động' : 'Đã lưu trữ'}
                </span>
              </div>

              <h1 className="text-2xl font-bold text-slate-800 leading-tight">{course.name}</h1>

              {course.goal && (
                <p className="text-sm text-slate-600 flex items-start gap-1.5">
                  <Target className="h-4 w-4 text-slate-400 mt-0.5 flex-shrink-0" />
                  <span>{course.goal}</span>
                </p>
              )}

              {course.description && (
                <p className="text-sm text-slate-500 leading-relaxed max-w-2xl">
                  {course.description}
                </p>
              )}
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={openEditCourse}
                disabled={isArchived}
                className="gap-1.5"
              >
                <Edit2 className="h-4 w-4" />
                Chỉnh sửa
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => archiveCourseMutation.mutate()}
                disabled={archiveCourseMutation.isPending}
                className={
                  isArchived
                    ? 'gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    : 'gap-1.5 border-amber-200 text-amber-700 hover:bg-amber-50'
                }
              >
                {archiveCourseMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isArchived ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
                {isArchived ? 'Khôi phục' : 'Lưu trữ'}
              </Button>
            </div>
          </div>

          {/* Stats */}
          <div className="mt-6 flex items-center gap-6 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <GraduationCap className="h-4 w-4 text-indigo-400" />
              <span className="font-semibold text-slate-800">{course.classes.length}</span> lớp học
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Users className="h-4 w-4 text-teal-400" />
              <span className="font-semibold text-slate-800">
                {course.classes.reduce((acc, c) => acc + c.activeEnrollmentsCount, 0)}
              </span>{' '}
              học sinh
            </div>
          </div>
        </div>
      </div>

      {/* ── Classes Section ────────────────────────────────────────────── */}
      <div className="space-y-4">
        {/* Section header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-indigo-500" />
              Danh sách lớp học
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {filteredClasses.length} lớp học
              {classStatusFilter !== 'All' ? ' (đang lọc)' : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Status filter */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
              {(['All', 'Upcoming', 'InProgress', 'Completed', 'Archived'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setClassStatusFilter(s)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    classStatusFilter === s
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {s === 'All'
                    ? 'Tất cả'
                    : s === 'Upcoming'
                      ? 'Sắp khai giảng'
                      : s === 'InProgress'
                        ? 'Đang học'
                        : s === 'Completed'
                          ? 'Hoàn thành'
                          : 'Lưu trữ'}
                </button>
              ))}
            </div>

            <Button
              size="sm"
              onClick={openCreateClass}
              disabled={isArchived}
              className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Plus className="h-4 w-4" />
              Thêm lớp học
            </Button>
          </div>
        </div>

        {/* Class grid */}
        {filteredClasses.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center">
            <GraduationCap className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-500">Chưa có lớp học nào</p>
            {!isArchived && (
              <Button
                size="sm"
                variant="outline"
                className="mt-4 gap-1.5"
                onClick={openCreateClass}
              >
                <Plus className="h-4 w-4" />
                Tạo lớp học đầu tiên
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredClasses.map((cls) => {
              const stCfg = CLASS_STATUS_CONFIG[cls.status]
              const fillRatio =
                cls.capacity > 0
                  ? Math.min(100, Math.round((cls.activeEnrollmentsCount / cls.capacity) * 100))
                  : 0

              return (
                <div
                  key={cls.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-indigo-300 hover:shadow-md"
                >
                  {/* Status + name */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${stCfg.class}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${stCfg.dotClass}`} />
                      {stCfg.label}
                    </span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => openEditClass(cls.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                        title="Chỉnh sửa"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => archiveClassMutation.mutate(cls.id)}
                        className={`rounded-lg p-1.5 transition-colors ${
                          cls.status === 'Archived'
                            ? 'text-emerald-500 hover:bg-emerald-50'
                            : 'text-amber-500 hover:bg-amber-50'
                        }`}
                        title={cls.status === 'Archived' ? 'Khôi phục' : 'Lưu trữ'}
                      >
                        {cls.status === 'Archived' ? (
                          <RotateCcw className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <h3 className="font-semibold text-slate-800 leading-snug">{cls.name}</h3>

                  {/* Mentor Section */}
                  {cls.mentorName ? (
                    <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5">
                      <div className="flex items-center gap-1.5 text-xs text-slate-700 min-w-0">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0" />
                        <span className="font-semibold truncate">{cls.mentorName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAssigningClass(cls)}
                        disabled={cls.status === 'Archived'}
                        className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 hover:underline flex-shrink-0 ml-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Đổi
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-between rounded-lg bg-amber-50/70 border border-amber-200/60 px-2.5 py-1.5">
                      <span className="text-[11px] font-medium text-amber-800 flex items-center gap-1">
                        <UserX className="h-3.5 w-3.5 text-amber-600" />
                        Chưa có Mentor
                      </span>
                      <button
                        type="button"
                        onClick={() => setAssigningClass(cls)}
                        disabled={cls.status === 'Archived'}
                        className="text-[11px] font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300 px-2 py-0.5 rounded transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        + Gán Mentor
                      </button>
                    </div>
                  )}

                  {/* Dates */}
                  {(cls.startDate || cls.endDate) && (
                    <p className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(cls.startDate)} → {formatDate(cls.endDate)}
                    </p>
                  )}

                  {/* Schedule */}
                  {cls.schedulePattern && (
                    <p className="mt-1.5 text-xs text-slate-500 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {cls.schedulePattern}
                    </p>
                  )}

                  {/* Capacity bar */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        Sĩ số
                      </span>
                      <span className="text-xs font-medium text-slate-700">
                        {cls.activeEnrollmentsCount}/{cls.capacity}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          fillRatio >= 90
                            ? 'bg-red-400'
                            : fillRatio >= 70
                              ? 'bg-amber-400'
                              : 'bg-indigo-400'
                        }`}
                        style={{ width: `${fillRatio}%` }}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Edit Course Modal ───────────────────────────────────────────── */}
      {isEditCourseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-800">Chỉnh sửa khóa học</h3>
              <button
                onClick={() => setIsEditCourseOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateCourseSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên khóa học <span className="text-red-500">*</span>
                </label>
                <Input
                  value={editCourseName}
                  onChange={(e) => setEditCourseName(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Cấp độ <span className="text-red-500">*</span>
                </label>
                <select
                  value={editCourseLevel}
                  onChange={(e) => setEditCourseLevel(e.target.value as CourseLevel)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                >
                  <option value="Beginner">Sơ cấp (Beginner)</option>
                  <option value="Elementary">Cơ bản (Elementary)</option>
                  <option value="Intermediate">Trung cấp (Intermediate)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Mục tiêu khóa học
                </label>
                <Input
                  value={editCourseGoal}
                  onChange={(e) => setEditCourseGoal(e.target.value)}
                  placeholder="Học viên sẽ đạt được..."
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Mô tả</label>
                <textarea
                  value={editCourseDescription}
                  onChange={(e) => setEditCourseDescription(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setIsEditCourseOpen(false)}>
                  Huỷ
                </Button>
                <Button type="submit" disabled={updateCourseMutation.isPending}>
                  {updateCourseMutation.isPending && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Lưu thay đổi
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Create Class Modal ──────────────────────────────────────────── */}
      {isCreateClassOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 sticky top-0 bg-white">
              <div>
                <h3 className="text-base font-semibold text-slate-800">Thêm lớp học mới</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thuộc khóa học:{' '}
                  <span className="font-medium text-slate-700">{course.name}</span>
                </p>
              </div>
              <button
                onClick={closeCreateClass}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClassSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên lớp học <span className="text-red-500">*</span>
                </label>
                <Input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Ví dụ: Lớp sáng thứ 2-4..."
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Sĩ số tối đa <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={classCapacity}
                    onChange={(e) => setClassCapacity(Number(e.target.value))}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Mentor phụ trách
                  </label>
                  <select
                    value={classMentorId}
                    onChange={(e) =>
                      setClassMentorId(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                  >
                    <option value="">-- Chưa gán --</option>
                    {mentors?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Ngày bắt đầu
                  </label>
                  <Input
                    type="date"
                    value={classStartDate}
                    onChange={(e) => setClassStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Ngày kết thúc
                  </label>
                  <Input
                    type="date"
                    value={classEndDate}
                    onChange={(e) => setClassEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Lịch học (Schedule Pattern)
                </label>
                <Input
                  value={classSchedulePattern}
                  onChange={(e) => setClassSchedulePattern(e.target.value)}
                  placeholder="Ví dụ: T2-T4, 8:00-10:00..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={closeCreateClass}>
                  Huỷ
                </Button>
                <Button
                  type="submit"
                  disabled={createClassMutation.isPending}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {createClassMutation.isPending && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Tạo lớp học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Class Modal ────────────────────────────────────────────── */}
      {editingClassId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 sticky top-0 bg-white">
              <h3 className="text-base font-semibold text-slate-800">Chỉnh sửa lớp học</h3>
              <button
                onClick={() => setEditingClassId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateClassSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên lớp học <span className="text-red-500">*</span>
                </label>
                <Input
                  value={editClassName}
                  onChange={(e) => setEditClassName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Sĩ số tối đa</label>
                  <Input
                    type="number"
                    min={1}
                    value={editClassCapacity}
                    onChange={(e) => setEditClassCapacity(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Trạng thái</label>
                  <select
                    value={editClassStatus}
                    onChange={(e) => setEditClassStatus(e.target.value as ClassStatus)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                  >
                    <option value="Upcoming">Sắp khai giảng</option>
                    <option value="InProgress">Đang học</option>
                    <option value="Completed">Hoàn thành</option>
                    <option value="Archived">Lưu trữ</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Mentor phụ trách</label>
                <select
                  value={editClassMentorId}
                  onChange={(e) =>
                    setEditClassMentorId(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                >
                  <option value="">-- Chưa gán --</option>
                  {mentors?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Ngày bắt đầu</label>
                  <Input
                    type="date"
                    value={editClassStartDate}
                    onChange={(e) => setEditClassStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Ngày kết thúc</label>
                  <Input
                    type="date"
                    value={editClassEndDate}
                    onChange={(e) => setEditClassEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Lịch học</label>
                <Input
                  value={editClassSchedulePattern}
                  onChange={(e) => setEditClassSchedulePattern(e.target.value)}
                  placeholder="Ví dụ: T2-T4, 8:00-10:00..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingClassId(null)}>
                  Huỷ
                </Button>
                <Button
                  type="submit"
                  disabled={updateClassMutation.isPending}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {updateClassMutation.isPending && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Lưu thay đổi
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Assign Mentor Modal ─────────────────────────────────────────── */}
      <AssignMentorModal
        isOpen={!!assigningClass}
        onClose={() => setAssigningClass(null)}
        classItem={
          assigningClass
            ? {
                id: assigningClass.id,
                name: assigningClass.name,
                courseName: course?.name,
                mentorId: assigningClass.mentorId,
                mentorName: assigningClass.mentorName,
                schedulePattern: assigningClass.schedulePattern,
                status: assigningClass.status,
              }
            : null
        }
      />
    </div>
  )
}
