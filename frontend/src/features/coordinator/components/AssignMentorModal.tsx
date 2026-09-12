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

  const handleRemove = () => {
    if (!isConfirmingRemove) {
      setIsConfirmingRemove(true)
      return
    }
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
                Phân Công Giảng Viên / Mentor
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chỉ định mentor phụ trách lớp học và điểm danh
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Class Summary Box */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2">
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
                <div className="flex items-center gap-1.5 text-xs text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>{classItem.schedulePattern}</span>
                </div>
              )}
            </div>

            {/* Current Mentor status */}
            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
              <span className="text-slate-500">Mentor hiện tại:</span>
              {classItem.mentorName ? (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200/70">
                    {classItem.mentorName}
                  </span>
                  {!isArchived && (
                    <button
                      type="button"
                      onClick={handleRemove}
                      disabled={isPending}
                      className={`text-xs font-semibold px-2 py-0.5 rounded transition-colors ${
                        isConfirmingRemove
                          ? 'bg-rose-600 text-white animate-pulse'
                          : 'text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200'
                      }`}
                      title="Gỡ Mentor khỏi lớp này"
                    >
                      {isConfirmingRemove ? 'Xác nhận gỡ?' : 'Gỡ'}
                    </button>
                  )}
                </div>
              ) : (
                <span className="italic text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/70">
                  Chưa phân công
                </span>
              )}
            </div>
          </div>

          {isArchived && (
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>
                Lớp học này đang ở trạng thái <strong>Lưu trữ (Archived)</strong>. Vui lòng khôi phục lớp học trước khi thay đổi phân công Mentor.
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
                <span className="text-xs text-slate-400">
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
                  <p className="mt-2 text-xs">Đang tải danh sách Mentor...</p>
                </div>
              ) : filteredMentors.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  Không tìm thấy Mentor phù hợp
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {filteredMentors.map((m) => {
                    const isSelected = selectedMentorId === m.id
                    const isCurrent = classItem.mentorId === m.id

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
                            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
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
                                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.2 rounded">
                                  Hiện tại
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
                            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                              m.assignedClassesCount >= 3
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                            title={`Mentor đang phụ trách ${m.assignedClassesCount} lớp học`}
                          >
                            <Briefcase className="h-3 w-3" />
                            {m.assignedClassesCount} lớp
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
        </div>

        {/* Modal Footer */}
        <div className="border-t border-slate-100 bg-slate-50/50 px-6 py-3.5 flex items-center justify-between">
          <div>
            {isConfirmingRemove && (
              <span className="text-xs text-rose-600 font-medium animate-in fade-in">
                Nhấn lại vào nút "Xác nhận gỡ?" ở trên để gỡ Mentor.
              </span>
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
              Hủy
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
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                {assignMutation.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {classItem.mentorId ? 'Cập nhật phân công' : 'Xác nhận phân công'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
