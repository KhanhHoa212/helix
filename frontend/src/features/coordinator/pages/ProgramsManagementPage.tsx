import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { coordinatorApi } from '../api/coordinatorApi'
import type { ProgramDto, ProgramStatus } from '../types'
import {
  Layers,
  Plus,
  Search,
  Calendar,
  ExternalLink,
  Edit2,
  Archive,
  BookOpen,
  Loader2,
  School,
  CheckCircle2,
  Clock,
  ArchiveX,
  X,
  RotateCcw,
  ArrowRight,
} from 'lucide-react'
import { Button, ConfirmDialog, Input, SlidePanel } from '@/components/ui'
import { toast } from 'sonner'
import { formatDate } from '@/shared/utils/date'

export function ProgramsManagementPage() {
  const queryClient = useQueryClient()
  const [selectedStatus, setSelectedStatus] = useState<ProgramStatus | 'All'>('All')
  const [searchTerm, setSearchTerm] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingProgram, setEditingProgram] = useState<ProgramDto | null>(null)
  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(null)
  const [confirmation, setConfirmation] = useState<{
    action: 'archive' | 'restore'
    program: ProgramDto
  } | null>(null)

  // Form states
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [hopeSchoolLink, setHopeSchoolLink] = useState('')
  const [status, setStatus] = useState<ProgramStatus>('Draft')

  // Query programs
  const {
    data: programsData,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['coordinator-programs', selectedStatus, searchTerm],
    queryFn: () =>
      coordinatorApi.getPrograms({
        status: selectedStatus === 'All' ? undefined : selectedStatus,
        search: searchTerm.trim() || undefined,
        pageSize: 50,
      }),
  })

  // Query courses for the selected program
  const { data: programCoursesData, isLoading: isLoadingCourses } = useQuery({
    queryKey: ['coordinator-courses', selectedProgramId],
    queryFn: () =>
      coordinatorApi.getCourses({
        programId: selectedProgramId as number,
        pageSize: 50,
      }),
    enabled: !!selectedProgramId,
  })

  // Create mutation
  const createMutation = useMutation({
    mutationFn: coordinatorApi.createProgram,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Khởi tạo chương trình mới thành công!')
      closeModal()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể tạo chương trình.'
      toast.error(msg)
    },
  })

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      coordinatorApi.updateProgram(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Cập nhật chương trình thành công!')
      closeModal()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể cập nhật chương trình.'
      toast.error(msg)
    },
  })

  // Archive mutation
  const deleteMutation = useMutation({
    mutationFn: coordinatorApi.deleteProgram,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-programs'] })
      toast.success('Chương trình đã được lưu trữ (Archived)!')
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể lưu trữ chương trình.'
      toast.error(msg)
    },
  })

  const openCreateModal = () => {
    setEditingProgram(null)
    setName('')
    setDescription('')
    setStartDate('')
    setEndDate('')
    setHopeSchoolLink('')
    setStatus('Draft')
    setIsCreateModalOpen(true)
  }

  const openEditModal = (prog: ProgramDto) => {
    setEditingProgram(prog)
    setName(prog.name)
    setDescription(prog.description || '')
    setStartDate(prog.startDate || '')
    setEndDate(prog.endDate || '')
    setHopeSchoolLink(prog.hopeSchoolLink || '')
    setStatus(prog.status)
    setIsCreateModalOpen(true)
  }

  const closeModal = () => {
    setIsCreateModalOpen(false)
    setEditingProgram(null)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Vui lòng nhập tên chương trình.')
      return
    }

    if (editingProgram) {
      updateMutation.mutate({
        id: editingProgram.id,
        data: {
          id: editingProgram.id,
          name: name.trim(),
          description: description.trim() || null,
          status,
          startDate: startDate || null,
          endDate: endDate || null,
          hopeSchoolLink: hopeSchoolLink.trim() || null,
        },
      })
    } else {
      createMutation.mutate({
        name: name.trim(),
        description: description.trim() || null,
        startDate: startDate || null,
        endDate: endDate || null,
        hopeSchoolLink: hopeSchoolLink.trim() || null,
      })
    }
  }

  const programs = programsData?.items || []
  const selectedProgram = programs.find((p) => p.id === selectedProgramId)

  const getStatusBadge = (st: ProgramStatus) => {
    switch (st) {
      case 'Active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            Đang hoạt động
          </span>
        )
      case 'Draft':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3 h-3" />
            Bản nháp
          </span>
        )
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
            <CheckCircle2 className="w-3 h-3" />
            Đã hoàn thành
          </span>
        )
      case 'Archived':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            <ArchiveX className="w-3 h-3" />
            Đã lưu trữ
          </span>
        )
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-700 text-white shadow-lg shadow-sky-600/10">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <Layers className="w-3.5 h-3.5" />
            <span>Quản lý Khung Đào Tạo</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">Chương Trình Học (Programs)</h1>
          <p className="text-xs sm:text-sm text-sky-100 max-w-xl">
            Thiết lập các chương trình tiếng Anh chuyên biệt cho học sinh Trường Hy Vọng. Quản lý
            vòng đời từ Bản nháp, Hoạt động đến Lưu trữ theo BR-08.
          </p>
        </div>

        <Button
          onClick={openCreateModal}
          variant="primary"
          className="bg-white text-sky-700 hover:bg-sky-50 font-bold text-xs shrink-0 self-start sm:self-center shadow-sm"
        >
          <Plus className="w-4 h-4 mr-1.5 text-sky-600" />
          Tạo chương trình mới
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Active', 'Draft', 'Completed', 'Archived'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setSelectedStatus(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                selectedStatus === st
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st === 'All'
                ? 'Tất cả'
                : st === 'Active'
                ? 'Đang hoạt động'
                : st === 'Draft'
                ? 'Bản nháp'
                : st === 'Completed'
                ? 'Hoàn thành'
                : 'Lưu trữ'}
            </button>
          ))}
        </div>

        {/* Search Bar */}
        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm kiếm chương trình..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
          />
        </div>
      </div>

      {/* Program Cards Grid */}
      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
          <span className="text-xs text-slate-500 font-medium">Đang tải danh sách chương trình...</span>
        </div>
      ) : isError ? (
        <div className="p-8 text-center bg-red-50 text-red-700 rounded-3xl border border-red-200 text-xs">
          Lỗi tải dữ liệu: {(error as any)?.message || 'Vui lòng thử lại sau.'}
        </div>
      ) : programs.length === 0 ? (
        <div className="p-16 text-center bg-white rounded-3xl border border-dashed border-slate-300 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-sm text-slate-800">Chưa có chương trình đào tạo nào</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Bắt đầu thiết lập chương trình tiếng Anh đầu tiên để thêm các khóa học và phân lớp cho học sinh.
          </p>
          <Button onClick={openCreateModal} variant="primary" className="text-xs font-bold">
            <Plus className="w-3.5 h-3.5 mr-1" /> Tạo chương trình ngay
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {programs.map((prog) => (
            <div
              key={prog.id}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md transition-all flex flex-col justify-between p-5 space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h3 className="font-black text-slate-900 text-base leading-snug hover:text-sky-600 transition-colors">
                      {prog.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
                      <span>ID: #{prog.id}</span>
                      {prog.coordinatorName && (
                        <>
                          <span>·</span>
                          <span className="text-sky-700 font-sans font-medium">
                            {prog.coordinatorName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {getStatusBadge(prog.status)}
                </div>

                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                  {prog.description || 'Chưa có mô tả chi tiết cho chương trình này.'}
                </p>

                {/* Dates & Details */}
                <div className="space-y-1.5 pt-1 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {prog.startDate ? formatDate(prog.startDate) : 'Chưa đặt'} →{' '}
                      {prog.endDate ? formatDate(prog.endDate) : 'Chưa đặt'}
                    </span>
                  </div>

                  {prog.hopeSchoolLink && (
                    <div className="flex items-center gap-2 text-indigo-600 truncate">
                      <School className="w-3.5 h-3.5 shrink-0" />
                      <a
                        href={prog.hopeSchoolLink}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate hover:underline"
                      >
                        {prog.hopeSchoolLink}
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Card Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <button
                  onClick={() => setSelectedProgramId(prog.id)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200 hover:bg-sky-100 transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  {prog.coursesCount} Khóa học
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => openEditModal(prog)}
                    className="p-2 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 transition-colors"
                    title="Chỉnh sửa chương trình"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  {prog.status !== 'Archived' ? (
                    <button
                      onClick={() => setConfirmation({ action: 'archive', program: prog })}
                      className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                      title="Lưu trữ chương trình (Archived)"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setConfirmation({ action: 'restore', program: prog })}
                      className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors"
                      title="Khôi phục chương trình về Active"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Program Details & Courses Slide Panel */}
      <SlidePanel
        isOpen={!!selectedProgramId}
        onClose={() => setSelectedProgramId(null)}
        title={selectedProgram?.name || 'Chi tiết chương trình'}
        width="max-w-md lg:max-w-xl"
      >
        {selectedProgram && (
          <div className="p-5 space-y-8">
            {/* Program Info */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                {getStatusBadge(selectedProgram.status)}
                <span className="text-xs text-slate-500 font-mono">ID: #{selectedProgram.id}</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                {selectedProgram.description || 'Chưa có mô tả chi tiết.'}
              </p>
              <div className="grid grid-cols-2 gap-4 text-sm text-slate-700 bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
                <div>
                  <span className="block text-xs font-bold text-slate-400 mb-1">Ngày bắt đầu</span>
                  {selectedProgram.startDate ? formatDate(selectedProgram.startDate) : 'Chưa đặt'}
                </div>
                <div>
                  <span className="block text-xs font-bold text-slate-400 mb-1">Ngày kết thúc</span>
                  {selectedProgram.endDate ? formatDate(selectedProgram.endDate) : 'Chưa đặt'}
                </div>
                {selectedProgram.hopeSchoolLink && (
                  <div className="col-span-2">
                    <span className="block text-xs font-bold text-slate-400 mb-1">Hope School Link</span>
                    <a
                      href={selectedProgram.hopeSchoolLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 hover:underline flex items-center gap-1 text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Mở liên kết
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Courses List */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-600" />
                  Danh sách khóa học ({programCoursesData?.totalCount || 0})
                </h3>
                <Link
                  to={`/coordinator/courses?programId=${selectedProgram.id}`}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1 bg-sky-50 px-2 py-1 rounded-md"
                >
                  Quản lý chi tiết <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {isLoadingCourses ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="w-6 h-6 text-sky-600 animate-spin" />
                </div>
              ) : programCoursesData?.items.length === 0 ? (
                <div className="text-center p-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <p className="text-sm text-slate-500">Chưa có khóa học nào.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {programCoursesData?.items.map((course) => (
                    <div key={course.id} className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between hover:border-sky-300 transition-colors shadow-sm">
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">{course.name}</h4>
                        <div className="flex items-center gap-2 mt-1">
                           <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                             {course.level}
                           </span>
                           <span className="text-xs text-slate-400">
                             {course.classesCount} Lớp học
                           </span>
                        </div>
                      </div>
                      <Link
                        to={`/coordinator/courses?programId=${selectedProgram.id}&openCourseId=${course.id}`}
                        className="px-3 py-1.5 bg-slate-50 hover:bg-sky-50 text-slate-600 hover:text-sky-700 text-xs font-semibold rounded-lg transition-colors"
                      >
                        Chi tiết
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SlidePanel>

      {/* Create / Edit Program Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600" />
                {editingProgram ? 'Chỉnh sửa chương trình' : 'Tạo chương trình đào tạo mới'}
              </h2>
              <button
                onClick={closeModal}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Tên chương trình *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Hope English Fall 2026"
                required
              />

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Mô tả chương trình</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả mục tiêu, đối tượng học sinh trường Hy Vọng..."
                  rows={3}
                  className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              {editingProgram && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Trạng thái (BR-08)</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProgramStatus)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white"
                  >
                    <option value="Draft">Bản nháp (Draft)</option>
                    <option value="Active">Đang hoạt động (Active)</option>
                    <option value="Completed">Đã hoàn thành (Completed)</option>
                    <option value="Archived">Đã lưu trữ (Archived)</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày bắt đầu</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày kết thúc</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white"
                  />
                </div>
              </div>

              <Input
                label="Liên kết Hope School (Google Drive / Trang đối tác)"
                value={hopeSchoolLink}
                onChange={(e) => setHopeSchoolLink(e.target.value)}
                placeholder="https://drive.google.com/..."
              />

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeModal} className="text-xs">
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={createMutation.isPending || updateMutation.isPending}
                  className="text-xs font-bold bg-sky-600 hover:bg-sky-700"
                >
                  {editingProgram ? 'Lưu thay đổi' : 'Tạo chương trình'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmation !== null}
        title={confirmation?.action === 'archive' ? 'Lưu trữ chương trình?' : 'Khôi phục chương trình?'}
        description={confirmation ? <><strong>{confirmation.program.name}</strong> sẽ được {confirmation.action === 'archive' ? 'chuyển vào danh sách lưu trữ' : 'đưa về trạng thái hoạt động'}.</> : null}
        confirmLabel={confirmation?.action === 'archive' ? 'Lưu trữ' : 'Khôi phục'}
        tone={confirmation?.action === 'archive' ? 'warning' : 'primary'}
        isPending={deleteMutation.isPending || updateMutation.isPending}
        onClose={() => setConfirmation(null)}
        onConfirm={() => {
          if (!confirmation) return
          const { action, program } = confirmation
          if (action === 'archive') deleteMutation.mutate(program.id)
          else updateMutation.mutate({
            id: program.id,
            data: {
              id: program.id,
              name: program.name,
              description: program.description,
              status: 'Active',
              startDate: program.startDate,
              endDate: program.endDate,
              hopeSchoolLink: program.hopeSchoolLink,
              coordinatorId: program.coordinatorId,
            },
          })
          setConfirmation(null)
        }}
      />
    </div>
  )
}
