# HELIX — Project Context cho AI Coding Agent

> File này dùng làm system prompt / project brief cho AI agent tích hợp trong code editor (Claude Code, Cursor, Antigravity, v.v.). Đặt file này ở gốc repository (`AGENTS.md`).

---

## 0. Việc đầu tiên agent phải làm trước khi viết bất kỳ dòng code nào

**Không code ngay.** Trước khi triển khai, sửa hoặc thêm bất kỳ tính năng nào, agent phải:

1. Liệt kê cấu trúc thư mục gốc của repo (`frontend/`, `backend/`, `docs/`, v.v.) để nắm layout thực tế.
2. Đọc các file cấu hình dự án đã có: `package.json`/`csproj`, file migration/schema DB, file `.env` (nếu có), README.
3. Khi làm việc với **Frontend**, bắt buộc đọc `docs/development/frontend/frontend.md` và tuân theo kiến trúc **Feature-based**.
4. Khi viết **Unit Test**, bắt buộc đọc `.agents/skills/testing/skill.md` và tuân thủ chặt chẽ pattern AAA, naming convention và cách ly dependencies.
5. Tìm và đọc các module/entity **đã tồn tại** liên quan đến task được giao (ví dụ: nếu được giao làm "Attendance", phải tìm xem đã có `Session`, `Enrollment`, `AttendanceRecord` model/controller/service chưa) — tránh viết trùng hoặc phá vỡ convention đã có.
6. Kiểm tra convention đặt tên, cấu trúc thư mục, pattern (Clean Architecture: Domain/Application/Infrastructure/API, CQRS MediatR, Feature-based folder...) đang dùng trong repo, rồi làm theo đúng pattern đó.
7. Đối chiếu business logic với 43 Business Rules (**BR-01 → BR-43**) trong SRS (`Report3_Software Requirement Specification.docx`) trước khi code.
8. Nếu có xung đột giữa code hiện tại và tài liệu SRS/DB schema, **hỏi lại người dùng** thay vì tự ý quyết định.

Chỉ sau khi hoàn tất các bước trên, agent mới bắt đầu implement.

---

## 1. Dự án là gì

**HELIX** (Hope English Learning & Intelligent eXperience) là nền tảng web học tiếng Anh cá nhân hóa, tích hợp AI, hỗ trợ các chương trình học tiếng Anh cho học sinh **Hope School**, được vận hành bởi **Đại học FPT Đà Nẵng** thông qua mô hình kết nối mentor.

- Loại dự án: Capstone (CP_SEP490), nhóm 5 thành viên, GVHD Lê Thiện Nhật Quang.
- Vấn đề giải quyết: Hiện tại việc quản lý lớp học, bài tập, điểm danh, theo dõi tiến độ học sinh giữa FPT và Hope School đang thủ công/rời rạc trên nhiều công cụ khác nhau.
- Mục tiêu: Một nền tảng thống nhất cho quản lý khóa học, bài tập, điểm danh, hỗ trợ mentor, và phân tích học tập bằng AI.

---

## 2. Các vai trò (Actor) trong hệ thống

Hệ thống hỗ trợ 5 Actor chính (khớp với enum `UserRole` trong backend):

| Actor | Enum Value | Vai trò chính |
|---|---|---|
| **Admin** | `Admin (0)` | Quản lý tài khoản, cấu hình hệ thống, audit log |
| **Coordinator** | `Coordinator (1)` | Quản lý Program/Course/Class, enrollment, gán mentor, báo cáo, duyệt danh sách học sinh từ Hope School, duyệt gợi ý AI class-matching |
| **Mentor/Instructor** | `Mentor (2)` | Quản lý lớp được phân công: session, điểm danh, tài liệu, bài tập, chấm điểm/feedback, hỗ trợ học sinh at-risk |
| **Student** | `Student (3)` | Học tập, nộp bài, xem điểm/feedback, làm placement test, xem tiến độ học tập |
| **Hope School Representative** | `HopeSchoolRepresentative (4)` | Import/submit danh sách học sinh (CSV), theo dõi trạng thái enrollment, xem báo cáo được phép |

