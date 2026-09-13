import { BookOpen, User, Calendar, MapPin, ChevronRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui'
import type { StudentCourse } from '../types/student'

interface CourseCardProps {
  course: StudentCourse
  onViewDetails?: (courseId: string) => void
}

export function CourseCard({ course, onViewDetails }: CourseCardProps) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col justify-between group">
      {/* Card Header Banner */}
      <div className={`p-5 sm:p-6 bg-gradient-to-r ${course.bannerGradient} text-white relative`}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-[11px] font-extrabold tracking-wide uppercase">
            {course.category === 'AI Speaking' && <Sparkles className="w-3 h-3 text-amber-300" />}
            {course.code}
          </span>
          <span className="text-xs font-bold text-white/90 bg-black/15 px-2.5 py-0.5 rounded-lg">
            {course.level}
          </span>
        </div>

        <h3 className="font-black text-lg sm:text-xl text-white leading-snug drop-shadow-2xs">
          {course.title}
        </h3>

        {/* Decorative subtle pattern */}
        <div className="absolute -right-4 -bottom-4 w-24 h-24 rounded-full bg-white/10 blur-xl pointer-events-none" />
      </div>

      {/* Card Body Info */}
      <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between">
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2">
          {course.description}
        </p>

        {/* Course Meta */}
        <div className="space-y-2 py-2 border-y border-slate-100 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-orange-500 shrink-0" />
            <span>
              Mentor:{' '}
              <strong className="text-slate-800 font-bold">{course.mentorName}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-500 shrink-0" />
            <span className="truncate">{course.classSchedule}</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="truncate">{course.classroom}</span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-500">Tiến trình học tập</span>
            <span className="text-orange-600">{course.progressPercent}%</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-orange-500 to-amber-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${course.progressPercent}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-400 text-right">
            Đã hoàn thành {course.completedSessions}/{course.totalSessions} buổi học
          </p>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onViewDetails?.(course.id)
            }}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 hover:border-orange-300 hover:bg-orange-50/60 text-slate-700 hover:text-orange-600 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1"
          >
            <span>Chi tiết</span>
          </button>
          <Link
            to="/student/sessions"
            onClick={(e) => e.stopPropagation()}
            className="inline-block"
          >
            <Button
              variant="primary"
              className="w-full min-h-[40px] text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Vào học</span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
