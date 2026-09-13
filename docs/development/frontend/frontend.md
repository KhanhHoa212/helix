# Frontend Structure — HELIX

> **Phiên bản**: September 2026
> **Áp dụng cho**: `frontend/src/`

---

## 1. Mục đích

HELIX Frontend tổ chức theo mô hình **feature-based**, trong đó mỗi domain nghiệp vụ (auth, student, mentor, coordinator, admin) là một "feature" độc lập, tự chứa các page, component, hook, service và type của riêng mình.

Lợi ích:
- Dễ tìm code liên quan đến một chức năng → không cần đọc cả dự án.
- Giảm conflict khi nhiều developer cùng làm việc.
- Dễ xóa hoặc tách feature ra mà không ảnh hưởng phần còn lại.

---

## 2. Cấu Trúc Hiện Tại

```
frontend/src/
│
├── app/                        # Entry point & routing
│   ├── App.tsx                 # Root React component, providers
│   └── routes.tsx              # Toàn bộ route định nghĩa ở đây
│
├── assets/                     # Hình ảnh, icon tĩnh
│   └── login-ai-companion.jpg
│
├── components/                 # Component reusable ở NHIỀU feature
│   └── ui/                     # Design system primitives
│       ├── Button.tsx
│       ├── Card.tsx
│       ├── Input.tsx
│       └── index.ts            # Barrel export
│
├── features/                   # Tất cả business domain
│   ├── auth/                   # Authentication & authorization
│   │   ├── index.ts            # Feature entry point (docs & future exports)
│   │   ├── pages/
│   │   │   └── LoginPage.tsx   # Google SSO + Admin Console sign in
│   │   └── types/
│   │       └── index.ts        # LoginRequest, LoginResponse
│   │
│   └── student/                # Student domain (placeholder)
│       └── index.ts
│
├── layouts/                    # Layout cấp ứng dụng
│   ├── AuthLayout.tsx          # Wrapper cho các route xác thực
│   ├── DashboardLayout.tsx     # Sidebar + main content (skeleton)
│   └── MainLayout.tsx          # Header + footer (skeleton)
│
├── pages/                      # Chỉ chứa page ứng dụng TOÀN CỤC
│   └── NotFoundPage.tsx        # 404 — catch-all route
│
├── shared/                     # Tiện ích dùng chung, không thuộc feature nào
│   ├── api/
│   │   └── axiosInstance.ts    # Axios instance có JWT interceptor
│   ├── constants/
│   │   └── index.ts            # API_ENDPOINTS, ROUTES, ROLES
│   ├── types/
│   │   └── index.ts            # ApiResponse<T>, PagedResponse<T>, UserInfo
│   └── utils/
│       ├── cn.ts               # classnames + tailwind-merge helper
│       ├── date.ts             # dayjs date formatting helpers
│       └── index.ts
│
├── index.css                   # Tailwind base styles
└── main.tsx                    # React DOM entry point
```

---

## 3. Phân Biệt Feature / Page / Component

### Feature
Một nhóm chức năng thuộc cùng một **domain nghiệp vụ**.

Ví dụ: `auth`, `student`, `mentor`, `coordinator`, `admin`.

Mỗi feature **tự chứa** toàn bộ những gì liên quan đến nó:

```
features/auth/
├── pages/       — Màn hình / route
├── components/  — UI component chỉ dùng trong auth
├── hooks/       — React hooks (useAuth, useGoogleSSO...)
├── services/    — Gọi API (authService.ts)
└── types/       — TypeScript types
```

### Page
Đại diện cho **một màn hình / một route** cụ thể.
**Page phải nằm trong feature của nó**, không được để ở `src/pages/` global.

```
✅ features/auth/pages/LoginPage.tsx
✅ features/student/courses/pages/CourseListPage.tsx
❌ pages/LoginPage.tsx           ← Sai — LoginPage thuộc feature auth
```

Ngoại lệ duy nhất: Page ứng dụng **toàn cục** không thuộc feature nào (như `NotFoundPage`) có thể giữ ở `src/pages/`.

### Component
Component phục vụ **nhiều feature khác nhau** → đặt vào `components/ui/` hoặc `components/common/`.

```
✅ components/ui/Button.tsx       — Dùng khắp app
✅ components/ui/Input.tsx        — Dùng khắp app
✅ components/common/DataTable.tsx — Dùng ở nhiều page

❌ components/ui/LoginForm.tsx    — Chỉ dùng trong auth → đặt vào features/auth/components/
```

---

## 4. Quy Tắc Đặt Page Trong Feature

| Câu hỏi | Trả lời |
|---------|---------|
| Page này phục vụ feature nào? | Đặt trong `features/<feature>/pages/` |
| Page này không thuộc feature nào? | Đặt trong `src/pages/` (rất hiếm) |
| Page này có domain con không? | Tạo thêm cấp: `features/student/courses/pages/` |

---

## 5. Quy Tắc Component Global

Component được đặt vào `components/` khi đáp ứng **cả hai** điều kiện:

1. Được dùng ở **ít nhất 2 feature khác nhau**.
2. Không chứa logic nghiệp vụ — chỉ là UI primitive hoặc layout helper.

