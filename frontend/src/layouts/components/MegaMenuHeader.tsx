import { useState, useRef, useEffect, useMemo } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth'
import { ROLES, ROUTES, type RoleType } from '@/shared/constants'
import {
  GraduationCap,
  Sparkles,
  Users,
  School,
  ShieldAlert,
  ShieldCheck,
  LogOut,
  LayoutDashboard,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  Settings,
  Bell,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  BarChart3,
  Activity,
  UserPlus,
  FileSpreadsheet,
  KeyRound,
  SlidersHorizontal,
  Mail,
  Lock,
  Layers,
  PlusCircle,
  CalendarPlus,
  BrainCircuit,
  CalendarRange,
  UserCheck,
  ClipboardCheck,
  ClipboardList,
  TrendingUp,
  AlertTriangle,
  Megaphone,
  Video,
  FolderArchive,
  Award,
  BookMarked,
  CalendarDays,
  DownloadCloud,
  ListTodo,
  UploadCloud,
  Headphones,
  FileEdit,
  CalendarCheck,
  ListFilter,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react'

export interface MegaMenuSubItem {
  title: string
  description: string
  path: string
  icon: LucideIcon
  badge?: string
  badgeColor?: 'emerald' | 'sky' | 'amber' | 'purple' | 'rose' | 'orange' | 'indigo'
}

export interface MegaMenuTab {
  id: string
  label: string
  path?: string
  icon: LucideIcon
  badge?: string
  subItems: MegaMenuSubItem[]
  featuredTip?: {
    tag: string
    title: string
    description: string
    actionText?: string
    actionPath?: string
    bgGradient?: string
  }
}

interface RoleConfig {
  title: string
  badgeBg: string
  activeColor: string
  borderActive: string
  icon: LucideIcon
  dashboardRoute: string
  tabs: MegaMenuTab[]
}

export function MegaMenuHeader() {
  const { user, role: currentRole, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const activeRole: RoleType = currentRole || ROLES.ADMIN
  const [activeHoverTab, setActiveHoverTab] = useState<string | null>(null)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [expandedMobileTab, setExpandedMobileTab] = useState<string | null>(null)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)

  const hoverTimeoutRef = useRef<number | null>(null)
  const headerRef = useRef<HTMLDivElement>(null)

  // Close menus on outside click or route change
  useEffect(() => {
    setIsMobileMenuOpen(false)
    setActiveHoverTab(null)
    setShowUserMenu(false)
    setShowNotifications(false)
  }, [location.pathname])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // Safe hover with slight delay to prevent menu flickering when moving mouse
  const handleMouseEnter = (tabId: string) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = null
    }
    setActiveHoverTab(tabId)
  }

  const handleMouseLeave = () => {
    hoverTimeoutRef.current = window.setTimeout(() => {
      setActiveHoverTab(null)
    }, 150)
  }

  // Badge color helper
  const getBadgeClass = (color?: MegaMenuSubItem['badgeColor']) => {
    switch (color) {
      case 'emerald':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200'
      case 'sky':
        return 'bg-sky-50 text-sky-700 border-sky-200'
      case 'amber':
        return 'bg-amber-50 text-amber-800 border-amber-200'
      case 'purple':
        return 'bg-purple-50 text-purple-700 border-purple-200'
      case 'rose':
        return 'bg-rose-50 text-rose-700 border-rose-200'
      case 'indigo':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200'
      case 'orange':
      default:
        return 'bg-orange-50 text-orange-700 border-orange-200'
    }
  }

  // Build specifications and MegaMenu hierarchy for each role strictly based on Report 3 SRS
  const roleConfigs: Record<RoleType, RoleConfig> = useMemo(() => {
    return {
      /* ======================================================== */
      /* 1. ADMIN ROLE (Hệ thống & Quản trị viên)                */
      /* ======================================================== */
      [ROLES.ADMIN]: {
        title: 'System Admin',
        badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
        activeColor: 'text-purple-700',
        borderActive: 'border-purple-600',
        icon: ShieldAlert,
        dashboardRoute: ROUTES.ADMIN_DASHBOARD,
        tabs: [
          {
            id: 'admin-monitoring',
            label: 'Overview',
            path: ROUTES.ADMIN_DASHBOARD,
            icon: LayoutDashboard,
            featuredTip: {
              tag: 'PLATFORM GOVERNANCE',
              title: 'HELIX Operations Hub',
              description:
                'Monitor system health, OAuth/JWT role permissions, and comprehensive security audit logs.',
              actionText: 'View System KPIs',
              actionPath: ROUTES.ADMIN_DASHBOARD,
              bgGradient: 'from-purple-600 to-indigo-700',
            },
            subItems: [
              {
                title: 'System Dashboard',
                description: 'View platform KPIs, active users count, and server resources.',
                path: ROUTES.ADMIN_DASHBOARD,
                icon: BarChart3,
                badge: 'Dashboard',
                badgeColor: 'purple',
              },
              {
                title: 'Security Audit Logs',
                description: 'Lookup and audit user login history and data modifications.',
                path: ROUTES.ADMIN_AUDIT_LOGS,
                icon: ShieldCheck,
                badge: 'Security',
                badgeColor: 'sky',
              },
              {
                title: 'System Announcements',
                description: 'Broadcast urgent alerts and scheduled announcements to all users.',
                path: '#announcements',
                icon: Bell,
                badge: 'Broadcast',
                badgeColor: 'amber',
              },
              {
                title: 'Integration Health Check',
                description: 'Monitor connectivity for PostgreSQL, Email SMTP, and Google SSO.',
                path: '#system-health',
                icon: Activity,
                badge: 'Live',
                badgeColor: 'emerald',
              },
            ],
          },
          {
            id: 'admin-users',
            label: 'Users',
            path: ROUTES.ADMIN_USERS,
            icon: Users,
            featuredTip: {
              tag: 'IDENTITY MANAGEMENT',
              title: 'Permissions & Role Governance',
              description:
                'Ensure only authorized users have access to the Hope School educational system.',
              actionText: 'Manage Users',
              actionPath: ROUTES.ADMIN_USERS,
              bgGradient: 'from-indigo-600 to-blue-700',
            },
            subItems: [
              {
                title: 'User Directory',
                description: 'Search, filter by role (Mentor, Coordinator, Student), and manage status.',
                path: ROUTES.ADMIN_USERS,
                icon: Users,
                badge: 'All Roles',
                badgeColor: 'sky',
              },
              {
                title: 'Create Account',
                description: 'Initialize a single account for new Mentors or Coordinators.',
                path: ROUTES.ADMIN_USERS,
                icon: UserPlus,
                badge: 'New',
                badgeColor: 'emerald',
              },
              {
                title: 'Bulk CSV Import',
                description: 'Download CSV templates and batch import users with automated validation.',
                path: '#users-import',
                icon: FileSpreadsheet,
                badge: 'CSV Bulk',
                badgeColor: 'purple',
              },
              {
                title: 'Admin Password Reset',
                description: 'Generate secure password reset links and deliver to users.',
                path: '#users-reset-password',
                icon: KeyRound,
                badge: 'Support',
                badgeColor: 'amber',
              },
            ],
          },
          {
            id: 'admin-settings',
            label: 'Settings',
            path: '#settings',
            icon: Settings,
            featuredTip: {
              tag: 'SYSTEM & SERVICES',
              title: 'Parameters & API Connections',
              description:
                'Customize runtime parameters, SMTP email gateway, and role authorization.',
              actionText: 'Test Email SMTP',
              actionPath: '#smtp-settings',
              bgGradient: 'from-slate-800 to-purple-900',
            },
            subItems: [
              {
                title: 'System Parameters',
                description: 'Configure academic years, term durations, and upload file size limits.',
                path: '#general-settings',
                icon: SlidersHorizontal,
                badge: 'Core',
                badgeColor: 'sky',
              },
              {
                title: 'Email Configuration (SMTP)',
                description: 'Set up automated email server and test outgoing email deliverability.',
                path: '#smtp-settings',
                icon: Mail,
                badge: 'SMTP',
                badgeColor: 'emerald',
              },
              {
                title: 'Security & Sessions',
                description: 'Configure JWT Access Token lifetime and Refresh Token rotation policies.',
                path: '#security-tokens',
                icon: Lock,
                badge: 'Security',
                badgeColor: 'rose',
              },
            ],
          },

        ],
      },

      /* ======================================================== */
      /* 2. COORDINATOR ROLE (Điều phối viên đào tạo)             */
      /* ======================================================== */
      [ROLES.COORDINATOR]: {
        title: 'Coordinator Workspace',
        badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
        activeColor: 'text-sky-700',
        borderActive: 'border-sky-600',
        icon: Users,
        dashboardRoute: ROUTES.COORDINATOR_DASHBOARD,
        tabs: [
          {
            id: 'coord-programs',
            label: 'Chương trình',
            path: ROUTES.COORDINATOR_DASHBOARD,
            icon: Layers,
            featuredTip: {
              tag: 'CHƯƠNG TRÌNH ĐÀO TẠO',
              title: 'Cấu trúc Khung học tập',
              description:
                'Quản lý các chương trình tiếng Anh chuyên biệt cho từng khối học sinh trường Hy Vọng.',
              actionText: 'Xem tổng thể chương trình',
              actionPath: ROUTES.COORDINATOR_DASHBOARD,
              bgGradient: 'from-sky-600 to-blue-700',
            },
            subItems: [
              {
                title: 'Chương trình đào tạo (Programs)',
                description: 'Quản lý danh sách chương trình, tiến độ và trạng thái lưu trữ các khóa học.',
                path: ROUTES.COORDINATOR_PROGRAMS,
                icon: Layers,
                badge: 'Active',
                badgeColor: 'sky',
              },
              {
                title: 'Danh mục khóa học (Courses)',
                description: 'Thiết lập môn học, mục tiêu đầu ra và cấu trúc học phần chi tiết.',
                path: ROUTES.COORDINATOR_COURSES,
                icon: BookOpen,
              },
              {
                title: 'Tạo khóa học mới',
                description: 'Soạn thảo giáo trình, chuẩn kỹ năng Nghe - Nói - Đọc - Viết.',
                path: ROUTES.COORDINATOR_COURSES,
                icon: PlusCircle,
                badge: 'Mới',
                badgeColor: 'emerald',
              },
            ],
          },
          {
            id: 'coord-classes',
            label: 'Lớp học',
            path: ROUTES.COORDINATOR_CLASSES,
            icon: Calendar,
            featuredTip: {
              tag: 'LỊCH BIỂU & GIÁM SÁT',
              title: 'AI Đo lường Sức khỏe Lớp',
              description:
                'Hệ thống tự động chấm điểm chuyên cần, tương tác và cảnh báo lớp học đang gặp khó khăn.',
              actionText: 'Xem cảnh báo lớp',
              actionPath: '#class-health',
              bgGradient: 'from-blue-600 to-indigo-700',
            },
            subItems: [
              {
                title: 'Quản lý lớp học (Classes)',
                description: 'Danh sách các lớp học, chỉ định Mentor phụ trách và theo dõi sĩ số.',
                path: ROUTES.COORDINATOR_CLASSES,
                icon: School,
              },
              {
                title: 'Quản lý buổi học',
                description: 'Tạo buổi học, phân công Mentor, cập nhật lịch và hủy từng buổi học.',
                path: ROUTES.COORDINATOR_SESSIONS,
                icon: CalendarPlus,
                badge: 'Lịch học',
                badgeColor: 'sky',
              },
              {
                title: 'Sức khỏe lớp học (Class Health)',
                description: 'AI đo lường điểm chuyên cần, tương tác và cảnh báo lớp học sút giảm.',
                path: '#class-health',
                icon: BrainCircuit,
                badge: 'AI Health',
                badgeColor: 'emerald',
              },
              {
                title: 'Lịch học tổng thể (Program Calendar)',
                description: 'Xem toàn cảnh lịch học của tất cả các lớp theo dạng lịch biểu trực quan.',
                path: '#calendar-overview',
                icon: CalendarRange,
              },
            ],
          },
          {
            id: 'coord-enrollment',
            label: 'Tuyển sinh',
            path: '#enrollment',
            icon: UserCheck,
            featuredTip: {
              tag: 'TIẾP NHẬN HỌC VIÊN',
              title: 'Liên kết Trường Hy Vọng',
              description:
                'Phê duyệt danh sách học sinh từ trường gửi sang và tự động phân vào các lớp học phù hợp.',
              actionText: 'Duyệt danh sách đợt mới',
              actionPath: '#school-submissions',
              bgGradient: 'from-indigo-600 to-sky-700',
            },
            subItems: [
              {
                title: 'Danh sách nhập học (Enrollments)',
                description: 'Quản lý học viên từng lớp, chuyển lớp, bảo lưu và điều chỉnh trạng thái.',
                path: '#enrollments-list',
                icon: Users,
              },
              {
                title: 'Ghi danh hàng loạt qua CSV',
                description: 'Đưa học viên vào lớp hàng loạt bằng file Excel/CSV chỉ trong 1 thao tác.',
                path: '#bulk-enroll',
                icon: FileSpreadsheet,
                badge: 'CSV',
                badgeColor: 'purple',
              },
              {
                title: 'Duyệt danh sách từ Hope School',
                description: 'Tiếp nhận, kiểm tra và phê duyệt danh sách học sinh do trường Hy Vọng gửi sang.',
                path: '#school-submissions',
                icon: ClipboardCheck,
                badge: 'Cần duyệt',
                badgeColor: 'amber',
              },
              {
                title: 'Ngân hàng đề Placement',
                description: 'Tạo đề kiểm tra đầu vào, thêm câu hỏi và xuất bản cho học viên.',
                path: '/coordinator/assessments',
                icon: ClipboardList,
                badge: 'Mới',
                badgeColor: 'sky',
              },
              {
                title: 'Kết quả Placement & Xếp lớp',
                description: 'Tra cứu điểm placement theo học viên để gợi ý lớp học phù hợp.',
                path: '/coordinator/assessments/results',
                icon: Award,
              },
            ],
          },
          {
            id: 'coord-reports',
            label: 'Báo cáo',
            path: '#reports',
            icon: FileText,
            subItems: [
              {
                title: 'Báo cáo chuyên cần',
                description: 'Thống kê tỷ lệ đi học, số buổi nghỉ có phép/không phép, xuất file Excel.',
                path: '#attendance-reports',
                icon: ClipboardList,
                badge: 'Xuất Excel',
                badgeColor: 'emerald',
              },
              {
                title: 'Báo cáo tiến độ học tập',
                description: 'Theo dõi điểm số và mức độ hoàn thành bài tập của học sinh toàn khóa.',
                path: '#progress-reports',
                icon: TrendingUp,
              },
              {
                title: 'Cảnh báo học sinh nguy cơ',
                description: 'AI phát hiện sớm học sinh có nguy cơ sa sút học lực hoặc bỏ học.',
                path: '#at-risk-alerts',
                icon: AlertTriangle,
                badge: 'AI At-Risk',
                badgeColor: 'rose',
              },
              {
                title: 'Thông báo chương trình',
                description: 'Soạn và gửi thông báo chung cho Mentor và học sinh theo từng chương trình.',
                path: '#program-announcements',
                icon: Megaphone,
              },
            ],
          },
        ],
      },

      /* ======================================================== */
      /* 3. MENTOR ROLE (Giảng viên / Người hướng dẫn)           */
      /* ======================================================== */
      [ROLES.MENTOR]: {
        title: 'Mentor Portal',
        badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        activeColor: 'text-emerald-700',
        borderActive: 'border-emerald-600',
        icon: Sparkles,
        dashboardRoute: ROUTES.MENTOR_DASHBOARD,
        tabs: [
          {
            id: 'mentor-teaching',
            label: 'Giảng dạy',
            path: ROUTES.MENTOR_DASHBOARD,
            icon: BookOpen,
            featuredTip: {
              tag: 'GIẢNG VIÊN ĐỒNG HÀNH',
              title: 'Lớp học Hy Vọng hôm nay',
              description:
                'Truy cập nhanh danh sách học sinh, lịch dạy trực tuyến và tài liệu chuẩn bị bài học.',
              actionText: 'Vào bàn làm việc',
              actionPath: ROUTES.MENTOR_DASHBOARD,
              bgGradient: 'from-emerald-600 to-teal-700',
            },
            subItems: [
              {
                title: 'Bàn làm việc hôm nay',
                description: 'Lịch dạy trong ngày, nhiệm vụ cần làm, hàng đợi chấm bài và thống kê nhanh.',
                path: ROUTES.MENTOR_DASHBOARD,
                icon: LayoutDashboard,
                badge: 'Hôm nay',
                badgeColor: 'emerald',
              },
              {
                title: 'Lớp học phụ trách',
                description: 'Chi tiết các lớp đang được phân công giảng dạy và hồ sơ học viên trong lớp.',
                path: '#mentor-classes',
                icon: School,
              },
              {
                title: 'Lịch giảng dạy cá nhân',
                description: 'Lịch các buổi dạy trực tuyến, hạn nộp bài tập của học sinh.',
                path: '#mentor-calendar',
                icon: CalendarDays,
              },
            ],
          },
          {
            id: 'mentor-sessions',
            label: 'Buổi học',
            path: ROUTES.MENTOR_SESSIONS,
            icon: CheckCircle2,
            featuredTip: {
              tag: 'BUỔI HỌC TRỰC TUYẾN',
              title: 'Điểm danh & Lưu trữ tư liệu',
              description:
                'Điểm danh học sinh ngay trong buổi học và đăng tải video recording để các em ôn tập.',
              actionText: 'Điểm danh buổi học',
              actionPath: ROUTES.MENTOR_SESSIONS,
              bgGradient: 'from-teal-600 to-emerald-800',
            },
            subItems: [
              {
                title: 'Chi tiết buổi học',
                description: 'Cập nhật link phòng học online, link video ghi hình và ghi chú sau buổi.',
                path: ROUTES.MENTOR_SESSIONS,
                icon: Video,
              },
              {
                title: 'Điểm danh lớp học',
                description: 'Điểm danh trực tiếp trong buổi học: Có mặt / Đi muộn / Vắng có phép.',
                path: ROUTES.MENTOR_SESSIONS,
                icon: CheckCircle2,
                badge: 'Trực tiếp',
                badgeColor: 'emerald',
              },
              {
                title: 'Kho tài liệu bài giảng',
                description: 'Đăng tải slide, tài liệu đọc trước và bài tập củng cố sau buổi học.',
                path: ROUTES.MENTOR_SESSIONS,
                icon: FolderArchive,
              },
            ],
          },
          {
            id: 'mentor-grading',
            label: 'Chấm điểm',
            path: ROUTES.MENTOR_ASSIGNMENTS,
            icon: Award,
            featuredTip: {
              tag: 'CHẤM ĐIỂM THÔNG MINH',
              title: 'AI Hỗ trợ phân tích lỗi',
              description:
                'Hệ thống AI tự động phát hiện lỗi phát âm, ngữ pháp lặp lại và gợi ý điểm số tham khảo.',
              actionText: 'Vào hàng đợi chấm bài',
              actionPath: ROUTES.MENTOR_ASSIGNMENTS,
              bgGradient: 'from-emerald-700 to-indigo-800',
            },
            subItems: [
              {
                title: 'Quản lý bài tập',
                description: 'Tạo bài tập mới, đặt hạn nộp bài (Deadline) và xuất bản bài tập cho học viên.',
                path: ROUTES.MENTOR_ASSIGNMENTS,
                icon: FileText,
              },
              {
                title: 'Hàng đợi chấm bài',
                description: 'Danh sách bài nộp của học sinh, nhập điểm và gửi phản hồi chi tiết.',
                path: ROUTES.MENTOR_ASSIGNMENTS,
                icon: ClipboardCheck,
                badge: 'Cần chấm',
                badgeColor: 'amber',
              },
              {
                title: 'Chấm điểm gợi ý bằng AI',
                description: 'AI hỗ trợ phân tích bài làm, phát hiện lỗi lặp lại và gợi ý điểm/nhận xét.',
                path: '#ai-grading',
                icon: Sparkles,
                badge: 'AI Suggest',
                badgeColor: 'purple',
              },
            ],
          },
          {
            id: 'mentor-support',
            label: 'Hỗ trợ',
            path: '#support',
            icon: Users,
            subItems: [
              {
                title: 'Hồ sơ học tập học viên',
                description: 'Xem lịch sử chuyên cần, biểu đồ điểm số và sự tiến bộ của từng em.',
                path: '#student-profiles',
                icon: UserCheck,
              },
              {
                title: 'Giám sát học sinh cần hỗ trợ',
                description: 'Danh sách học sinh bị cảnh báo vàng/đỏ cần phụ đạo thêm.',
                path: '#at-risk-monitor',
                icon: AlertTriangle,
                badge: 'Cần chú ý',
                badgeColor: 'rose',
              },
              {
                title: 'Nhật ký đồng hành (Mentoring Log)',
                description: 'Ghi lại nội dung các buổi trò chuyện, hướng dẫn 1-1 với học sinh.',
                path: '#mentoring-logs',
                icon: BookMarked,
              },
            ],
          },
        ],
      },

      /* ======================================================== */
      /* 4. STUDENT ROLE (Học viên trường Hy Vọng)                */
      /* ======================================================== */
      [ROLES.STUDENT]: {
        title: 'Student Portal',
        badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
        activeColor: 'text-amber-700',
        borderActive: 'border-amber-500',
        icon: GraduationCap,
        dashboardRoute: ROUTES.STUDENT_DASHBOARD,
        tabs: [
          {
            id: 'student-learning',
            label: 'Góc học tập',
            path: ROUTES.STUDENT_DASHBOARD,
            icon: GraduationCap,
            featuredTip: {
              tag: 'HỌC VIÊN HY VỌNG',
              title: 'Cùng HELIX tiến bộ mỗi ngày',
              description:
                'Tham gia lớp học trực tuyến, hoàn thành nhiệm vụ và nhận huy hiệu khen thưởng.',
              actionText: 'Vào góc học tập',
              actionPath: ROUTES.STUDENT_DASHBOARD,
              bgGradient: 'from-amber-500 to-orange-600',
            },
            subItems: [
              {
                title: 'Bảng điều khiển học tập',
                description: 'Tổng quan khóa học đang theo dõi, nhiệm vụ cần hoàn thành trong tuần.',
                path: ROUTES.STUDENT_DASHBOARD,
                icon: LayoutDashboard,
                badge: 'Tổng quan',
                badgeColor: 'amber',
              },
              {
                title: 'Khóa học của tôi',
                description: 'Danh sách các môn học tiếng Anh đang tham gia, giáo trình và đề cương.',
                path: '/student/courses',
                icon: BookOpen,
              },
              {
                title: 'Thời khóa biểu & Lịch học',
                description: 'Xem lịch các buổi học trực tuyến hàng tuần và hạn chót nộp bài tập.',
                path: '/student/sessions',
                icon: Calendar,
              },
              {
                title: 'Bài kiểm tra đầu vào',
                description: 'Làm bài placement để được gợi ý lớp học phù hợp với trình độ.',
                path: '/student/placement',
                icon: ClipboardList,
                badge: 'Mới',
                badgeColor: 'sky',
              },
            ],
          },
          {
            id: 'student-sessions',
            label: 'Lớp học',
            path: '/student/sessions',
            icon: Video,
            featuredTip: {
              tag: 'PHÒNG HỌC ONLINE',
              title: 'Kết nối cùng Mentor',
              description:
                'Vào lớp học đúng giờ, tải trước tài liệu để chuẩn bị phát biểu tích cực nhé!',
              actionText: 'Vào phòng học online',
              actionPath: '/student/sessions',
              bgGradient: 'from-orange-500 to-amber-700',
            },
            subItems: [
              {
                title: 'Phòng học trực tuyến',
                description: 'Tham gia buổi học trực tuyến (Google Meet/Zoom) chỉ với 1 cú nhấp chuột.',
                path: '/student/sessions',
                icon: Video,
                badge: 'Vào học',
                badgeColor: 'emerald',
              },
              {
                title: 'Tài liệu & Bài giảng',
                description: 'Tải slide bài giảng, bài đọc chuẩn bị trước và xem lại video bài học.',
                path: '/student/sessions',
                icon: DownloadCloud,
              },
            ],
          },
          {
            id: 'student-assignments',
            label: 'Bài tập',
            path: '/student/assignments',
            icon: ListTodo,
            subItems: [
              {
                title: 'Danh sách bài tập',
                description: 'Bài tập cần nộp, bài đang làm dở và bài tập đã hoàn thành.',
                path: '/student/assignments',
                icon: ListTodo,
                badge: 'Nhiệm vụ',
                badgeColor: 'orange',
              },
              {
                title: 'Nộp bài tập',
                description: 'Nộp file bài làm hoặc trả lời bài tập trực tiếp trên nền tảng.',
                path: '/student/assignments',
                icon: UploadCloud,
              },
              {
                title: 'Điểm số & Nhận xét',
                description: 'Xem điểm số chi tiết, lời khuyên và góp ý từ giảng viên phụ trách.',
                path: '/student/grades',
                icon: Award,
                badge: 'Kết quả',
                badgeColor: 'sky',
              },
            ],
          },
          {
            id: 'student-ai',
            label: 'Luyện AI',
            path: '/student/progress',
            icon: Sparkles,
            featuredTip: {
              tag: 'AI SPEAKING COMPANION',
              title: 'Luyện phản xạ tiếng Anh',
              description:
                'Thực hành giao tiếp không áp lực, AI sửa lỗi phát âm và động viên bạn mỗi ngày.',
              actionText: 'Xem tiến trình rèn luyện',
              actionPath: '/student/progress',
              bgGradient: 'from-amber-600 to-purple-700',
            },
            subItems: [
              {
                title: 'Luyện nói cùng AI Coach',
                description: 'Phòng luyện phát âm và đàm thoại tiếng Anh tương tác với AI thông minh.',
                path: '/student/dashboard',
                icon: Headphones,
                badge: 'AI Voice',
                badgeColor: 'purple',
              },
              {
                title: 'Gợi ý học tập cá nhân',
                description: 'Bài luyện tập và tài liệu bổ trợ được AI chọn riêng theo năng lực của bạn.',
                path: '/student/courses',
                icon: Sparkles,
                badge: 'Gợi ý AI',
                badgeColor: 'amber',
              },
              {
                title: 'Tiến trình nâng cao năng lực',
                description: 'Biểu đồ phát triển các kỹ năng Nghe, Nói, Đọc, Viết và điểm trung bình.',
                path: '/student/progress',
                icon: TrendingUp,
                badge: 'Tiến độ',
                badgeColor: 'emerald',
              },
            ],
          },
        ],
      },

      /* ======================================================== */
      /* 5. HOPE SCHOOL ROLE (Đại diện Trường Hy Vọng)           */
      /* ======================================================== */
      [ROLES.HOPE_SCHOOL]: {
        title: 'Hope School Portal',
        badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        activeColor: 'text-indigo-700',
        borderActive: 'border-indigo-600',
        icon: School,
        dashboardRoute: ROUTES.HOPE_SCHOOL_DASHBOARD,
        tabs: [
          {
            id: 'school-overview',
            label: 'Tổng quan',
            path: ROUTES.HOPE_SCHOOL_DASHBOARD,
            icon: School,
            featuredTip: {
              tag: 'ĐẠI DIỆN TRƯỜNG HY VỌNG',
              title: 'Đồng hành cùng học sinh',
              description:
                'Nắm bắt tổng quan mức độ chuyên cần, tiến độ các lớp học và kết quả rèn luyện của các em.',
              actionText: 'Xem tổng quan trường',
              actionPath: ROUTES.HOPE_SCHOOL_DASHBOARD,
              bgGradient: 'from-indigo-600 to-purple-700',
            },
            subItems: [
              {
                title: 'Bảng điều khiển nhà trường',
                description: 'Thống kê số lượng học sinh đang tham gia, tỷ lệ chuyên cần chung.',
                path: ROUTES.HOPE_SCHOOL_DASHBOARD,
                icon: LayoutDashboard,
                badge: 'Báo cáo',
                badgeColor: 'indigo',
              },
              {
                title: 'Theo dõi lớp học',
                description: 'Xem danh sách các lớp học có học sinh trường Hy Vọng đang theo học.',
                path: '#classes-progress',
                icon: BookOpen,
              },
            ],
          },
          {
            id: 'school-admissions',
            label: 'Danh sách',
            path: '#admissions',
            icon: UserPlus,
            featuredTip: {
              tag: 'QUẢN LÝ DANH SÁCH',
              title: 'Đăng ký học viên đợt mới',
              description:
                'Tải lên file danh sách học sinh theo đợt để gửi ban điều phối HELIX sắp xếp lớp.',
              actionText: 'Tải lên danh sách học sinh',
              actionPath: '#import-student-list',
              bgGradient: 'from-purple-600 to-indigo-800',
            },
            subItems: [
              {
                title: 'Nhập danh sách học sinh mới',
                description: 'Upload file Excel danh sách các em đăng ký đợt mới để gửi điều phối viên.',
                path: '#import-student-list',
                icon: UploadCloud,
                badge: 'Excel Import',
                badgeColor: 'emerald',
              },
              {
                title: 'Quản lý đợt danh sách',
                description: 'Theo dõi tình trạng các đợt danh sách: Bản nháp, Chờ duyệt, Đã duyệt.',
                path: '#my-student-lists',
                icon: ListFilter,
              },
              {
                title: 'Điều chỉnh danh sách trả về',
                description: 'Cập nhật lại thông tin khi điều phối viên có phản hồi cần chỉnh sửa.',
                path: '#revise-student-list',
                icon: FileEdit,
                badge: 'Cần sửa',
                badgeColor: 'amber',
              },
            ],
          },
          {
            id: 'school-reports',
            label: 'Báo cáo',
            path: '#school-reports',
            icon: FileSpreadsheet,
            subItems: [
              {
                title: 'Tải báo cáo tiến độ học sinh',
                description: 'Tải báo cáo tóm tắt kết quả học tập định kỳ gửi Ban giám hiệu nhà trường.',
                path: '#download-progress',
                icon: DownloadCloud,
                badge: 'Xuất file',
                badgeColor: 'sky',
              },
              {
                title: 'Báo cáo chuyên cần định kỳ',
                description: 'Báo cáo chi tiết số buổi tham gia và mức độ chuyên cần của từng em.',
                path: '#school-attendance-report',
                icon: CalendarCheck,
              },
            ],
          },
        ],
      },
    }
  }, [])

  const currentConfig = roleConfigs[activeRole] || roleConfigs[ROLES.ADMIN]
  const RoleIcon = currentConfig.icon

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-xs"
    >
      {/* Top Banner Accent Line (TopCV Style) */}
      <div className="h-1 w-full bg-gradient-to-r from-orange-500 via-amber-500 to-sky-500" />

      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* ======================================================= */}
          {/* LEFT: LOGO & CURRENT ROLE BADGE                         */}
          {/* ======================================================= */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Logo */}
            <Link to={currentConfig.dashboardRoute} className="flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center text-white font-black text-lg shadow-sm group-hover:scale-105 transition-transform">
                H
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-black tracking-tight text-slate-900 leading-none">
                    HELIX
                  </span>
                  <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-orange-100 text-orange-700">
                    HOPE
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-slate-400 tracking-wider">
                  LEARNING SYSTEM
                </span>
              </div>
            </Link>

            <span className="h-5 w-px bg-slate-200 hidden sm:block" />

            {/* Current Active Role Badge (Hidden on mobile phones to prevent crowding the top bar, displayed inside mobile menu drawer) */}
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${currentConfig.badgeBg}`}
            >
              <RoleIcon className="w-3.5 h-3.5" />
              <span>{currentConfig.title}</span>
            </div>
          </div>

          {/* ======================================================= */}
          {/* CENTER: TOPCV-STYLE MEGA MENU TABS (Desktop)            */}
          {/* ======================================================= */}
          <nav className="hidden lg:flex items-center gap-1 h-full">
            {currentConfig.tabs.map((tab) => {
              const isTabHovered = activeHoverTab === tab.id
              const TabIcon = tab.icon

              return (
                <div
                  key={tab.id}
                  className="relative h-full flex items-center"
                  onMouseEnter={() => handleMouseEnter(tab.id)}
                  onMouseLeave={handleMouseLeave}
                >
                  {/* Top-Level Tab Button */}
                  <button
                    type="button"
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${isTabHovered
                        ? `${currentConfig.activeColor} bg-slate-100/80`
                        : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                  >
                    <TabIcon className="w-4 h-4 opacity-75 shrink-0" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${isTabHovered ? 'rotate-180 text-orange-500' : ''
                        }`}
                    />
                  </button>

                  {/* Mega Menu Dropdown Card (TopCV Style) */}
                  {isTabHovered && (
                    <div
                      className="absolute top-[calc(100%-4px)] left-1/2 -translate-x-1/2 w-[680px] bg-white rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.14)] border border-slate-200/90 p-5 z-50 animate-in fade-in slide-in-from-top-2 duration-200"
                      onMouseEnter={() => handleMouseEnter(tab.id)}
                      onMouseLeave={handleMouseLeave}
                    >
                      {/* Dropdown Layout: 2 Columns of Sub-items + 1 Featured Spotlight Card */}
                      <div className="grid grid-cols-12 gap-5">
                        {/* Sub-items List (Left side - 8 cols) */}
                        <div className="col-span-8 space-y-1.5">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                              Chức năng chi tiết ({tab.subItems.length})
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-1">
                            {tab.subItems.map((subItem) => {
                              const SubIcon = subItem.icon
                              return (
                                <Link
                                  key={subItem.title}
                                  to={subItem.path}
                                  className="p-2.5 rounded-xl hover:bg-slate-50 transition-all flex items-start gap-3 group/item border border-transparent hover:border-slate-200/60"
                                >
                                  {/* Sub-item Icon Box */}
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover/item:bg-orange-50 group-hover/item:text-orange-600 text-slate-600 flex items-center justify-center shrink-0 transition-colors mt-0.5">
                                    <SubIcon className="w-4 h-4" />
                                  </div>

                                  {/* Sub-item Content */}
                                  <div className="flex-1 min-w-0 text-left">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-slate-800 group-hover/item:text-orange-600 transition-colors truncate">
                                        {subItem.title}
                                      </span>
                                      {subItem.badge && (
                                        <span
                                          className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border shrink-0 ${getBadgeClass(
                                            subItem.badgeColor
                                          )}`}
                                        >
                                          {subItem.badge}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 leading-snug line-clamp-2 mt-0.5">
                                      {subItem.description}
                                    </p>
                                  </div>

                                  {/* Hover Arrow */}
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover/item:text-orange-500 group-hover/item:translate-x-0.5 transition-all shrink-0 mt-2 opacity-0 group-hover/item:opacity-100" />
                                </Link>
                              )
                            })}
                          </div>
                        </div>

                        {/* Featured Spotlight Card (Right side - 4 cols, exactly like TopCV) */}
                        <div className="col-span-4 flex flex-col">
                          {tab.featuredTip ? (
                            <div
                              className={`h-full rounded-xl bg-gradient-to-br ${tab.featuredTip.bgGradient || 'from-orange-500 to-amber-600'
                                } p-4 text-white flex flex-col justify-between shadow-sm relative overflow-hidden`}
                            >
                              <div className="relative z-10 space-y-2">
                                <span className="inline-block text-[9px] font-black uppercase tracking-wider bg-white/20 backdrop-blur-sm px-2 py-0.5 rounded-full text-white">
                                  {tab.featuredTip.tag}
                                </span>
                                <h4 className="text-xs font-black leading-tight text-white">
                                  {tab.featuredTip.title}
                                </h4>
                                <p className="text-[11px] text-white/85 leading-relaxed">
                                  {tab.featuredTip.description}
                                </p>
                              </div>

                              {tab.featuredTip.actionText && (
                                <Link
                                  to={tab.featuredTip.actionPath || '#'}
                                  className="relative z-10 mt-3 inline-flex items-center gap-1 text-[11px] font-bold bg-white text-slate-900 px-3 py-1.5 rounded-lg shadow-sm hover:bg-orange-50 transition-colors self-start"
                                >
                                  <span>{tab.featuredTip.actionText}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </Link>
                              )}

                              {/* Decorative Circle */}
                              <div className="absolute -bottom-6 -right-6 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none" />
                            </div>
                          ) : (
                            <div className="h-full rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 flex flex-col justify-between text-left">
                              <div>
                                <span className="text-[10px] font-bold text-orange-600 uppercase">
                                  HELIX Capstone
                                </span>
                                <h4 className="text-xs font-bold text-slate-800 mt-1">
                                  Hope School English Platform
                                </h4>
                                <p className="text-[11px] text-slate-500 mt-1.5">
                                  Hệ thống học tiếng Anh cá nhân hóa ứng dụng AI cho học sinh trường Hy Vọng.
                                </p>
                              </div>
                              <div className="pt-3 border-t border-slate-200/80 text-[10px] text-slate-400 font-mono">
                                Report 3 · SRS Compliant
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </nav>

          {/* ======================================================= */}
          {/* RIGHT: NOTIFICATIONS & USER PROFILE                     */}
          {/* ======================================================= */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Notification Bell with Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((prev) => !prev)}
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors relative cursor-pointer"
                title="Thông báo hệ thống"
              >
                <Bell className="w-4 h-4" />
                <span className="w-2 h-2 bg-orange-500 rounded-full absolute top-1.5 right-1.5 animate-pulse" />
              </button>

              {/* Notification Popover */}
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200/90 p-4 z-50 animate-in fade-in zoom-in-95 duration-150 text-left">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900">Thông báo mới</span>
                    <span className="text-[10px] text-orange-600 font-semibold cursor-pointer">
                      Đã đọc tất cả
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">Chào mừng bạn đến HELIX</span>
                        <span className="text-[10px] text-slate-400">Vừa xong</span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        Tài khoản của bạn đã được kết nối thành công với hệ thống trường Hy Vọng.
                      </p>
                    </div>
                    <div className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">Lịch học tiếng Anh tuần này</span>
                        <span className="text-[10px] text-slate-400">Hôm nay</span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        Thời khóa biểu các lớp học đã được cập nhật trên bảng điều khiển.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="h-5 w-px bg-slate-200 hidden sm:block" />

            {/* User Profile Pill & Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowUserMenu((prev) => !prev)}
                className="flex items-center gap-2.5 p-1 sm:px-2 py-1 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer text-left"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-orange-400 to-amber-500 border border-white flex items-center justify-center font-bold text-xs text-white shadow-xs">
                  {user ? (user.firstName?.[0] || user.fullName?.[0] || 'U') : 'U'}
                </div>
                <div className="hidden md:flex flex-col">
                  <span className="text-xs font-bold text-slate-800 leading-tight">
                    {user?.fullName || (user ? `${user.lastName} ${user.firstName}`.trim() : 'Tài khoản')}
                  </span>
                  <span className="text-[10px] text-slate-400 leading-tight">
                    {user?.email || ''}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden md:block" />
              </button>

              {/* User Menu Dropdown */}
              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-2 z-50 animate-in fade-in zoom-in-95 duration-150 text-left">
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {user?.fullName || (user ? `${user.lastName} ${user.firstName}`.trim() : 'Tài khoản')}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {user?.email || ''}
                    </p>
                    <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
                      <RoleIcon className="w-3 h-3" />
                      <span>{currentConfig.title}</span>
                    </div>
                  </div>

                  <div className="py-1">
                    <Link
                      to="#profile"
                      className="px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <UserCheck className="w-4 h-4 text-slate-400" />
                      <span>Thông tin cá nhân</span>
                    </Link>
                    <Link
                      to="#settings"
                      className="px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      <span>Cài đặt tài khoản</span>
                    </Link>
                    {currentRole === ROLES.STUDENT && (
                      <Link
                        to={ROUTES.LEARNING_PROFILE}
                        className="px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                      >
                        <GraduationCap className="w-4 h-4 text-slate-400" />
                        <span>Hồ sơ học tập</span>
                      </Link>
                    )}
                  </div>

                  <div className="pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-red-500" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Menu Toggle Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              className="p-2 text-slate-600 hover:bg-slate-100 rounded-xl lg:hidden cursor-pointer"
              aria-label="Toggle mobile menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* ======================================================= */}
      {/* MOBILE DRAWER ACCORDION (TopCV Style for Phones)        */}
      {/* ======================================================= */}
      {isMobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-2 max-h-[80vh] overflow-y-auto animate-in slide-in-from-top-2 duration-150 text-left">
          {/* Mobile Current Role */}
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 mb-2">
            <span className="text-xs font-bold text-slate-700">Vai trò:</span>
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${currentConfig.badgeBg}`}
            >
              <RoleIcon className="w-3 h-3" />
              <span>{currentConfig.title}</span>
            </div>
          </div>

          {/* Accordion Tabs */}
          {currentConfig.tabs.map((tab) => {
            const isExpanded = expandedMobileTab === tab.id
            const TabIcon = tab.icon

            return (
              <div key={tab.id} className="border border-slate-200/70 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedMobileTab(isExpanded ? null : tab.id)}
                  className="w-full p-3 flex items-center justify-between text-xs font-bold text-slate-800 bg-slate-50/70 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <TabIcon className="w-4 h-4 text-orange-600" />
                    <span>{tab.label}</span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''
                      }`}
                  />
                </button>

                {isExpanded && (
                  <div className="p-2 space-y-1 bg-white divide-y divide-slate-100">
                    {tab.subItems.map((subItem) => {
                      const SubIcon = subItem.icon
                      return (
                        <Link
                          key={subItem.title}
                          to={subItem.path}
                          className="p-2 flex items-start gap-2.5 rounded-lg hover:bg-slate-50"
                        >
                          <SubIcon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-800">
                                {subItem.title}
                              </span>
                              {subItem.badge && (
                                <span className="text-[9px] font-bold px-1 rounded bg-slate-100 text-slate-600">
                                  {subItem.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                              {subItem.description}
                            </p>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </header>
  )
}
