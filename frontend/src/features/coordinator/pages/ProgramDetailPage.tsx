import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { coordinatorApi } from '../api/coordinatorApi'
import type { CourseLevel, CourseStatus } from '../types'
import {
  ChevronRight,
  Layers,
  BookOpen,
  Plus,
  Edit2,
  Archive,
  RotateCcw,
  Calendar,
  ExternalLink,
  Users,
  Loader2,
  GraduationCap,
  Target,
  X,
  CheckCircle2,
  ArchiveX,
  AlertCircle,
  School,
  Clock,
  ArrowLeft,
} from 'lucide-react'
import { Button, Input } from '@/components/ui'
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

const PROGRAM_STATUS_CONFIG = {
  Draft: {
    label: 'Bản nháp',
    icon: Clock,
    class: 'bg-amber-50 text-amber-700 border-amber-200',
    stripClass: 'bg-gradient-to-r from-amber-400 to-orange-400',
  },
  Active: {
    label: 'Đang hoạt động',
    icon: CheckCircle2,
    class: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    stripClass: 'bg-gradient-to-r from-emerald-400 to-teal-400',
  },
  Completed: {
    label: 'Hoàn thành',
    icon: CheckCircle2,
    class: 'bg-blue-50 text-blue-700 border-blue-200',
    stripClass: 'bg-gradient-to-r from-blue-400 to-indigo-400',
  },
  Archived: {
    label: 'Đã lưu trữ',
    icon: ArchiveX,
    class: 'bg-slate-100 text-slate-500 border-slate-200',
    stripClass: 'bg-slate-200',
  },
}

