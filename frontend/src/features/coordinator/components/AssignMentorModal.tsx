import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { coordinatorApi } from '../api/coordinatorApi'
import type { ClassStatus } from '../types'
import {
  UserCheck,
  UserX,
  X,
  Search,
  CheckCircle2,
  Loader2,
  Calendar,
  AlertCircle,
  Briefcase,
  AlertTriangle,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui'
import { toast } from 'sonner'

export interface AssignableClassInfo {
  id: number
  name: string
  courseName?: string
  mentorId?: number | null
  mentorName?: string | null
  schedulePattern?: string | null
  status: ClassStatus
}

interface AssignMentorModalProps {
  isOpen: boolean
  onClose: () => void
  classItem: AssignableClassInfo | null
  onSuccess?: () => void
}

export function AssignMentorModal({
  isOpen,
  onClose,
  classItem,
  onSuccess,
}: AssignMentorModalProps) {
  const queryClient = useQueryClient()
  const [selectedMentorId, setSelectedMentorId] = useState<number | ''>('')
  const [searchTerm, setSearchTerm] = useState('')
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false)

  const { data: mentors = [], isLoading: isLoadingMentors } = useQuery({
    queryKey: ['coordinator-available-mentors'],
    queryFn: coordinatorApi.getAvailableMentors,
    enabled: isOpen,
  })

  useEffect(() => {
    if (classItem) {
      setSelectedMentorId(classItem.mentorId ?? '')
      setSearchTerm('')
      setIsConfirmingRemove(false)
    }
  }, [classItem, isOpen])

  const assignMutation = useMutation({
    mutationFn: ({ classId, mentorId }: { classId: number; mentorId: number }) =>
      coordinatorApi.assignMentor(classId, mentorId),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-available-mentors'] })
      toast.success(`Đã phân công ${data.mentorName || 'Mentor'} phụ trách lớp "${data.name}"!`)
      onSuccess?.()
      onClose()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể phân công Mentor cho lớp học.'
      toast.error(msg)
    },
  })

  const removeMutation = useMutation({
    mutationFn: (classId: number) => coordinatorApi.removeMentor(classId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coordinator-classes'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-course-detail'] })
      queryClient.invalidateQueries({ queryKey: ['coordinator-available-mentors'] })
      toast.success('Đã gỡ Mentor phụ trách khỏi lớp học!')
      setIsConfirmingRemove(false)
      onSuccess?.()
      onClose()
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể gỡ Mentor khỏi lớp học.'
      toast.error(msg)
    },
  })

  if (!isOpen || !classItem) return null

  const isPending = assignMutation.isPending || removeMutation.isPending
  const isArchived = classItem.status === 'Archived'
  const isInProgress = classItem.status === 'InProgress'
  const isCompleted = classItem.status === 'Completed'
  const hasMentor = !!classItem.mentorId
  const canRemove = hasMentor && !isArchived && !isInProgress && !isCompleted

  const filteredMentors = mentors.filter((m) => {
    if (!searchTerm.trim()) return true
    const term = searchTerm.toLowerCase()
    return m.fullName.toLowerCase().includes(term) || m.email.toLowerCase().includes(term)
  })

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedMentorId) {
      toast.error('Vui lòng chọn một Mentor từ danh sách.')
      return
    }
    if (selectedMentorId === classItem.mentorId) {
      toast.info('Mentor này đã đang phụ trách lớp học.')
      return
    }
    assignMutation.mutate({ classId: classItem.id, mentorId: Number(selectedMentorId) })
  }

  const handleExecuteRemove = () => {
    removeMutation.mutate(classItem.id)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800 leading-tight">
                {hasMentor ? 'Đổi Giảng Viên / Mentor' : 'Phân Công Giảng Viên / Mentor'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chỉ định mentor phụ trách lớp học, điểm danh và chấm bài tập
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Class Summary Box */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Lớp học
                </span>
                <h3 className="text-sm font-bold text-slate-900">{classItem.name}</h3>
                {classItem.courseName && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Khóa học: <span className="font-medium text-slate-700">{classItem.courseName}</span>
                  </p>
                )}
              </div>
              {classItem.schedulePattern && (
                <div className="flex items-center gap-1.5 text-xs text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>{classItem.schedulePattern}</span>
                </div>
              )}
            </div>

            {/* Current Mentor status */}
            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Mentor hiện tại:</span>
              {classItem.mentorName ? (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200/70 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {classItem.mentorName}
                  </span>
                </div>
              ) : (
                <span className="italic text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200/70">
                  Chưa phân công
                </span>
              )}
            </div>
          </div>

          {/* Status notices */}
          {isArchived && (
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Lớp học này đang ở trạng thái <strong>Lưu trữ (Archived)</strong>. Vui lòng khôi phục lớp học trước khi thay đổi phân công Mentor.
              </span>
            </div>
          )}

          {isInProgress && (
            <div className="rounded-xl bg-blue-50 border border-blue-200/80 p-3 text-xs text-blue-800 flex items-start gap-2">
              <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Lớp học đang trong thời gian giảng dạy (InProgress). Khi đổi Mentor, toàn bộ buổi học sắp tới sẽ được tự động đồng bộ sang Mentor mới.
              </span>
            </div>
          )}

          {/* Mentor Selection List */}
          {!isArchived && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Chọn Mentor phân công
                </label>
                <span className="text-xs text-slate-400 font-medium">
                  {mentors.length} mentor khả dụng
                </span>
              </div>

              {/* Search input */}
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm theo tên hoặc email mentor..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              {/* Mentor Cards / Options */}
              {isLoadingMentors ? (
                <div className="py-8 text-center text-slate-400">
                  <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-500" />
                  <p className="mt-2 text-xs font-medium">Đang tải danh sách Mentor...</p>
                </div>
              ) : filteredMentors.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  Không tìm thấy Mentor phù hợp với từ khóa tìm kiếm
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {filteredMentors.map((m) => {
                    const isSelected = selectedMentorId === m.id
                    const isCurrent = classItem.mentorId === m.id
                    const isHeavyWorkload = m.assignedClassesCount >= 3

                    return (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMentorId(m.id)}
                        className={`group relative flex items-center justify-between rounded-xl border p-3 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                            }`}
                          >
                            {m.fullName[0] || 'M'}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-800">
                                {m.fullName}
                              </span>
                              {isCurrent && (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded">
                                  Đang phụ trách
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 block">
                              {m.email} {m.phone ? `· ${m.phone}` : ''}
                            </span>
                          </div>
                        </div>

                        {/* Workload badge */}
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              isHeavyWorkload
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : m.assignedClassesCount === 0
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                            title={`Mentor đang có ${m.assignedClassesCount} lớp học đang phụ trách`}
                          >
                            {isHeavyWorkload && <AlertTriangle className="h-3 w-3 text-amber-600" />}
                            <Briefcase className="h-3 w-3" />
                            {m.assignedClassesCount === 0
                              ? 'Sẵn sàng'
                              : `${m.assignedClassesCount} lớp đang dạy`}
                          </span>

                          {isSelected && (
                            <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Confirm Removal Box */}
          {isConfirmingRemove && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 space-y-2.5 animate-in fade-in duration-150">
              <div className="flex items-start gap-2 text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold">Xác nhận gỡ Mentor phụ trách?</h4>
                  <p className="text-[11px] text-rose-700 mt-0.5 leading-relaxed">
                    Lớp sẽ trở về trạng thái chưa có giảng viên. Thao tác này chỉ áp dụng được khi lớp chưa có buổi học nào được thiết lập.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsConfirmingRemove(false)}
                  disabled={isPending}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy thao tác
                </button>
                <button
                  type="button"
                  onClick={handleExecuteRemove}
                  disabled={isPending}
                  className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {removeMutation.isPending && <Loader2 className="w-3 h-3 animate-spin" />}
                  Đồng ý gỡ Mentor
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-slate-100 bg-slate-50/50 px-6 py-3.5 flex items-center justify-between">
          <div>
            {canRemove && !isConfirmingRemove && (
              <button
                type="button"
                onClick={() => setIsConfirmingRemove(true)}
                disabled={isPending}
                className="text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1.5 rounded-xl border border-rose-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserX className="w-3.5 h-3.5" />
                Gỡ phân công
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isPending}
            >
              Đóng
            </Button>
            {!isArchived && (
              <Button
                type="button"
                size="sm"
                onClick={handleAssignSubmit}
                disabled={
                  isPending ||
                  !selectedMentorId ||
                  selectedMentorId === classItem.mentorId
                }
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-bold"
              >
                {assignMutation.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {hasMentor ? 'Cập nhật phân công (Đổi Mentor)' : 'Xác nhận phân công'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
