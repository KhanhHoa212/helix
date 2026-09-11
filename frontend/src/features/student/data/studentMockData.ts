import type {
  StudentCourse,
  StudentSession,
  StudentAssignment,
  StudentProgressSummary,
} from '../types/student'

export const mockStudentCourses: StudentCourse[] = [
  {
    id: 'course-hope-101',
    code: 'ENG-HOPE-01',
    title: 'Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi',
    level: 'Sơ cấp (Level 1)',
    mentorName: 'Trần Bá Đại',
    progressPercent: 75,
    totalSessions: 16,
    completedSessions: 12,
    classSchedule: 'Thứ Ba, Thứ Năm (19:30 - 20:30)',
    classroom: 'Phòng học Online 01 (Google Meet)',
    description:
      'Chương trình tiếng Anh nhập môn phản xạ giao tiếp cơ bản, luyện nghe nói theo các chủ đề gần gũi đời sống hàng ngày.',
    bannerGradient: 'from-amber-500 via-orange-500 to-amber-600',
    category: 'Communication',
  },
  {
    id: 'course-hope-102',
    code: 'ENG-AI-PRONUN',
    title: 'Phát âm Chuẩn Quốc tế & Ngữ điệu với AI Coach',
    level: 'Luyện âm tương tác',
    mentorName: 'Trợ lý AI HELIX & Thầy Đại',
    progressPercent: 50,
    totalSessions: 12,
    completedSessions: 6,
    classSchedule: 'Tự do luyện tập 24/7 & Hướng dẫn Thứ Bảy (09:00 - 10:00)',
    classroom: 'Phòng AI Coach Speaking Studio',
    description:
      'Thực hành phát âm chuẩn bảng ký hiệu phiên âm quốc tế IPA, nối âm và ngữ điệu tự nhiên cùng gia sư AI thông minh.',
    bannerGradient: 'from-sky-500 via-blue-500 to-indigo-600',
    category: 'AI Speaking',
  },
]

export const mockStudentSessions: StudentSession[] = [
  {
    id: 'session-01',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi',
    sessionNumber: 13,
    title: 'Chủ đề: Daily Activities & Hobbies (Các hoạt động thường ngày)',
    scheduledAt: '2026-09-12T19:30:00+07:00',
    durationMinutes: 60,
    mentorName: 'Trần Bá Đại',
    meetingUrl: 'https://meet.google.com/abc-hope-xyz',
    status: 'Upcoming',
    attendanceStatus: 'Present',
    notes: 'Các em nhớ đọc trước slide bài giảng trang 4-10 để sẵn sàng phát biểu nhận sao khen thưởng nhé!',
    materials: [
      {
        id: 'mat-01',
        title: 'Slide bài giảng Buổi 13 - Daily Activities.pdf',
        type: 'pdf',
        sizeText: '2.4 MB',
        downloadUrl: '#download-mat-01',
      },
      {
        id: 'mat-02',
        title: 'File nghe audio phát âm từ vựng chủ đề Hobbies.mp3',
        type: 'audio',
        sizeText: '5.1 MB',
        downloadUrl: '#download-mat-02',
      },
    ],
  },
  {
    id: 'session-02',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi',
    sessionNumber: 14,
    title: 'Chủ đề: My Family & Special Moments (Gia đình yêu thương)',
    scheduledAt: '2026-09-15T19:30:00+07:00',
    durationMinutes: 60,
    mentorName: 'Trần Bá Đại',
    meetingUrl: 'https://meet.google.com/abc-hope-xyz',
    status: 'Upcoming',
    materials: [
      {
        id: 'mat-03',
        title: 'Tài liệu chuẩn bị trước Buổi 14.pdf',
        type: 'pdf',
        sizeText: '1.8 MB',
        downloadUrl: '#download-mat-03',
      },
    ],
  },
  {
    id: 'session-03',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi',
    sessionNumber: 12,
    title: 'Chủ đề: School Life & Favorite Subjects (Mái trường & Môn học)',
    scheduledAt: '2026-09-08T19:30:00+07:00',
    durationMinutes: 60,
    mentorName: 'Trần Bá Đại',
    meetingUrl: 'https://meet.google.com/abc-hope-xyz',
    status: 'Completed',
    attendanceStatus: 'Present',
    notes: 'Học sinh tham gia phát biểu tích cực, hoàn thành tốt phần đàm thoại đôi.',
    materials: [
      {
        id: 'mat-04',
        title: 'Slide ôn tập tổng hợp Buổi 12.pdf',
        type: 'pdf',
        sizeText: '3.0 MB',
        downloadUrl: '#download-mat-04',
      },
    ],
  },
  {
    id: 'session-04',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi',
    sessionNumber: 11,
    title: 'Chủ đề: Weather & Seasons in Vietnam (Thời tiết bốn mùa)',
    scheduledAt: '2026-09-05T19:30:00+07:00',
    durationMinutes: 60,
    mentorName: 'Trần Bá Đại',
    meetingUrl: 'https://meet.google.com/abc-hope-xyz',
    status: 'Completed',
    attendanceStatus: 'Present',
    materials: [],
  },
]