Nếu chỉ dùng trong 1 feature → đặt vào `features/<feature>/components/`.

### `components/ui/`
Design system primitives: Button, Input, Card, Badge, Modal, Spinner...

### `components/common/` (future)
Structural components dùng nhiều nơi: PageHeader, DataTable, EmptyState, ConfirmDialog...

---

## 6. Quy Tắc `shared/`

`shared/` chứa **code kỹ thuật** dùng chung, **không chứa business logic** của bất kỳ feature nào.

| Đúng chỗ | Sai chỗ |
|----------|---------|
| `shared/api/axiosInstance.ts` — HTTP client | `shared/services/studentService.ts` ← Thuộc feature |
| `shared/types/ApiResponse<T>` — Generic type | `shared/types/LoginRequest` ← Thuộc auth |
| `shared/utils/cn.ts` — CSS helper | `shared/utils/calculateGrade.ts` ← Business logic |
| `shared/constants/ROUTES` — Route paths | — |
| `shared/constants/ROLES` — Role enum | — |

---

## 7. Ví Dụ Structure Theo Role

### Auth
```
features/auth/
├── pages/
│   └── LoginPage.tsx          # Google SSO + Admin Console
├── components/                # (khi cần: GoogleSignInButton, AdminLoginForm...)
├── hooks/                     # (khi cần: useAuth, useGoogleSSO...)
├── services/                  # (khi cần: authService.ts)
├── types/
│   └── index.ts               # LoginRequest, LoginResponse
└── index.ts
```

### Student
```
features/student/
├── dashboard/
│   └── pages/StudentDashboardPage.tsx
├── courses/
│   ├── pages/
│   │   ├── CourseListPage.tsx
│   │   └── CourseDetailPage.tsx
│   ├── components/CourseCard.tsx
│   └── services/courseService.ts
├── sessions/
│   └── pages/SessionListPage.tsx
└── assignments/
    ├── pages/
    │   ├── AssignmentListPage.tsx
    │   └── AssignmentDetailPage.tsx
    └── types/index.ts
```

### Mentor
```
features/mentor/
├── dashboard/pages/MentorDashboardPage.tsx
├── classes/pages/ClassListPage.tsx
├── attendance/pages/AttendancePage.tsx
└── feedback/pages/FeedbackPage.tsx
```

### Coordinator
```
features/coordinator/
├── dashboard/pages/CoordinatorDashboardPage.tsx
├── students/pages/StudentManagementPage.tsx
├── programs/pages/ProgramListPage.tsx
└── reports/pages/ReportPage.tsx
```

### Admin
```
features/admin/
├── dashboard/pages/AdminDashboardPage.tsx
├── users/pages/UserManagementPage.tsx
├── system/pages/SystemSettingsPage.tsx
└── audit/pages/AuditLogPage.tsx
```

---

## 8. Nguyên Tắc Không Được Vi Phạm

Khi thêm feature hoặc page mới, **không được**:

1. **Tạo page mới trong `src/pages/`** — trừ page toàn cục không thuộc feature nào.
2. **Đặt business logic vào `shared/`** — `shared/` chỉ chứa code kỹ thuật.
3. **Đặt feature-specific component vào `components/ui/` hay `components/common/`** — chỉ component thực sự reusable nhiều feature mới được đặt ở đây.
4. **Tạo folder con trống để "cho đẹp structure"** — chỉ tạo khi có file/code thực tế.
5. **Import cross-feature trực tiếp** — nếu 2 feature cần dùng chung một thứ, promote nó lên `components/` hoặc `shared/`.
6. **Đặt LoginRequest/LoginResponse hay bất kỳ feature type nào vào `shared/types/`** — `shared/types/` chỉ chứa ApiResponse, PagedResponse, UserInfo và các generic type tương tự.

---

## 9. Import Path Convention

Dùng alias `@/` thay vì đường dẫn tương đối:

```ts
// ✅ Đúng
import { Button } from '@/components/ui'
import LoginPage from '@/features/auth/pages/LoginPage'
import axiosInstance from '@/shared/api/axiosInstance'

// ❌ Sai
import { Button } from '../../../components/ui'
```

Alias được cấu hình trong `tsconfig.json` và `vite.config.ts`.

---

## 10. API Enum Contract

Backend cấu hình `JsonStringEnumConverter`, vì vậy enum trong JSON và query string phải dùng tên enum dạng chuỗi.

Các rule bắt buộc:

1. TypeScript phải khai báo đúng chuỗi backend trả về, ví dụ `"Upcoming" | "Done" | "Cancelled"`.
2. UI phải so sánh enum bằng chuỗi; không so sánh với số như `status === 0`.
3. Filter và request body phải gửi tên enum dạng chuỗi; không dùng `Number(status)`.
4. Không khai báo kiểu dung hòa `number | string` hoặc thêm hàm normalize để che giấu contract sai.
5. Khi backend đổi tên hoặc thêm enum, phải cập nhật type, request và mọi nhánh hiển thị frontend trong cùng thay đổi.
