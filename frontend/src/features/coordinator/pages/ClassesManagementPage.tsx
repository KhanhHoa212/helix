import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { coordinatorApi } from '../api/coordinatorApi'
import type { ClassDto, ClassStatus } from '../types'
import {
  School,
  Plus,
  Search,
  Calendar,
  Users,
  UserCheck,
  CalendarPlus,
  Edit2,
  Archive,
  Loader2,
  CheckCircle2,
  Clock,
  ArchiveX,
  X,
  Sparkles,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { toast } from 'sonner'
import { formatDate } from '@/shared/utils/date'

export function ClassesManagementPage() {
  const queryClient = useQueryClient()
  const [selectedStatus, setSelectedStatus] = useState<ClassStatus | 'All'>('All')
  const [searchTerm, setSearchTerm] = useState('')

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isAssignMentorModalOpen, setIsAssignMentorModalOpen] = useState(false)
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false)
  const [selectedClass, setSelectedClass] = useState<ClassDto | null>(null)

  // Edit Form states
  const [editName, setEditName] = useState('')
  const [editCapacity, setEditCapacity] = useState<number>(30)
  const [editStatus, setEditStatus] = useState<ClassStatus>('Upcoming')
  const [editStartDate, setEditStartDate] = useState('')
  const [editEndDate, setEditEndDate] = useState('')
  const [editSchedulePattern, setEditSchedulePattern] = useState('')
  const [editMentorId, setEditMentorId] = useState<number | ''>('')

  // Create Form states
  const [courseId, setCourseId] = useState<number>(0)
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState<number>(30)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [schedulePattern, setSchedulePattern] = useState('')
  const [mentorId, setMentorId] = useState<number | ''>('')

  // Schedule Generator states
  const [scheduleStartDate, setScheduleStartDate] = useState('')
  const [scheduleEndDate, setScheduleEndDate] = useState('')
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 4]) // Default: Monday (1) & Thursday (4)
  const [startTime, setStartTime] = useState('19:00')
  const [endTime, setEndTime] = useState('20:30')
  const [meetingLink, setMeetingLink] = useState('https://meet.google.com/')

  // Selected Mentor state
  const [assignedMentorId, setAssignedMentorId] = useState<number | ''>('')

  // Queries
  const { data: classesData, isLoading } = useQuery({
    queryKey: ['coordinator-classes', selectedStatus, searchTerm],
    queryFn: () =>
      coordinatorApi.getClasses({
        status: selectedStatus === 'All' ? undefined : selectedStatus,
        search: searchTerm.trim() || undefined,
        pageSize: 50,
      }),
  })

  const { data: coursesData } = useQuery({
    queryKey: ['coordinator-courses-dropdown'],
    queryFn: () => coordinatorApi.getCourses({ pageSize: 100 }),
  })

  const { data: availableMentors } = useQuery({
    queryKey: ['coordinator-available-mentors'],
    queryFn: coordinatorApi.getAvailableMentors,
  })

  // Mutations
  const createClassMutation = useMutation({
    mutationFn: coordinatorApi.createClass,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success('Tạo lớp học mới thành công!')
      closeAllModals()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể tạo lớp học.')
    },
  })

  const assignMentorMutation = useMutation({
    mutationFn: ({ classId, mentorId }: { classId: number; mentorId: number }) =>
      coordinatorApi.assignMentor(classId, mentorId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success('Phân công Mentor vào lớp học thành công!')
      closeAllModals()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể phân công Mentor.')
    },
  })

  const removeMentorMutation = useMutation({
    mutationFn: coordinatorApi.removeMentor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success('Đã gỡ Mentor khỏi lớp học!')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể gỡ Mentor.')
    },
  })

  const generateSessionsMutation = useMutation({
    mutationFn: ({ classId, data }: { classId: number; data: any }) =>
      coordinatorApi.generateSessions(classId, data),
    onSuccess: (sessions) => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success(`Đã tự động tạo ${sessions.length} buổi học cho lớp!`)
      closeAllModals()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể sinh lịch học.')
    },
  })

  const updateClassMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      coordinatorApi.updateClass(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success('Cập nhật thông tin lớp học thành công!')
      closeAllModals()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể cập nhật lớp học.')
    },
  })

  const deleteClassMutation = useMutation({
    mutationFn: coordinatorApi.deleteClass,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      toast.success('Lớp học đã được lưu trữ (Archived)!')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể lưu trữ lớp học.')
    },
  })

  const closeAllModals = () => {
    setIsCreateModalOpen(false)
    setIsEditModalOpen(false)
    setIsAssignMentorModalOpen(false)
    setIsScheduleModalOpen(false)
    setSelectedClass(null)
  }

  const openEditModal = (cl: ClassDto) => {
    setSelectedClass(cl)
    setEditName(cl.name)
    setEditCapacity(cl.capacity)
    setEditStatus(cl.status)
    setEditStartDate(cl.startDate || '')
    setEditEndDate(cl.endDate || '')
    setEditSchedulePattern(cl.schedulePattern || '')
    setEditMentorId(cl.mentorId || '')
    setIsEditModalOpen(true)
  }

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedClass) return
    if (!editName.trim()) {
      toast.error('Vui lòng nhập tên lớp học.')
      return
    }

    updateClassMutation.mutate({
      id: selectedClass.id,
      data: {
        id: selectedClass.id,
        name: editName.trim(),
        capacity: editCapacity,
        status: editStatus,
        startDate: editStartDate || null,
        endDate: editEndDate || null,
        schedulePattern: editSchedulePattern.trim() || null,
        mentorId: editMentorId ? Number(editMentorId) : null,
      },
    })
  }

  const handleRestoreClass = (cl: ClassDto) => {
    if (confirm(`Bạn có chắc muốn khôi phục lớp "${cl.name}" về trạng thái hoạt động (Upcoming)?`)) {
      updateClassMutation.mutate({
        id: cl.id,
        data: {
          id: cl.id,
          name: cl.name,
          capacity: cl.capacity,
          status: 'Upcoming',
          startDate: cl.startDate || null,
          endDate: cl.endDate || null,
          schedulePattern: cl.schedulePattern || null,
          mentorId: cl.mentorId || null,
        },
      })
    }
  }

  const openCreateModal = () => {
    setName('')
    setCapacity(30)
    setStartDate('')
    setEndDate('')
    setSchedulePattern('T2, T5 (19:00 - 20:30)')
    setMentorId('')
    if (coursesData?.items && coursesData.items.length > 0) {
      setCourseId(coursesData.items[0].id)
    }
    setIsCreateModalOpen(true)
  }

  const openAssignMentorModal = (c: ClassDto) => {
    setSelectedClass(c)
    setAssignedMentorId(c.mentorId || '')
    setIsAssignMentorModalOpen(true)
  }

  const openScheduleModal = (c: ClassDto) => {
    setSelectedClass(c)
    setScheduleStartDate(c.startDate || '')
    setScheduleEndDate(c.endDate || '')
    setSelectedDays([1, 4])
    setStartTime('19:00')
    setEndTime('20:30')
    setIsScheduleModalOpen(true)
  }

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!courseId) {
      toast.error('Vui lòng chọn khóa học cho lớp này.')
      return
    }
    if (!name.trim()) {
      toast.error('Vui lòng nhập tên lớp học.')
      return
    }

    createClassMutation.mutate({
      courseId,
      name: name.trim(),
      capacity,
      startDate: startDate || null,
      endDate: endDate || null,
      schedulePattern: schedulePattern.trim() || null,
      mentorId: mentorId ? Number(mentorId) : null,
    })
  }

  const handleAssignMentorSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedClass || !assignedMentorId) {
      toast.error('Vui lòng chọn Mentor.')
      return
    }

    assignMentorMutation.mutate({
      classId: selectedClass.id,
      mentorId: Number(assignedMentorId),
    })
  }

  const handleGenerateScheduleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedClass) return
    if (!scheduleStartDate || !scheduleEndDate) {
      toast.error('Vui lòng chọn khoảng thời gian bắt đầu và kết thúc.')
      return
    }
    if (selectedDays.length === 0) {
      toast.error('Vui lòng chọn ít nhất một thứ trong tuần.')
      return
    }

    generateSessionsMutation.mutate({
      classId: selectedClass.id,
      data: {
        startDate: scheduleStartDate,
        endDate: scheduleEndDate,
        daysOfWeek: selectedDays,
        startTime,
        endTime,
        meetingLink: meetingLink.trim() || null,
      },
    })
  }

  const toggleDay = (day: number) => {
    if (selectedDays.includes(day)) {
      setSelectedDays(selectedDays.filter((d) => d !== day))
    } else {
      setSelectedDays([...selectedDays, day].sort())
    }
  }

  const classes = classesData?.items || []

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-700 text-white shadow-lg shadow-blue-600/10">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <School className="w-3.5 h-3.5" />
            <span>Phân lớp & Thời khóa biểu</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">Quản Lý Lớp Học (Classes)</h1>
          <p className="text-xs sm:text-sm text-blue-100 max-w-xl">
            Thiết lập các lớp học tiếng Anh, quản lý sĩ số giới hạn (BR-09), tự động sinh lịch học
            hàng tuần và phân công Mentor Đại học FPT đồng hành.
          </p>
        </div>

        <Button
          onClick={openCreateModal}
          variant="primary"
          className="bg-white text-blue-700 hover:bg-blue-50 font-bold text-xs shrink-0 self-start sm:self-center shadow-sm"
        >
          <Plus className="w-4 h-4 mr-1.5 text-blue-600" />
          Tạo lớp học mới
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Upcoming', 'InProgress', 'Completed', 'Archived'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setSelectedStatus(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                selectedStatus === st
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st === 'All'
                ? 'Tất cả lớp'
                : st === 'Upcoming'
                ? 'Sắp diễn ra'
                : st === 'InProgress'
                ? 'Đang diễn ra'
                : st === 'Completed'
                ? 'Đã kết thúc'
                : 'Lưu trữ'}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên lớp, khóa học, mentor..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
      </div>

      {/* Classes Grid */}
      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="text-xs text-slate-500 font-medium">Đang tải danh sách lớp học...</span>
        </div>
      ) : classes.length === 0 ? (
        <div className="p-16 text-center bg-white rounded-3xl border border-dashed border-slate-300 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
            <School className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-sm text-slate-800">Chưa có lớp học nào</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Tạo lớp học trực thuộc một khóa học để phân bổ học sinh và xếp lịch học.
          </p>
          <Button onClick={openCreateModal} variant="primary" className="text-xs font-bold">
            <Plus className="w-3.5 h-3.5 mr-1" /> Tạo lớp học ngay
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {classes.map((cl) => {
            const isFull = cl.activeEnrollmentsCount >= cl.capacity
            const percentFilled = Math.min(
              100,
              Math.round((cl.activeEnrollmentsCount / cl.capacity) * 100)
            )

            return (
              <div
                key={cl.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md transition-all flex flex-col justify-between p-5 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wide">
                        {cl.courseName} · {cl.programName}
                      </span>
                      <h3 className="font-black text-slate-900 text-base leading-snug">
                        {cl.name}
                      </h3>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        cl.status === 'InProgress'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : cl.status === 'Upcoming'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : cl.status === 'Completed'
                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {cl.status === 'InProgress'
                        ? 'Đang học'
                        : cl.status === 'Upcoming'
                        ? 'Sắp mở'
                        : cl.status === 'Completed'
                        ? 'Đã xong'
                        : 'Lưu trữ'}
                    </span>
                  </div>

                  {/* Capacity Progress Bar (BR-09) */}
                  <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        Sĩ số học viên
                      </span>
                      <span className={isFull ? 'text-rose-600' : 'text-slate-900'}>
                        {cl.activeEnrollmentsCount} / {cl.capacity} em{' '}
                        {isFull && <span className="text-[10px] font-bold text-rose-500">(Đã đầy)</span>}
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-2 rounded-full transition-all ${
                          isFull
                            ? 'bg-rose-500'
                            : percentFilled > 80
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${percentFilled}%` }}
                      />
                    </div>
                  </div>

                  {/* Mentor & Schedule */}
                  <div className="space-y-2 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium">Giảng viên (Mentor):</span>
                      {cl.mentorName ? (
                        <span className="font-bold text-slate-900 flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                          {cl.mentorName}
                        </span>
                      ) : (
                        <button
                          onClick={() => openAssignMentorModal(cl)}
                          className="text-xs font-bold text-blue-600 hover:text-blue-700 underline"
                        >
                          + Gán Mentor
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium">Lịch học tuần:</span>
                      <span className="font-semibold text-slate-800">
                        {cl.schedulePattern || 'Chưa thiết lập'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium">Tổng số buổi (Sessions):</span>
                      <span className="font-bold text-slate-900 bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md text-[11px]">
                        {cl.sessionsCount} Buổi học
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {cl.status === 'Archived' ? (
                      <Button
                        onClick={() => handleRestoreClass(cl)}
                        variant="outline"
                        className="text-[11px] h-8 px-2.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 border-emerald-200"
                        title="Khôi phục lớp học về trạng thái hoạt động"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />
                        Khôi phục lớp
                      </Button>
                    ) : (
                      <>
                        <Button
                          onClick={() => openAssignMentorModal(cl)}
                          variant="outline"
                          className="text-[11px] h-8 px-2.5"
                        >
                          <Sparkles className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                          Gán Mentor
                        </Button>
                        <Button
                          onClick={() => openScheduleModal(cl)}
                          variant="outline"
                          className="text-[11px] h-8 px-2.5"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 mr-1 text-blue-600" />
                          Sinh lịch
                        </Button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(cl)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      title="Chỉnh sửa thông tin lớp"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    {cl.status !== 'Archived' ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Bạn có chắc muốn lưu trữ (Archive) lớp "${cl.name}"?`)) {
                            deleteClassMutation.mutate(cl.id)
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                        title="Lưu trữ lớp"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRestoreClass(cl)}
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors"
                        title="Khôi phục lớp học"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal 1: Create Class */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <School className="w-4 h-4 text-blue-600" /> Tạo Lớp Học Mới
              </h2>
              <button onClick={closeAllModals} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Khóa học trực thuộc *</label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(Number(e.target.value))}
                  className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                  required
                >
                  {coursesData?.items?.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name} ({course.programName})
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Tên lớp học *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Lớp Hy Vọng A1 - Nhóm 1"
                required
              />

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Sĩ số tối đa (Capacity) *"
                  type="number"
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  min={1}
                  max={200}
                  required
                />

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Gán Mentor ban đầu</label>
                  <select
                    value={mentorId}
                    onChange={(e) => setMentorId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                  >
                    <option value="">Chưa gán Mentor</option>
                    {availableMentors?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} (Đang dạy: {m.assignedClassesCount} lớp)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Input
                label="Mô tả lịch học tuần"
                value={schedulePattern}
                onChange={(e) => setSchedulePattern(e.target.value)}
                placeholder="Ví dụ: T2, T5 (19:00 - 20:30)"
              />

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày bắt đầu kỳ học</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày kết thúc kỳ học</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeAllModals} className="text-xs">
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={createClassMutation.isPending}
                  className="text-xs font-bold bg-blue-600 hover:bg-blue-700"
                >
                  Tạo lớp học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Assign Mentor */}
      {isAssignMentorModalOpen && selectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" /> Phân Công Mentor
              </h2>
              <button onClick={closeAllModals} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl space-y-1 text-xs">
              <p className="font-bold text-slate-800">Lớp: {selectedClass.name}</p>
              <p className="text-slate-500">Khóa học: {selectedClass.courseName}</p>
              {selectedClass.mentorName && (
                <p className="text-emerald-700 font-medium">
                  Mentor hiện tại: <strong>{selectedClass.mentorName}</strong>
                </p>
              )}
            </div>

            <form onSubmit={handleAssignMentorSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Chọn Mentor mới</label>
                <select
                  value={assignedMentorId}
                  onChange={(e) => setAssignedMentorId(Number(e.target.value))}
                  className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                  required
                >
                  <option value="">-- Chọn Mentor --</option>
                  {availableMentors?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.email}) · Đang dạy {m.assignedClassesCount} lớp
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex items-center justify-between">
                {selectedClass.mentorId ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (confirm('Bạn có chắc muốn gỡ Mentor khỏi lớp học này?')) {
                        removeMentorMutation.mutate(selectedClass.id)
                        closeAllModals()
                      }
                    }}
                    className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                  >
                    Gỡ Mentor
                  </Button>
                ) : (
                  <div />
                )}

                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={closeAllModals} className="text-xs">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={assignMentorMutation.isPending}
                    className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700"
                  >
                    Xác nhận gán
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Schedule Builder (Generate Sessions) */}
      {isScheduleModalOpen && selectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-blue-600" /> Sinh Lịch Học Hàng Tuần (Schedule Builder)
              </h2>
              <button onClick={closeAllModals} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-blue-50 text-blue-900 rounded-xl space-y-1 text-xs">
              <p className="font-bold">Lớp: {selectedClass.name}</p>
              <p className="text-blue-700">
                Hệ thống sẽ tự động tạo các bản ghi buổi học (Sessions) dựa theo thứ trong tuần và giờ học bạn thiết lập.
              </p>
            </div>

            <form onSubmit={handleGenerateScheduleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Từ ngày *</label>
                  <input
                    type="date"
                    value={scheduleStartDate}
                    onChange={(e) => setScheduleStartDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Đến ngày *</label>
                  <input
                    type="date"
                    value={scheduleEndDate}
                    onChange={(e) => setScheduleEndDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                    required
                  />
                </div>
              </div>

              {/* Day of Week Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Các thứ học trong tuần *</label>
                <div className="grid grid-cols-7 gap-1">
                  {[
                    { label: 'T2', day: 1 },
                    { label: 'T3', day: 2 },
                    { label: 'T4', day: 3 },
                    { label: 'T5', day: 4 },
                    { label: 'T6', day: 5 },
                    { label: 'T7', day: 6 },
                    { label: 'CN', day: 0 },
                  ].map(({ label, day }) => {
                    const isSelected = selectedDays.includes(day)
                    return (
                      <button
                        type="button"
                        key={day}
                        onClick={() => toggleDay(day)}
                        className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Giờ bắt đầu</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Giờ kết thúc</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                    required
                  />
                </div>
              </div>

              <Input
                label="Đường dẫn phòng học trực tuyến (Google Meet / Zoom)"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                placeholder="https://meet.google.com/..."
              />

              <div className="pt-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeAllModals} className="text-xs">
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={generateSessionsMutation.isPending}
                  className="text-xs font-bold bg-blue-600 hover:bg-blue-700"
                >
                  Tạo các buổi học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Edit Class */}
      {isEditModalOpen && selectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-blue-600" /> Chỉnh Sửa Lớp Học
              </h2>
              <button onClick={closeAllModals} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <Input
                label="Tên lớp học *"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Ví dụ: Lớp Hy Vọng A1 - Nhóm 1"
                required
              />

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Sĩ số tối đa (Capacity) *"
                  type="number"
                  value={editCapacity}
                  onChange={(e) => setEditCapacity(Number(e.target.value))}
                  min={1}
                  max={200}
                  required
                />

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Trạng thái lớp</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ClassStatus)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                  >
                    <option value="Upcoming">Sắp mở (Upcoming)</option>
                    <option value="InProgress">Đang giảng dạy (InProgress)</option>
                    <option value="Completed">Đã hoàn thành (Completed)</option>
                    <option value="Archived">Đã lưu trữ (Archived)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Mentor phụ trách</label>
                <select
                  value={editMentorId}
                  onChange={(e) => setEditMentorId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                >
                  <option value="">Chưa gán Mentor</option>
                  {availableMentors?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} (Đang dạy: {m.assignedClassesCount} lớp)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày bắt đầu</label>
                  <input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Ngày kết thúc</label>
                  <input
                    type="date"
                    value={editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                    className="w-full text-xs rounded-xl border border-slate-200 p-2.5 bg-white"
                  />
                </div>
              </div>

              <Input
                label="Mô tả lịch học tuần"
                value={editSchedulePattern}
                onChange={(e) => setEditSchedulePattern(e.target.value)}
                placeholder="Ví dụ: T2, T5 (19:00 - 20:30)"
              />

              <div className="pt-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeAllModals} className="text-xs">
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={updateClassMutation.isPending}
                  className="text-xs font-bold bg-blue-600 hover:bg-blue-700"
                >
                  Cập nhật lớp học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