export const mockStudentAssignments: StudentAssignment[] = [
  {
    id: 'assign-01',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản',
    title: 'Bài tập 05: Ghi âm đoạn hội thoại ngắn về sở thích của em',
    description:
      'Em hãy chuẩn bị một đoạn giới thiệu ngắn (3-5 câu) về hoạt động yêu thích vào cuối tuần (cuối tuần em thích đọc sách, đá bóng hay vẽ tranh?). Ghi âm file âm thanh hoặc quay video ngắn gửi lên hệ thống.',
    deadline: '2026-09-13T23:59:00+07:00',
    maxScore: 10,
    status: 'Pending',
  },
  {
    id: 'assign-02',
    courseId: 'course-hope-102',
    courseTitle: 'Phát âm Chuẩn Quốc tế & Ngữ điệu',
    title: 'Luyện đọc 10 từ có âm /θ/ và /ð/ cùng AI Coach',
    description:
      'Luyện tập phát âm chính xác các từ vựng: Think, Thank, Three, Birthday, Father, Mother, Brother, Together. Hoàn thành bài luyện trong phòng AI Speaking.',
    deadline: '2026-09-14T20:00:00+07:00',
    maxScore: 10,
    status: 'Submitted',
    submission: {
      submittedAt: '2026-09-10T15:30:00+07:00',
      fileName: 'NguyenPhucHao_PhatAm_Unit4.mp3',
      fileSize: '3.4 MB',
      textAnswer: 'Em đã luyện phát âm 5 lần cùng AI Companion và chọn bản đọc chuẩn nhất gửi thầy ạ.',
      resubmitAllowed: true,
      resubmitCount: 1,
    },
  },
  {
    id: 'assign-03',
    courseId: 'course-hope-101',
    courseTitle: 'Giao tiếp Tiếng Anh Cơ bản',
    title: 'Bài tập 04: Điền từ và viết 4 câu miêu tả thời tiết hôm nay',
    description:
      'Đọc đoạn văn mẫu và hoàn thành các chỗ trống bằng từ vựng thời tiết phù hợp (Sunny, Rainy, Windy, Cloudy).',
    deadline: '2026-09-06T23:59:00+07:00',
    maxScore: 10,
    status: 'Graded',
    score: 9.5,
    submission: {
      submittedAt: '2026-09-05T18:20:00+07:00',
      fileName: 'NguyenPhucHao_BaiTap4_Weather.docx',
      fileSize: '1.2 MB',
      resubmitAllowed: false,
      resubmitCount: 1,
    },
    feedback: {
      mentorName: 'Trần Bá Đại',
      gradedAt: '2026-09-07T10:15:00+07:00',
      comment:
        'Bài làm rất tốt Hảo nhé! Câu văn rõ ràng, dùng đúng thì hiện tại đơn và từ vựng phong phú. Thầy rất tự hào về sự tiến bộ của em!',
      strengths: [
        'Ngữ pháp chính xác tuyệt đối ở câu miêu tả thời tiết',
        'Chữ viết/gõ rất nắn nót, cẩn thận',
        'Nộp bài đúng giờ',
      ],
      improvements: [
        'Chú ý thêm mạo từ "a" trước tính từ ghép: "It is a sunny day" thay vì "It is sunny day".',
      ],
    },
  },
]

export const mockStudentProgress: StudentProgressSummary = {
  attendanceRate: 100,
  averageScore: 9.2,
  completedSessions: 12,
  totalSessions: 16,
  completedAssignments: 4,
  totalAssignments: 5,
  streakDays: 7,
  skillsBreakdown: [
    { skill: 'Nghe hiểu (Listening)', score: 90, level: 'Xuất sắc' },
    { skill: 'Phát âm & Nói (Speaking)', score: 88, level: 'Tốt' },
    { skill: 'Đọc hiểu từ vựng (Reading)', score: 94, level: 'Xuất sắc' },
    { skill: 'Viết câu cơ bản (Writing)', score: 92, level: 'Xuất sắc' },
  ],
}