const COURSE_STATUS_CONFIG = {
  Active: {
    label: 'Đang hoạt động',
    class: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  Archived: {
    label: 'Đã lưu trữ',
    class: 'bg-slate-100 text-slate-500 border-slate-200',
  },
}

// ─── Component ─────────────────────────────────────────────────────────────

export function ProgramDetailPage() {
  const { programId } = useParams<{ programId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const id = Number(programId)

  // Modals
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isCreateCourseOpen, setIsCreateCourseOpen] = useState(false)

  // Edit form states
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editStartDate, setEditStartDate] = useState('')
  const [editEndDate, setEditEndDate] = useState('')
  const [editHopeSchoolLink, setEditHopeSchoolLink] = useState('')

  // Create course form states
  const [courseName, setCourseName] = useState('')
  const [courseLevel, setCourseLevel] = useState<CourseLevel>('Beginner')
  const [courseGoal, setCourseGoal] = useState('')
  const [courseDescription, setCourseDescription] = useState('')

  // Course filter
  const [courseStatusFilter, setCourseStatusFilter] = useState<CourseStatus | 'All'>('All')

  // ── Queries ─────────────────────────────────────────────────────────────

  const {
    data: program,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['coordinator-program-detail', id],
    queryFn: () => coordinatorApi.getProgramById(id),
    enabled: !isNaN(id) && id > 0,
  })

  // ── Mutations ────────────────────────────────────────────────────────────

  const updateMutation = useMutation({
    mutationFn: (data: any) => coordinatorApi.updateProgram(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-program-detail', id] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Cập nhật chương trình thành công!')
      setIsEditModalOpen(false)
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể cập nhật chương trình.'
      toast.error(msg)
    },
  })

  const archiveMutation = useMutation({
    mutationFn: () => coordinatorApi.deleteProgram(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-program-detail', id] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success(
        program?.status === 'Archived' ? 'Đã khôi phục chương trình!' : 'Đã lưu trữ chương trình!'
      )
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Thao tác thất bại.'
      toast.error(msg)
    },
  })

  const createCourseMutation = useMutation({
    mutationFn: coordinatorApi.createCourse,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-program-detail', id] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Tạo khóa học mới thành công!')
      closeCreateCourse()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể tạo khóa học.'
      toast.error(msg)
    },
  })

  // ── Handlers ─────────────────────────────────────────────────────────────

  function openEditModal() {
    if (!program) return
    setEditName(program.name)
    setEditDescription(program.description ?? '')
    setEditStartDate(program.startDate?.slice(0, 10) ?? '')
    setEditEndDate(program.endDate?.slice(0, 10) ?? '')
    setEditHopeSchoolLink(program.hopeSchoolLink ?? '')
    setIsEditModalOpen(true)
  }

  function handleUpdateSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!program) return
    updateMutation.mutate({
      id,
      name: editName.trim(),
      description: editDescription.trim() || null,
      status: program.status,
      startDate: editStartDate || null,
      endDate: editEndDate || null,
      hopeSchoolLink: editHopeSchoolLink.trim() || null,
      coordinatorId: program.coordinatorId,
    })
  }

  function openCreateCourse() {
    setCourseName('')
    setCourseLevel('Beginner')
    setCourseGoal('')
    setCourseDescription('')
    setIsCreateCourseOpen(true)
  }

  function closeCreateCourse() {
    setIsCreateCourseOpen(false)
  }

  function handleCreateCourseSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!courseName.trim()) {
      toast.error('Tên khóa học không được để trống.')
      return
    }
    createCourseMutation.mutate({
      programId: id,
      name: courseName.trim(),
      level: courseLevel,
      goal: courseGoal.trim() || null,
      description: courseDescription.trim() || null,
    })
  }

  // ── Derived ──────────────────────────────────────────────────────────────

  const filteredCourses = (program?.courses ?? []).filter((c) => {
    if (courseStatusFilter === 'All') return true
    return c.status === courseStatusFilter
  })

  const isArchived = program?.status === 'Archived'

  // ── Render states ────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500" />
      </div>
    )
  }

  if (isError || !program) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-4 text-center">
        <AlertCircle className="h-12 w-12 text-red-400" />
        <p className="text-lg font-semibold text-slate-700">Không tìm thấy chương trình</p>
        <Button variant="ghost" onClick={() => navigate(ROUTES.COORDINATOR_PROGRAMS)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Quay lại danh sách
        </Button>
      </div>
    )
  }

  const statusCfg = PROGRAM_STATUS_CONFIG[program.status]
  const StatusIcon = statusCfg.icon

  return (
    <div className="space-y-6 pb-12">
      {/* ── Breadcrumb ─────────────────────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-sm text-slate-500">
        <Link
          to={ROUTES.COORDINATOR_PROGRAMS}
          className="flex items-center gap-1.5 font-medium text-brand-600 hover:text-brand-700 transition-colors"
        >
          <Layers className="h-4 w-4" />
          Chương trình
        </Link>
        <ChevronRight className="h-4 w-4 text-slate-300" />
        <span className="font-medium text-slate-700 truncate max-w-xs">{program.name}</span>
      </nav>

      {/* ── Program Header Card ────────────────────────────────────────── */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* Colored top strip */}
        <div className={`h-1.5 w-full ${statusCfg.stripClass}`} />

        <div className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            {/* Left: Info */}
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex items-center gap-3 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusCfg.class}`}
                >
                  <StatusIcon className="h-3.5 w-3.5" />
                  {statusCfg.label}
                </span>
              </div>

              <h1 className="text-2xl font-bold text-slate-800 leading-tight">{program.name}</h1>

              {program.coordinatorName && (
                <p className="text-sm text-slate-500 flex items-center gap-1.5">
                  <School className="h-4 w-4 text-slate-400" />
                  Điều phối viên:{' '}
                  <span className="font-medium text-slate-700">{program.coordinatorName}</span>
                </p>
              )}

              {(program.startDate || program.endDate) && (
                <p className="text-sm text-slate-500 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-slate-400" />
                  {formatDate(program.startDate)} → {formatDate(program.endDate)}
                </p>
              )}

              {program.description && (
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  {program.description}
                </p>
              )}

              {program.hopeSchoolLink && (
                <a
                  href={program.hopeSchoolLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-brand-600 hover:text-brand-700 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Liên kết Hope School
                </a>
              )}
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={openEditModal}
                disabled={isArchived}
                className="gap-1.5"
              >
                <Edit2 className="h-4 w-4" />
                Chỉnh sửa
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => archiveMutation.mutate()}
                disabled={archiveMutation.isPending}
                className={
                  isArchived
                    ? 'gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    : 'gap-1.5 border-amber-200 text-amber-700 hover:bg-amber-50'
                }
              >
                {archiveMutation.isPending ? (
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

          {/* Stats row */}
          <div className="mt-6 flex items-center gap-6 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <BookOpen className="h-4 w-4 text-brand-400" />
              <span className="font-semibold text-slate-800">{program.courses.length}</span> khóa học
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <GraduationCap className="h-4 w-4 text-indigo-400" />
              <span className="font-semibold text-slate-800">
                {program.courses.reduce((acc, c) => acc + c.classesCount, 0)}
              </span>{' '}
              lớp học
            </div>
          </div>
        </div>
      </div>

      {/* ── Courses Section ────────────────────────────────────────────── */}
      <div className="space-y-4">
        {/* Section header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-brand-500" />
              Danh sách khóa học
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {filteredCourses.length} khóa học
              {courseStatusFilter !== 'All' ? ' (đang lọc)' : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Status filter tabs */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
              {(['All', 'Active', 'Archived'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setCourseStatusFilter(s)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                    courseStatusFilter === s
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {s === 'All' ? 'Tất cả' : s === 'Active' ? 'Hoạt động' : 'Lưu trữ'}
                </button>
              ))}
            </div>

            <Button size="sm" onClick={openCreateCourse} disabled={isArchived} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Thêm khóa học
            </Button>
          </div>
        </div>

        {/* Course grid */}
        {filteredCourses.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-500">Chưa có khóa học nào</p>
            {!isArchived && (
              <Button
                size="sm"
                variant="outline"
                className="mt-4 gap-1.5"
                onClick={openCreateCourse}
              >
                <Plus className="h-4 w-4" />
                Tạo khóa học đầu tiên
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredCourses.map((course) => {
              const levelCls =
                LEVEL_COLORS[course.level] ?? 'bg-slate-100 text-slate-600 border-slate-200'
              const levelLabel = LEVEL_LABELS[course.level] ?? course.level
              const cStatusCfg = COURSE_STATUS_CONFIG[course.status]
              const courseDetailPath = `/coordinator/programs/${id}/courses/${course.id}`

              return (
                <div
                  key={course.id}
                  className="group relative rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-brand-300 hover:shadow-md"
                >
                  {/* Badges */}
                  <div className="flex items-center gap-2 flex-wrap mb-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${levelCls}`}
                    >
                      {levelLabel}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cStatusCfg.class}`}
                    >
                      {cStatusCfg.label}
                    </span>
                  </div>

                  {/* Name */}
                  <h3 className="font-semibold text-slate-800 leading-snug line-clamp-2">
                    {course.name}
                  </h3>

                  {/* Goal */}
                  {course.goal && (
                    <p className="mt-2 text-xs text-slate-500 flex items-start gap-1.5">
                      <Target className="h-3.5 w-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                      <span className="line-clamp-2">{course.goal}</span>
                    </p>
                  )}

                  {/* Stats */}
                  <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      <span className="font-medium text-slate-700">{course.classesCount}</span> lớp học
                    </span>
                  </div>

                  {/* Action */}
                  <div className="mt-4 flex justify-end">
                    <Link
                      to={courseDetailPath}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-100"
                    >
                      Xem chi tiết
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Edit Program Modal ──────────────────────────────────────────── */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-800">Chỉnh sửa chương trình</h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên chương trình <span className="text-red-500">*</span>
                </label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Nhập tên chương trình..."
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Mô tả</label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Mô tả về chương trình học..."
                  rows={3}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Ngày bắt đầu
                  </label>
                  <Input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Ngày kết thúc
                  </label>
                  <Input
                    type="date"
                    value={editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Liên kết Hope School
                </label>
                <Input
                  value={editHopeSchoolLink}
                  onChange={(e) => setEditHopeSchoolLink(e.target.value)}
                  placeholder="https://..."
                  type="url"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setIsEditModalOpen(false)}>
                  Huỷ
                </Button>
                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Lưu thay đổi
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Create Course Modal ─────────────────────────────────────────── */}
      {isCreateCourseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-800">Thêm khóa học mới</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thuộc chương trình:{' '}
                  <span className="font-medium text-slate-700">{program.name}</span>
                </p>
              </div>
              <button
                onClick={closeCreateCourse}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCourseSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên khóa học <span className="text-red-500">*</span>
                </label>
                <Input
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Ví dụ: Tiếng Anh giao tiếp B1..."
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Cấp độ <span className="text-red-500">*</span>
                </label>
                <select
                  value={courseLevel}
                  onChange={(e) => setCourseLevel(e.target.value as CourseLevel)}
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
                  value={courseGoal}
                  onChange={(e) => setCourseGoal(e.target.value)}
                  placeholder="Học viên sẽ đạt được..."
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Mô tả</label>
                <textarea
                  value={courseDescription}
                  onChange={(e) => setCourseDescription(e.target.value)}
                  placeholder="Mô tả chi tiết về khóa học..."
                  rows={3}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={closeCreateCourse}>
                  Huỷ
                </Button>
                <Button type="submit" disabled={createCourseMutation.isPending}>
                  {createCourseMutation.isPending && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Tạo khóa học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
