import { X, BookOpen, Clock, MapPin, User, CheckCircle2, Calendar, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui'
import type { StudentCourse } from '../types/student'

interface CourseDetailModalProps {
  isOpen: boolean
  course: StudentCourse | null
  onClose: () => void
}

export function CourseDetailModal({ isOpen, course, onClose }: CourseDetailModalProps) {
  if (!isOpen || !course) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full sm:max-w-2xl max-h-[94vh] sm:max-h-[88vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Swipe Bar indicator */}
        <div className="sm:hidden w-full flex justify-center pt-2.5 pb-1">
          <div className="w-12 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Hero Gradient Header */}
        <div className={`p-6 sm:p-7 bg-gradient-to-r ${course.bannerGradient} text-white relative shrink-0`}>
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md flex items-center justify-center text-white transition-colors cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="space-y-2 pr-8">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 backdrop-blur-md px-2.5 py-0.5 rounded-full">
                {course.code}
              </span>
              <span className="text-[10px] font-bold bg-white/20 backdrop-blur-md px-2.5 py-0.5 rounded-full">
                {course.level}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black leading-tight">
              {course.title}
            </h2>
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-xl">
              {course.description}
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="overflow-y-auto p-5 sm:p-7 space-y-5 flex-1 pb-8 sm:pb-7">
          {/* Quick Schedule & Mentor Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Mentor Info */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 font-black text-sm flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Giảng viên phụ trách
                </span>
                <p className="font-bold text-slate-900 text-sm truncate">
                  {course.mentorName}
                </p>
                <p className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Sẵn sàng hỗ trợ 24/7</span>
                </p>
              </div>
            </div>

            {/* Schedule Info */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sky-100 text-sky-600 font-black text-sm flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Lịch học định kỳ
                </span>
                <p className="font-bold text-slate-900 text-xs truncate">
                  {course.classSchedule}
                </p>
                <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                  {course.classroom}
                </p>
              </div>
            </div>
          </div>

          {/* Progress Overview */}
          <div className="p-4 rounded-2xl bg-orange-50/60 border border-orange-200/70 flex items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700 block">
                Tiến độ hoàn thành môn học
              </span>
              <p className="text-xs text-orange-950/80 font-medium mt-0.5">
                Đã học {course.completedSessions}/{course.totalSessions} buổi ({course.progressPercent}%)
              </p>
            </div>
            <div className="w-24 bg-white rounded-full h-3 border border-orange-200 overflow-hidden shrink-0">
              <div
                className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full"
                style={{ width: `${course.progressPercent}%` }}
              />
            </div>
          </div>

          {/* Syllabus Outline */}
          {course.syllabusModules && course.syllabusModules.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-orange-500" />
                  <span>Nội dung lộ trình học (Syllabus)</span>
                </h3>
                <span className="text-xs text-slate-400 font-bold">
                  {course.syllabusModules.length} Chuyên đề
                </span>
              </div>

              <div className="space-y-2.5">
                {course.syllabusModules.map((mod) => (
                  <div
                    key={mod.moduleNumber}
                    className="p-3.5 rounded-2xl bg-white border border-slate-200/80 space-y-2 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 font-black text-xs flex items-center justify-center shrink-0">
                          {mod.moduleNumber}
                        </span>
                        <span>{mod.title}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 shrink-0 bg-slate-100 px-2 py-0.5 rounded-full">
                        {mod.sessionCount} buổi
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pl-8">
                      {mod.keyTopics.map((topic, i) => (
                        <span
                          key={i}
                          className="text-[10px] font-medium text-slate-600 bg-slate-50 border border-slate-200/60 px-2 py-0.5 rounded-md"
                        >
                          • {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Action */}
          <div className="pt-2">
            <Link to="/student/sessions" onClick={onClose}>
              <Button
                variant="primary"
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>Xem thời khóa biểu & Buổi học của lớp</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