> Lưu ý: `AI/Matching Engine` **không phải là actor** — nó là module hỗ trợ tính điểm nguy cơ (Risk Scoring) và gợi ý xếp lớp/chấm điểm. Mọi quyết định cuối cùng luôn phải do con người (Coordinator / Mentor) xác nhận thủ công.

---

## 3. Cấu trúc nghiệp vụ cốt lõi

```text
Program → Course → Class → Session → AttendanceRecord
                        → Enrollment → User (Student)
Class → Assignment → Submission → Grade & GradeComment
Material → SkillArea
```

Vòng đời nghiệp vụ chính cần nắm:
- **Enrollment flow**: Hope School Rep import CSV → submit danh sách → Coordinator accept/reject → Student hoàn thiện Learning Profile + Placement Test → AI gợi ý Class → Coordinator confirm hoặc override.
- **Assignment lifecycle**: Draft → Published → Student submit (Submitted/Late) → Mentor chấm điểm (Score + bắt buộc written feedback) → Returned → (có thể Edit Grade có lý do, lưu lịch sử `is_current = false`).
- **Attendance**: Mặc định là `Absent`, Mentor điểm danh trực tiếp trong buổi học, có Grace Period (mặc định 24h) để chỉnh sửa, sau đó khóa (chỉ Admin mới được sửa).
- **AI features**: Rule-based trước (Risk scoring cờ Vàng/Đỏ theo BR-30 → 35), LLM hỗ trợ tổng hợp tiến độ và gợi ý chấm điểm — **tuyệt đối không bao giờ tự động commit quyết định cuối**.

---

## 4. Tech Stack chính thức của dự án

Tech stack đã được chốt cố định và đồng bộ trên toàn bộ hệ thống:

