---
name: frontend
description: Quy chuẩn phát triển Frontend React 19, TypeScript, Tailwind CSS, TanStack Query theo kiến trúc Feature-Based cho dự án HELIX.
---

# HELIX Frontend Development Skill & Conventions

Tài liệu này quy định các chuẩn mực coding, quy ước kiến trúc và quy trình phát triển cho toàn bộ mã nguồn Frontend của dự án **HELIX** (React 19 + TypeScript + Tailwind CSS). Mọi developer và AI agent bắt buộc phải tuân thủ nghiêm ngặt.

> **Tài liệu tham chiếu cấu trúc chính**: [`docs/development/frontend/frontend.md`](file:///c:/Users/nguye/OneDrive/M%C3%A1y%20t%C3%ADnh/KhanhHoa/helix/docs/development/frontend/frontend.md). SKILL.md này không thay thế mà tập trung vào các quy tắc thực thi, coding pattern và workflow thực tế.

---

## 1. Feature-Based Architecture

Frontend được tổ chức theo mô hình **Feature-Based**, trong đó mỗi domain nghiệp vụ độc lập là một feature tự chứa:

```text
frontend/src/
├── app/                        # App entry, QueryClientProvider, BrowserRouter & Route registry
├── layouts/                    # Application-level wrappers (MainLayout, DashboardLayout, AuthLayout)
├── pages/                      # CHỈ chứa page TOÀN CỤC (NotFoundPage, UnauthorizedPage)
├── components/                 # Component dùng chung ở NHIỀU feature
│   └── ui/                     # UI Primitives: Button, Card, Input...
├── features/                   # Tách theo domain nghiệp vụ độc lập
│   ├── auth/                   # Authentication & Authorization (LoginPage, AuthContext, ProtectedRoute...)
│   ├── student/                # Student portal & dashboard
│   ├── mentor/                 # Mentor portal & dashboard
│   ├── coordinator/            # Coordinator workspace & dashboard
│   ├── hope-school/            # Hope School representative dashboard
│   └── admin/                  # System admin console
├── shared/                     # Code kỹ thuật dùng chung, KHÔNG chứa business logic
│   ├── api/                    # axiosInstance.ts
│   ├── constants/              # API_ENDPOINTS, ROUTES, ROLES
│   ├── types/                  # Generic types: ApiResponse<T>, PagedResponse<T>
│   └── utils/                  # cn.ts, date.ts
└── index.css                   # Tailwind base styles
```

---

## 2. Quy tắc đặt Page, Component, Hook, Service và Type

Mỗi feature được tổ chức theo cấu trúc tự quản:

```text
features/<feature-name>/
├── pages/             # Màn hình/Route thuộc feature (ví dụ: StudentDashboardPage.tsx)
├── components/        # UI components CHỈ dùng trong feature này
├── hooks/             # Custom hooks của feature (ví dụ: useStudentClasses.ts)
├── api/               # API call functions (ví dụ: studentApi.ts)
├── types/             # Types/Interfaces phục vụ feature (ví dụ: StudentProfile, EnrollmentForm)
└── index.ts           # Barrel export các public APIs của feature
```

### Quy tắc bất di bất dịch:
1. **Không tạo Page nghiệp vụ trong `src/pages/`**: Bắt buộc phải đặt trong `features/<feature>/pages/`. Thư mục `src/pages/` chỉ dành cho trang toàn cục (`NotFoundPage`, `UnauthorizedPage`).
2. **Không import chéo (cross-feature import)**: Feature A không được import trực tiếp file từ `features/B/`. Nếu cả 2 feature cùng cần dùng một component hay service, hãy đưa nó lên `components/ui/` hoặc `shared/`.
3. **Không tạo folder trống "cho đẹp"**: Chỉ tạo folder con (`hooks/`, `components/`) khi có file thực tế.

---

## 3. Ranh giới giữa `components/`, `shared/` và `features/`

| Vị trí | Mục đích | Điều kiện & Giới hạn |
|---|---|---|
| `features/<name>/` | Chứa toàn bộ nghiệp vụ, logic, màn hình của domain đó | Chỉ dùng trong phạm vi feature hoặc export qua `index.ts`. |
| `components/ui/` | Chứa Design System primitives (Button, Input, Card, Modal, Spinner...) | Được dùng ở **ít nhất 2 feature**. **Không chứa business logic**, không import từ bất kỳ `features/` nào. |
| `shared/` | Chứa code tiện ích kỹ thuật toàn cục | Gồm `axiosInstance.ts`, `constants`, `types` dùng chung (`ApiResponse`, `PagedResponse`), `utils` (`cn`, `date`). **Tuyệt đối không đặt code nghiệp vụ vào `shared/`**. |

---

## 4. Routing (React Router v7)

- Toàn bộ route đăng ký tập trung tại [frontend/src/app/routes.tsx]
- Luôn sử dụng hằng số từ `ROUTES` trong `@/shared/constants` thay vì hardcode string URL.
- **Phân quyền Route bằng `ProtectedRoute`**:
  ```tsx
  <Route element={<ProtectedRoute allowedRoles={[ROLES.MENTOR]} />}>
    <Route path={ROUTES.MENTOR_DASHBOARD} element={<MentorDashboardPage />} />
  </Route>
  ```
- **Điều hướng tự động**:
  - `RootRoute` (`/`): Nếu đã đăng nhập → tự động chuyển về Dashboard theo Role của user qua `getDefaultRouteForRole()`. Nếu chưa đăng nhập → hiển thị `LoginPage`.
  - Không có quyền truy cập → chuyển hướng về `ROUTES.UNAUTHORIZED`.

---

## 5. API Calling & Sử dụng Axios

- **Luôn sử dụng singleton [axiosInstance]
  - `baseURL: '/api'`: Được Vite proxy tự động chuyển tiếp sang Backend (`http://localhost:5250`).
  - `withCredentials: true`: Tự động gửi và nhận HttpOnly Cookie chứa Refresh Token.
  - Request Interceptor: Tự động gán Access Token từ in-memory storage vào header `Authorization: Bearer <token>`.
  - Response Interceptor: Khi gặp lỗi `401 Unauthorized`, tự động gọi âm thầm endpoint `/api/auth/refresh` bằng cookie, cập nhật token mới vào bộ nhớ và retry request gốc trong queue.
- **Cách viết API functions**:
  - Đặt trong `features/<feature>/api/<feature>Api.ts`.
  - Trả về Promise của Axios response:
  ```ts
  import axiosInstance from '@/shared/api/axiosInstance'
  import type { ApiResponse, PagedResponse } from '@/shared/types'
  import type { StudentDto } from '../types'

  export const studentApi = {
    getStudents: async (page = 1, pageSize = 20) => {
      const res = await axiosInstance.get<PagedResponse<StudentDto>>('/students', {
        params: { pageNumber: page, pageSize },
      })
      return res.data
    },
  }
  ```

---

## 6. TypeScript & Type Convention

- **Path Alias**: Luôn dùng `@/...` trỏ vào `src/` (đã cấu hình trong `tsconfig.json` và `vite.config.ts`), cấm dùng relative path dài `../../..`.
- **Naming**:
  - Interfaces / Types: Dùng `PascalCase` (`AuthUser`, `LoginRequest`, `StudentDto`).
  - Props của component: `<ComponentName>Props` (`ButtonProps`, `InputProps`).
- **Generic Responses**:
  - Single object: `ApiResponse<T>`
  - Danh sách phân trang: `PagedResponse<T>` (`items`, `pageNumber`, `pageSize`, `totalCount`, `totalPages`, `hasPreviousPage`, `hasNextPage`).
- **Strict Typing**: Tránh dùng `any`. Sử dụng `unknown` có type guard khi bắt error trong khối `catch`.

---

## 7. State Management

- **Server State**:
  - Sử dụng **TanStack Query (`@tanstack/react-query`)**.
  - `QueryClient` đã cấu hình toàn cục trong `App.tsx` (`retry: 1`, `refetchOnWindowFocus: false`).
  - Dùng `useQuery` để fetch và cache dữ liệu API.
  - Dùng `useMutation` để tạo/sửa/xóa và tự động invalidate cache bằng `queryClient.invalidateQueries(...)`.
- **Global Application State**:
  - Sử dụng **React Context** cho các state dùng khắp app như [AuthContext](quản lý `user`, `role`, `isAuthenticated`, `isLoading`, `loginWithGoogle`, `logout`).
- **Local Component State**:
  - Sử dụng `useState`, `useReducer` cho các tương tác UI nội bộ (bật/tắt dropdown, modal, tab, filter tạm).
- **Không tự cài thêm** các thư viện state management khác (Redux, Zustand) nếu chưa có yêu cầu rõ ràng.

---

## 8. Form & Validation

- Sử dụng **React Hook Form (`react-hook-form`)** kết hợp schema validation với **Zod (`zod`, `@hookform/resolvers/zod`)**.
- Các UI components nhập liệu như [Input.tsx]đã được cấu hình `forwardRef` để tương thích hoàn hảo với `register` của React Hook Form.
- Mẫu chuẩn:
  ```tsx
  import { useForm } from 'react-hook-form'
  import { zodResolver } from '@hookform/resolvers/zod'
  import { z } from 'zod'
  import { Button, Input } from '@/components/ui'

  const formSchema = z.object({
    title: z.string().min(1, 'Tiêu đề không được để trống'),
    maxScore: z.number().min(0).max(100),
  })

  type FormData = z.infer<typeof formSchema>

  export function AssignmentForm() {
    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
      resolver: zodResolver(formSchema),
    })

    const onSubmit = async (data: FormData) => { /* call API */ }

    return (
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input label="Tiêu đề bài tập" error={errors.title?.message} {...register('title')} />
        <Button type="submit" isLoading={isSubmitting}>Lưu bài tập</Button>
      </form>
    )
  }
  ```

---

## 9. UI & Tailwind CSS Convention

- **Tailwind CSS 100%**: Không viết CSS rời rạc, inline style hay SCSS.
- **Tiện ích gộp class `cn()`**: Bắt buộc dùng hàm `cn()` từ `@/shared/utils` (`clsx` + `tailwind-merge`) khi ghép class hoặc cho phép override class từ props:
  ```tsx
  <div className={cn('p-4 rounded-xl bg-white border border-slate-200', className)} />
  ```
- **Design Tokens & 4 Theme bắt buộc (`light`, `paper`, `dusk`, `lagoon`)**:
  - Hệ màu `brand: {...}` (`brand-50` đến `brand-950`) và token bề mặt (`surface`, `surface-muted`, `ink`, `ink-muted`, `ink-subtle`, `line`) được định nghĩa trong `src/index.css` + `src/styles/themes.css`.
  - **Mọi màn hình / component làm mới hoặc chỉnh sửa BẮT BUỘC phải hiển thị đồng bộ trên cả 4 theme**:
    1. `light` (Daylight Sky — sáng mặc định)
    2. `paper` (Warm Paper — nền giấy ấm + xanh ngọc)
    3. `dusk` (Ocean Dusk — nền tối xanh navy)
    4. `lagoon` (Biolume Reef — nền tối xanh ngọc biển sâu)
  - **Chống chói khi dùng ban đêm (`dusk` / `lagoon`)**:
    - Ưu tiên tuyệt đối token theo vai trò (`bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`, `border-line`, `var(--surface)`, `var(--ink)`) thay vì hardcode mã hex sáng (`#fff`, `#f8fafc`, `#082e4f`) hoặc chuỗi gradient pastel tùy tiện (`from-indigo-50/65`, `bg-slate-50/85`, `bg-white/75`).
    - Không bao giờ ghép `bg-white` với chữ tối cố định (`text-[#082e4f]`) trong thẻ hero tối — vì ở dark mode `.bg-white` tự đổi sang `var(--surface)` khiến chữ bị chìm; hãy dùng class chuẩn `ocean-hero-banner`, `ocean-hero-cta`, `ocean-hero-pill`.
    - Nếu bắt buộc thêm class pastel/opacity/gradient Tailwind mới, phải bổ sung ngay quy tắc tương ứng trong `src/styles/themes.css` cho `:root[data-theme="paper"]` và `:is([data-theme="dusk"], [data-theme="lagoon"])` và kiểm chứng bằng mắt trên cả 4 theme trước khi tạo PR.
- **Icons (CẤM icon AI-slop)**:
  - Sử dụng bộ icon SVG thống nhất từ `lucide-react`.
  - **Cấm dùng `Sparkles`, `Wand2`, `WandSparkles`** cho badge, eyebrow, tiêu đề mục, nút bấm hay empty state ở mọi file mới/chỉnh sửa. Thay bằng icon đúng ngữ nghĩa nghiệp vụ (`Compass`, `BookOpen`, `Layers`, `Target`, `Award`, `GraduationCap`, `CheckCircle2`, `MessageSquare`, `Cpu`, `SlidersHorizontal`). Luật này được kiểm tra tự động qua `npm run test:quality`.
- **Toast Notifications**: Dùng `toast` từ `sonner` (`toast.success(...)`, `toast.error(...)`).

---

## 10. Authentication & Authorization (Frontend Usage)

Cơ chế xác thực đã hoàn thiện, khi làm việc với Frontend chỉ cần tiêu thụ qua hook `useAuth()`:

```tsx
import { useAuth } from '@/features/auth'

function MyComponent() {
  const { user, role, isAuthenticated, logout } = useAuth()
  // ...
}
```

- **Bảo mật Access Token**: Token được lưu trong bộ nhớ (in-memory) qua `setAccessToken`, tuyệt đối **không lưu token vào `localStorage`** để chống tấn công XSS.
- **Refresh Token**: Do trình duyệt tự động đính kèm qua HttpOnly Cookie mỗi khi gọi API `/api/auth/refresh`.
- **Role Guard**: Các trang trong Dashboard phải được bao bọc bởi `ProtectedRoute` với `allowedRoles` tương ứng.

---

## 11. Error Handling, Loading & Empty States

Mọi màn hình danh sách hoặc chi tiết dữ liệu **bắt buộc phải thể hiện đủ 4 trạng thái**:

1. **Loading State**: Hiển thị spinner hoặc skeleton loading khi đang tải dữ liệu. Nút bấm submit phải gắn prop `isLoading`.
2. **Empty State**: Khi danh sách rỗng (chưa có lớp học, chưa có bài nộp), phải hiển thị icon, tiêu đề và thông điệp giải thích thân thiện, kèm nút hành động (ví dụ: "Tạo bài tập đầu tiên"). Không bao giờ để màn hình trống trơn.
3. **Error State**: Bắt lỗi và thông báo trực quan qua Toast (`sonner`) hoặc alert banner. Đọc lỗi chi tiết từ `error.response?.data?.message`.
4. **Success State**: Hiển thị dữ liệu hoàn chỉnh, sắp xếp và phân trang trực quan.
5. **Hiển thị thời gian**: Dùng các helper trong `@/shared/utils/date` (`formatDate`, `formatDateTime`, `fromNow`) để format UTC timestamp từ server thành giờ hiển thị thân thiện.

---

## 12. Unit Test Quy chuẩn Frontend

- Dự án hiện tại **tập trung Unit Test chính ở Backend**, Frontend hiện tại chưa cài đặt test runner.
- Khi bổ sung test cho Frontend:
  - **Chỉ viết Unit Test**, không thêm Integration Test.
  - Sử dụng mô hình **Arrange — Act — Assert (AAA)**.
  - Test tập trung vào các pure functions, custom hooks cô lập và utilities (`date.ts`, `cn.ts`).
  - Mock toàn bộ API calls (`axiosInstance`) và external dependencies, không gọi API backend thật khi test.

---

## 13. Quy trình Implement một Feature Frontend mới

Developer thực hiện theo 7 bước tuần tự:

1. **Khảo sát đặc tả**: Đọc Use Case (`UCxx`), Business Rule (`BR-xx`) và màn hình tương ứng trong SRS / UI Spec.
2. **Tạo Feature Directory**: Tạo thư mục `frontend/src/features/<feature-name>/` (nếu chưa có).
3. **Định nghĩa Types**: Tạo `types/index.ts` chứa DTOs và Interfaces của feature.
4. **Xây dựng API Service**: Tạo `api/<feature>Api.ts` gọi endpoints qua `axiosInstance`.
5. **Tạo Components & Form**: Xây dựng UI components con trong `components/`, tích hợp React Hook Form + Zod nếu có nhập liệu.
6. **Xây dựng Page**: Tạo `pages/<PageName>.tsx`, dùng TanStack Query để nạp dữ liệu, xử lý đủ 4 state (Loading, Empty, Error, Success).
7. **Đăng ký Route**: Mở `app/routes.tsx`, gắn Page vào đường dẫn phù hợp trong `DashboardLayout` và bọc bởi `ProtectedRoute` với role tương ứng.

---

## 14. Checklist trước khi hoàn thành Feature Frontend

Trước khi hoàn tất task hoặc tạo Pull Request, hãy tự kiểm tra:

- [ ] **Feature-based**: Page nằm đúng trong `features/<feature>/pages/`, không nằm ở `src/pages/`.
- [ ] **Path Alias**: 100% imports dùng alias `@/`, không có relative path `../../..`.
- [ ] **Cross-feature**: Không import trực tiếp file từ feature khác; code dùng chung đã đưa lên `components/ui` hoặc `shared/`.
- [ ] **API Call**: Sử dụng `axiosInstance`, không dùng `fetch` trần, không hardcode URL `http://localhost:5250`.
- [ ] **UI Styling & 4 Themes**: Dùng Tailwind + `cn()`, ưu tiên token (`surface`, `ink`, `line`), đã kiểm tra hiển thị trên đủ **4 theme** (`light`, `paper`, `dusk`, `lagoon`) không chói trắng, không mất tương phản chữ, và đã cập nhật `src/styles/themes.css` nếu thêm class màu/opacity mới.
- [ ] **No AI-Slop Icons**: Không sử dụng `Sparkles`, `Wand2`, `WandSparkles` trong file mới/chỉnh sửa; pass `npm run test:quality`.
- [ ] **UI States**: Đã xử lý đầy đủ cả 4 trạng thái: Loading, Empty, Error, Success.
- [ ] **Validation**: Các form nhập liệu có schema validation bằng Zod và React Hook Form.
- [ ] **Route Guard**: Đã gắn `ProtectedRoute` với quyền hạn (Role) chính xác.
- [ ] **Build & Compile**: Chạy `npm run build` thành công `0 errors`, TypeScript và Tailwind build pass hoàn toàn.