| Thành phần | Công nghệ chính thức | Chi tiết triển khai |
|---|---|---|
| **Database** | **PostgreSQL** | Kết nối Supabase Connection Pooler (cấu hình qua `backend/.env`) |
| **Backend Runtime** | **.NET 10 (C#)** | ASP.NET Core Web API theo mô hình **Clean Architecture** |
| **ORM** | **Entity Framework Core 10** | `Npgsql.EntityFrameworkCore.PostgreSQL`, code-first migrations tại `Helix.Infrastructure/Persistence/Migrations` |
| **CQRS & MediatR** | **MediatR 14** | Tách biệt Commands / Queries, Pipeline Behaviors (Logging, Exception, Validation) |
| **Authentication** | **Custom Auth (BCrypt + JWT)** | Mật khẩu băm bằng **BCrypt** (`workFactor = 12`). Access Token lưu in-memory. Refresh Token lưu **HttpOnly Cookie** có Token Rotation |
| **OAuth SSO** | **Google OAuth** | Xác thực ID Token qua Google API cho Student, Mentor, Coordinator, Hope School |
| **Frontend** | **React 19 + TypeScript** | Build bằng **Vite 8**, path alias `@/` trỏ vào `src/` |
| **Styling** | **Tailwind CSS (v3.4.19)** | Cấu hình trong `tailwind.config.js` với bảng màu `brand: {...}`, font `Inter` |
| **Icons & UI Feedback**| **Lucide React & Sonner** | Bộ icon SVG `lucide-react`, thông báo Toast qua `sonner` |
| **Routing & State** | **React Router v7 + TanStack Query** | Client-side routing với role guards (`ProtectedRoute`), cache server state bằng React Query |
| **HTTP Client** | **Axios** | `axiosInstance.ts` tự động gắn Bearer Token và xử lý silent refresh token khi gặp 401 |
| **Storage** | **Supabase Storage / Azure Blob** | DB chỉ lưu metadata file (`file_url`, `file_size`...), file lưu trên Cloud qua Signed/SAS URL |

### Cấu hình Cổng & Môi trường khi chạy Local:
- **Backend API**: Chạy trên cổng **`5250`** (`http://localhost:5250`).
- **Frontend App**: Chạy trên cổng **`5173`** (`http://localhost:5173`).
- **Vite Proxy**: Cấu hình trong `vite.config.ts` proxy toàn bộ request `/api/*` sang **`http://localhost:5250`**.
- **Biến môi trường**: 
  - Backend: Lưu tại `backend/.env` (chuỗi kết nối Supabase, JWT Secret, Google Client ID/Secret).
  - Frontend: Lưu tại `frontend/.env` (`VITE_API_URL=http://localhost:5250`, `VITE_GOOGLE_CLIENT_ID=...`).
  - **Không bao giờ commit file `.env` lên Git hoặc hardcode connection string vào `appsettings.json`.**

---

## 5. Database & Schema — Điểm cốt lõi bắt buộc tuân thủ

Nguồn tham chiếu: Các C# Entities trong `backend/src/Helix.Domain/Entities` và Migrations trong `backend/src/Helix.Infrastructure/Persistence/Migrations`.

Nguyên tắc thiết kế bắt buộc:
- **Primary Key là BIGINT**: Toàn bộ Entity kế thừa `BaseEntity` với khóa chính kiểu **`long Id`** (không dùng `Guid`).
- **Thực thể User hợp nhất**: Bảng `User` dùng chung cho cả 5 Actor với trường `Role` (`UserRole`) và `Status` (`UserStatus`).
- **Soft Delete mọi nơi**: Không bao giờ `DELETE` dữ liệu nghiệp vụ (users, enrollments, submissions, grades...). Dùng cờ xóa mềm hoặc cột trạng thái (`status`).
- **Lịch sử điểm (Grade History)**: Không sửa đè điểm cũ — tạo bản ghi `Grade` mới, đánh dấu `is_current = false` cho bản ghi cũ. Chỉ có duy nhất một grade `is_current = true` cho mỗi submission tại một thời điểm.
- **Lưu trữ file**: Không lưu binary vào DB — chỉ lưu metadata. File thật nằm ở Supabase Storage / Azure Blob Storage với URL có thời hạn.
- **Risk Score Snapshot**: Điểm rủi ro học sinh và sức khỏe lớp học lưu dạng **snapshot theo thời gian** (append-only, không ghi đè).
- **Timestamps chuẩn UTC**: Lưu DB dạng `DateTimeOffset` (UTC), convert sang local time (`Asia/Ho_Chi_Minh`) ở tầng hiển thị UI.
- **Multi-tenancy theo Program**: Mọi entity nội dung đào tạo đều trace được về `ProgramId` qua chuỗi Program → Course → Class.

---

## 6. Frontend Architecture Convention (Feature-Based)

Mọi code Frontend phải tuân thủ nghiêm ngặt theo tài liệu `docs/development/frontend/frontend.md`:

```text
frontend/src/
├── app/                  # Entry point, App.tsx, routes.tsx
├── components/           # Component dùng chung ở NHIỀU feature
│   └── ui/               # Primitives: Button, Card, Input...
├── features/             # Tách theo domain nghiệp vụ
│   ├── auth/             # Login, Google SSO, token handling, types
│   ├── student/          # Student portal & dashboard
│   ├── mentor/           # Mentor portal & dashboard
│   ├── coordinator/      # Coordinator workspace & dashboard
│   ├── hope-school/      # Hope School representative dashboard
│   └── admin/            # System admin console
├── layouts/              # AuthLayout, DashboardLayout, MainLayout
├── pages/                # CHỈ chứa page TOÀN CỤC (NotFoundPage, UnauthorizedPage)
├── shared/               # Code kỹ thuật dùng chung: api/axiosInstance, constants, types, utils/cn
└── index.css             # Tailwind base styles
```

**Quy tắc bất di bất dịch cho Frontend**:
1. **Không tạo Page trong `src/pages/`**: Page nghiệp vụ bắt buộc phải nằm trong `features/<feature-name>/pages/`.
2. **Không đặt business logic vào `shared/`**: `shared/` chỉ chứa tiện ích kỹ thuật.
3. **Dùng path alias `@/`**: Luôn dùng `@/components/ui`, `@/features/...`, không dùng relative path dài `../../`.
4. **Style thống nhất**: Dùng Tailwind CSS với utility `cn()`, không tự viết CSS rời rạc trừ khi cần animation đặc biệt.

---

## 7. Business Rules quan trọng (BR-01 → BR-43)

(Chi tiết đầy đủ nằm trong `Report3_Software Requirement Specification.docx`)

- **BR-01**: Khóa tài khoản 30 phút sau 5 lần đăng nhập sai liên tiếp.
- **BR-02/03**: Link reset mật khẩu có hạn 15 phút; link kích hoạt tài khoản có hạn 72 giờ (chỉ dùng 1 lần).
- **BR-04**: Đăng nhập lỗi **không bao giờ tiết lộ email có tồn tại trong hệ thống hay không**.
- **BR-05**: Google OAuth chỉ áp dụng cho tài khoản đã được cấp trước; **không hỗ trợ tự đăng ký mới**.
- **BR-06**: Role/identity luôn đọc từ **server-side JWT**, không bao giờ tin dữ liệu role client gửi lên.
- **BR-07**: Course phải gắn với Program; Class phải gắn với Course.
- **BR-08**: Trạng thái Program (`Draft`, `Active`, `Completed`, `Archived`) chỉ do Coordinator đổi.
- **BR-09/12**: Class không nhận thêm học sinh khi đã đạt `capacity`; chỉ chuyển học sinh vào lớp còn chỗ.
- **BR-10/11**: Unenroll hoặc Transfer học sinh là xóa mềm, **giữ nguyên toàn bộ lịch sử nộp bài và điểm số**.
- **BR-13/14/15**: Mentor điểm danh live; mặc định là `Absent`; trạng thái hợp lệ: `Present`, `Late`, `Absent`, `Excused`.
- **BR-16**: Điểm danh chỉ được sửa trong Grace Period (mặc định 24h), sau đó khóa, chỉ Admin mới có quyền sửa.
- **BR-17**: Mỗi học sinh chỉ có duy nhất 1 bản ghi điểm danh trong 1 buổi học (`Session`).
- **BR-18**: Học sinh chỉ được vào link phòng học trước tối đa 15 phút trước giờ bắt đầu.
- **BR-19/20/22**: Cấu hình nộp muộn, phạt nộp muộn (0-100%), cho phép nộp lại do Mentor thiết lập theo bài tập.
- **BR-21/24**: Nếu không cho nộp lại, phải xác nhận "đây là lần nộp cuối"; **trả điểm bắt buộc phải có nhận xét bằng chữ**.
- **BR-25**: Sửa điểm đã trả bắt buộc phải nhập lý do sửa.
- **BR-26/27**: Không xóa đè điểm cũ — chỉ một grade `is_current = true` tại một thời điểm, giữ toàn bộ lịch sử điểm.
- **BR-28**: Hai mentor cùng sửa điểm 1 bài → dùng **Optimistic Concurrency**, request thứ hai bị reject với message xung đột.
- **BR-29**: Gợi ý điểm từ AI **không bao giờ tự động submit thành điểm cuối** — Mentor phải review và xác nhận thủ công.
- **BR-30 → BR-32 (Cờ Vàng - Yellow Risk)**: Vắng 2 buổi liên tiếp HOẶC thiếu 2 bài tập HOẶC điểm 3 bài gần nhất giảm liên tục.
- **BR-33 → BR-35 (Cờ Đỏ - Red Risk)**: Vắng 3 buổi liên tiếp HOẶC thiếu 3 bài tập HOẶC dính từ 2 điều kiện cờ Vàng trở lên.
- **BR-36/37**: Risk score tính nightly và lưu snapshot theo ngày; khi hiển thị cờ rủi ro **phải kèm lý do cụ thể**.
- **BR-38**: Class Health Score = trung bình 3 điểm con (Attendance, Engagement, Performance) thang 0-100.
- **BR-39**: Tài liệu học tập không thể upload nếu thiếu tag `SkillArea`.
- **BR-40/41**: File lưu Cloud Storage, DB chỉ lưu metadata; dung lượng mặc định tối đa 10MB (Admin cấu hình được).
- **BR-42/43**: Không hard-delete dữ liệu nghiệp vụ; toàn bộ timestamp lưu UTC.

---

## 8. Quy chuẩn Testing & Convention Git

Tuân thủ nghiêm ngặt tài liệu `.agents/skills/testing/skill.md`:

### Nguyên tắc Unit Test:
- **Cấu trúc**: Luôn viết theo mẫu **Arrange — Act — Assert**.
- **Đặt tên test**: `[Method/Feature]_[Scenario]_[ExpectedResult]` (Ví dụ: `EnrollStudent_WhenClassIsFull_RejectsEnrollment`).
- **Không dùng Database thật trong Unit Test**: Cô lập business logic, mock/substitute repositories và external services.
- **Kiểm thử đầy đủ 4 nhóm case**: Success Flow, Validation Failure, Business Rule Violation (BR-xx), và Edge Cases.
- **Test tính năng AI**: Các rule tính điểm rủi ro (Green/Yellow/Red) và Student-Class Matching bắt buộc phải có Unit Test kiểm tra ngưỡng chính xác.

### Quy trình Git & Definition of Done:
- Branch: `feature/<feature-name>`, `fix/<bug-name>`, tạo từ `develop`.
- PR bắt buộc review + CI (build + unit test) pass trước khi merge vào `develop`.
- `main` chỉ nhận code đã qua kiểm thử nghiệm thu (UAT).
- **Definition of Done**:
  1. Khớp với SRS và UI/UX spec (đầy đủ các state Loading / Empty / Error / Success).
  2. Logic nghiệp vụ có đầy đủ Unit Test và toàn bộ test đều pass.
  3. Không có lỗi biên dịch, không có defect Critical / High.
  4. Báo cáo rõ ràng sau khi hoàn thành: Implementation, Unit Tests, Test Results, Known Issues.

---

### Pagination contract (mandatory)

- Every endpoint that can return an unbounded business-data collection must accept `PageNumber` and `PageSize`, validate `PageNumber > 0` and `1 <= PageSize <= 100`, apply a deterministic sort before `Skip`/`Take`, and return the shared `PagedResponse<T>` contract (`Items`, `PageNumber`, `PageSize`, `TotalCount`, `TotalPages`).
- Frontend list screens must request one server page at a time (default `PageSize = 20`) and render the shared `Pagination` component. Do not fetch an arbitrarily large page, paginate the same result again inside a table, or use client-only pagination for an unbounded collection.
- Reset `PageNumber` to `1` whenever a filter, search term, parent resource, or page size changes. Refetch after mutations and keep the current page only while it remains valid.
- Small, explicitly bounded child collections and lookup/option endpoints are exempt. Document the business bound; never use the exemption merely to avoid implementing server-side pagination.

---

## 9. Khi agent không chắc chắn

- Nếu task đụng tới phần chưa rõ trong tài liệu, **hỏi người dùng** thay vì tự suy diễn business logic.
- Nếu phát hiện code hiện có đi ngược lại business rule hoặc convention trong tài liệu này, báo cho người dùng biết trước khi sửa.
- Ưu tiên giải pháp nhất quán với pattern Clean Architecture + CQRS + Feature-Based đã dựng sẵn trong repo.
