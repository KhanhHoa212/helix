# Kế hoạch: Trang giám sát hệ thống cho Admin

> Trạng thái: **đã làm** trên nhánh `feature/DE180444/admin-system-monitoring`.
> Đã có: trang `/admin/monitoring` (tab Tổng quan, Hàng đợi, Bảo mật, Máy chủ) và trang tổng quan `/admin` nối với giám sát.
> Tab Máy chủ: phiên bản và commit đang chạy, thời điểm khởi động, request API 15 phút qua (lỗi 5xx, chậm hơn 3 giây, bị chặn 429, endpoint lỗi nhiều nhất; đếm trong RAM bởi `RequestHealthMiddleware`), dung lượng DB so với giới hạn gói (`SystemMonitoring:DatabaseSizeLimitMb`, mặc định 500) và số kết nối so với `max_connections`. Hàng đợi chấm phát âm (trong RAM) hiện thành một dòng trong tab Hàng đợi.
> Tab Máy chủ còn có khung **Worker chạy nền** (`WorkerHeartbeat`: worker đã dừng, im lặng quá 3 vòng và ít nhất 15 phút, lỗi từ 3 vòng liên tiếp; đọc `BackgroundService.ExecuteTask` nên không phải sửa logic worker) và khung **Gemini** (`AiProviderTrafficHandler` gắn vào mọi `HttpClient`, chỉ đếm request tới `generativelanguage.googleapis.com` trong 60 phút: 429 quota, 401/403 key, 5xx, không phản hồi; chỉ giữ tên model, không giữ URL hay nội dung). Cả hai nằm trong RAM, không thêm bảng.
> Phần theo dõi lượt dùng và chi phí AI từng làm thử đã được gỡ hẳn (code, migration và hai bảng trên DB chung).

## 1. Mục tiêu

Trang trả lời 3 câu hỏi của admin trong vòng 5 giây:

1. **Hệ thống có đang chạy ổn không?** (DB, các hàng đợi chạy nền)
2. **Nếu không ổn thì ở đâu, từ lúc nào?** (job nào kẹt, lỗi bao nhiêu, chờ lâu nhất bao lâu)
3. **Có dấu hiệu bảo mật bất thường không?** (đăng nhập sai, khoá tài khoản, token bị dùng lại)

Mỗi con số phải dẫn tới một việc admin làm được: mở audit log đã lọc sẵn, mở danh sách user, hoặc ít nhất biết cần báo ai.

Phần này **không trùng** với `/coordinator/monitoring`. Bên đó theo dõi việc học của học sinh, còn trang này theo dõi sức khoẻ của hệ thống.

## 2. Hiện trạng (đã rà code)

### Frontend admin

| Trang | Tình trạng |
|---|---|
| `/admin` (AdminDashboardPage) | 4 ô đếm user và phân bố vai trò (1 API `GET /api/users/summary`). Khối "Ưu tiên hôm nay" là **chữ cố định**. Nhãn "Giám sát" ở hero chỉ trang trí. |
| `/admin/audit` | Đầy đủ nhất. Bộ lọc nằm trên URL (`action`, `entityType`, `searchTerm`, `datePreset=today\|7days\|month`) nên **link sâu tới đây được**. |
| `/admin/config` | Trống, chỉ có `UnavailableState`. |
| Users, import, học thuật, thời khoá biểu | Quản lý, không phải giám sát. |
| Menu (AdminLayout) | Nhóm `systemAudit` gồm: Audit, Duyệt import, Lịch hệ thống. Trang mới sẽ vào nhóm này. |

Người viết phần admin chủ yếu là **NeikEl04** (45 commit; Hào 8). Phải báo trước khi sửa `AdminDashboardPage` và `AdminLayout`.

### Backend có sẵn

- **Health:** `/health/live` và `/health/ready` (kiểm tra DB) chỉ trả `healthy/unhealthy`. Tài liệu deploy (`docs/deployment/azure-app-service.md`) ghi rõ readiness **không** chứng nhận tiến độ worker, SMTP hay R2. Trang này lấp đúng chỗ trống đó.
- **Log:** Serilog ra console (Azure Log Stream). Không lưu vào DB, nên không đọc được từ app.
- **Worker** (`Helix.Infrastructure/Services`), đăng ký trong `DependencyInjection.cs`:

| Worker | Chạy khi | Dữ liệu trong DB | Index có sẵn |
|---|---|---|---|
| OutboxEmailProcessor | `BackgroundJobs:Enabled` | `outbox_email_jobs` (Status Pending/Processing/Sent/Failed, RetryCount, LastError, CreatedAt) | (status, created_at) |
| SubmissionAiFeedbackWorker | `BackgroundJobs:Enabled` | `submission_ai_feedbacks` (GenerationStatus Pending/Processing/Generated/Failed, AttemptCount, NextAttemptAt) | (generation_status, next_attempt_at, created_at) |
| AttendanceExportWorker | `BackgroundJobs:Enabled` | `attendance_exports` (Status chuỗi Queued/Processing/…, FailureCode) | (status, created_at) |
| ScheduledAssignmentWorker | `BackgroundJobs:Enabled` | `assignments` Draft có `ScheduledPublishAt` đã qua | xem lại khi viết SQL |
| AssignmentFileDeletionWorker | `BackgroundJobs:Enabled` | `assignment_file_deletions` (RetryAt) | bảng nhỏ |
| AttendanceFinalizationWorker | `BackgroundJobs:Enabled` | gián tiếp (buổi đã kết thúc chưa chốt) | để giai đoạn 2 |
| RefreshTokenCleanupWorker | `BackgroundJobs:Enabled` | `refresh_tokens` hết hạn chưa bị xoá | (session_expires_at) |
| GoogleCalendarWorker | Google Calendar được cấu hình | `google_calendar_connections` (NeedsReconnect, LastError, NextSyncAt) | (next_sync_at) |
| PronunciationScoringWorker | `PronunciationService:Enabled` | **không có**: hàng đợi nằm trong RAM | — |
| (Catalog) ContentJob | theo request | `content_jobs` (Status Queued/Processing/Review/Completed/Failed, ErrorCode) | (status, created_at) |
| Asset reconciliation | theo request | `asset_operation_logs` (pending/completed/failed/…) | (status, created_at) |

- **Audit bảo mật** (`AuthAuditLog`): `Auth.LoginFailed`, `Auth.LoginSucceeded`, `Auth.AccountLocked`, `Auth.RefreshTokenReuse`, `Auth.PasswordReset`. Bảng `audit_logs` có index `(created_at, id)` và `(action)`.
- **Phiên đăng nhập:** `refresh_tokens` (chưa revoke và chưa hết hạn) cho biết số phiên đang hoạt động.
- **Chưa có:** số token và chi phí AI, `LastLoginAt` của user, heartbeat của worker.

### Hai điểm phải nhớ

1. **Môi trường dev tắt worker** (`appsettings.Development.json`: `BackgroundJobs:Enabled=false`). Chạy local thì hàng đợi chỉ tăng mà không giảm. Trang phải nói rõ "Worker đang tắt trên máy chủ này" thay vì báo đỏ một cách khó hiểu. Muốn demo số liệu thật thì dùng bản deploy Azure.
2. **Dữ liệu nhạy cảm nằm ngay trong bảng job:**
   - `outbox_email_jobs.Body` chứa link kích hoạt và đặt lại mật khẩu.
   - `LastError` là nguyên câu lỗi SMTP (`ex.Message`), có thể kèm địa chỉ email.
   - `refresh_tokens.Token` và `google_calendar_connections.ProtectedRefreshToken` là token đăng nhập.

   API **chỉ trả số đếm, thời gian và mã lỗi đã phân loại**, không bao giờ trả các cột trên.

## 3. Nguyên tắc thiết kế ("vibe admin")

Admin console cần **bình tĩnh, chính xác và hành động được**. Không cần gây ấn tượng như trang học sinh.

1. **Trạng thái trước, chi tiết sau.** Dòng trên cùng là một câu tổng kết: "Mọi thứ ổn định", "2 mục cần chú ý" hoặc "1 sự cố". Bên dưới mới đến từng khối.
2. **Màu chỉ dùng để báo trạng thái**, có đúng 3 mức:
   - **Ổn định**: xanh lá, chấm nhỏ.
   - **Cần chú ý**: hổ phách.
   - **Có sự cố**: đỏ.
   - Thêm một mức trung tính **Tắt** (xám) cho worker không chạy trên máy chủ này.
   - Phần còn lại giữ trắng, viền `line`, chữ `ink`, nút `brand` giống các trang admin hiện có. Không gradient, không ảnh hero.
3. **Màu không bao giờ đứng một mình.** Luôn kèm chữ ("Cần chú ý") và icon, để người mù màu và trình đọc màn hình vẫn hiểu.
4. **Mọi con số có ngữ cảnh**: so với ngưỡng nào, trong khoảng thời gian nào ("hôm nay"). Số dùng `tabular-nums`, căn phải trong bảng.
5. **Mọi cảnh báo có lối đi tiếp**: một link "Xem trong nhật ký", "Mở danh sách tài khoản" hoặc một câu hướng dẫn ("Kiểm tra cấu hình SMTP trên máy chủ").
6. **Luôn hiện độ tươi của dữ liệu**: "Cập nhật lúc 14:32:05", nút "Làm mới", tự làm mới mỗi 60 giây và dừng khi tab bị ẩn.
7. **Trạng thái rỗng là tin tốt và phải nói rõ**: "Không có email nào đang chờ". Không để ô trống hoặc số 0 trơ trọi.
8. **Lỗi tải trang không được giả vờ ổn.** Nếu chính API giám sát lỗi thì hiện "Không đọc được trạng thái hệ thống" kèm nút thử lại. Không hiện số cũ như thể còn mới; nếu đang dùng số cũ thì ghi rõ thời điểm.
9. **Mật độ vừa phải**: dạng bảng hoặc danh sách cho hàng đợi (admin quét theo hàng), thẻ chỉ cho 3–4 chỉ số tổng.
10. **Không lộ dữ liệu cá nhân** (xem mục 2).

## 4. Bố cục trang `/admin/monitoring`

Desktop (≥ 1024 px):

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Giám sát hệ thống                         Cập nhật 14:32:05  [Làm mới]   │
│ Tình trạng máy chủ, hàng đợi chạy nền và tín hiệu bảo mật.               │
├──────────────────────────────────────────────────────────────────────────┤
│ ● 2 mục cần chú ý: Email bị chậm, 3 lần đăng nhập sai hôm nay            │  ← dải tổng kết
├────────────────┬────────────────┬────────────────┬───────────────────────┤
│ Cơ sở dữ liệu  │ Hàng đợi       │ Bảo mật        │ Phiên đang hoạt động  │  ← MetricStrip
│ ● 92 ms        │ ● 1 cần chú ý  │ ● 3 cảnh báo   │ 41                    │
│ Ổn định        │ 7 loại job     │ Xem nhật ký    │ trên 5 vai trò        │
├────────────────┴────────────────┴────────────────┴───────────────────────┤
│ Hàng đợi chạy nền                          Worker: Bật trên máy chủ này   │  ← Section + bảng
│ ┌───────────────────┬────────┬────────┬────────────┬─────────┬─────────┐ │
│ │ Loại              │ Đang   │ Lỗi    │ Chờ lâu    │ Trạng   │         │ │
│ │                   │ chờ    │ 24h    │ nhất       │ thái    │         │ │
│ ├───────────────────┼────────┼────────┼────────────┼─────────┼─────────┤ │
│ │ Email hệ thống    │ 4      │ 1      │ 18 phút    │ ● Chú ý │ Chi tiết│ │
│ │ AI nhận xét bài   │ 0      │ 0      │ —          │ ● Ổn    │         │ │
│ │ Xuất điểm danh    │ 0      │ 0      │ —          │ ● Ổn    │         │ │
│ │ Giao bài hẹn giờ  │ 0 trễ  │ —      │ —          │ ● Ổn    │         │ │
│ │ Nhập ngân hàng câu│ 1      │ 0      │ 2 phút     │ ● Ổn    │         │ │
│ │ Đồng bộ G.Calendar│ 2 cần kết nối lại │ —       │ ● Chú ý │         │ │
│ │ Dọn phiên hết hạn │ 0 tồn  │ —      │ —          │ ● Ổn    │         │ │
│ └───────────────────┴────────┴────────┴────────────┴─────────┴─────────┘ │
├───────────────────────────────────────┬──────────────────────────────────┤
│ Tín hiệu bảo mật     [Hôm nay | 7 ngày] │ Đăng nhập theo vai trò (7 ngày) │
│ Đăng nhập sai          3   Xem nhật ký → │ Học sinh   ████████  120       │
│ Tài khoản bị khoá      0                 │ Giảng viên ███        31       │
│ Token bị dùng lại      0                 │ ...                            │
│ Đặt lại mật khẩu       1                 │ (giai đoạn 1b, xem mục 9)      │
└───────────────────────────────────────┴──────────────────────────────────┘
```

Mobile (< 640 px): dải tổng kết lên đầu, MetricStrip 1 cột, bảng hàng đợi chuyển thành danh sách thẻ (mỗi loại job một dòng: tên, chấm trạng thái, số chờ/lỗi), bảo mật xếp dưới.

"Chi tiết" mở `SlidePanel` (đã có trong `components/ui`) với:
- mô tả job làm gì;
- ngưỡng cảnh báo;
- lỗi gần nhất **đã phân loại** (ví dụ "SMTP từ chối", "Link hết hạn trước khi gửi") cùng thời điểm;
- việc nên làm.

## 5. Chỉ số và ngưỡng (bản đầu, chỉnh khi chạy thật)

| Khối | Cách tính | Cần chú ý | Có sự cố |
|---|---|---|---|
| DB | Thời gian của chính truy vấn tổng hợp (1 round trip) | > 400 ms | > 1500 ms hoặc truy vấn lỗi |
| Email | Pending+Processing; Failed có `updated_at` trong 24h; job chưa gửi lâu nhất | Failed24h ≥ 1 | Có email chờ > 15 phút (giống `OutboxEmailProcessor.StuckAfter`) |
| AI nhận xét | Pending+Processing; Failed 24h; tuổi job Pending lâu nhất | Chờ > 10 phút hoặc Failed24h ≥ 1 | Chờ > 30 phút hoặc Failed24h ≥ 5 |
| Xuất điểm danh | Queued+Processing; Failed 24h; tuổi Queued lâu nhất | Chờ > 5 phút | Processing > 10 phút (worker coi là treo) |
| Giao bài hẹn giờ | Draft có `scheduled_publish_at < now - 5 phút` (worker quét mỗi 15 giây) | ≥ 1 | ≥ 1 và trễ > 30 phút |
| Ngân hàng câu hỏi (ContentJob) | Queued+Processing; Failed 24h | Chờ > 15 phút | Failed24h ≥ 3 |
| Google Calendar | số kết nối; NeedsReconnect; LastError khác null; `next_sync_at < now - 15 phút` | NeedsReconnect ≥ 1 | Quá hạn đồng bộ ≥ 1 |
| Dọn phiên | refresh token có `session_expires_at < now - 1 ngày` (worker dọn mỗi giờ) | > 1000 | > 10000 |
| Bảo mật | đếm `audit_logs` theo `action` trong cửa sổ đã chọn | LoginFailed ≥ 10 hoặc AccountLocked ≥ 1 | RefreshTokenReuse ≥ 1 |
| Phiên hoạt động | refresh token chưa revoke, `expires_at > now`, gom theo vai trò user | — | — |

Quy tắc bổ sung:
- Nếu `BackgroundJobs:Enabled=false` trên máy chủ đang trả lời, mọi hàng đợi phụ thuộc cờ này hiện mức **Tắt** (xám) kèm câu "Worker không chạy trên máy chủ này". Không báo đỏ.
- Google Calendar không được cấu hình: ẩn dòng đó.
- Phát âm (Pronunciation): không có dữ liệu DB, nên chỉ hiện "Bật/Tắt" ở phần chú thích. Không đưa vào bảng.
- Trạng thái tổng = mức nặng nhất trong các khối (bỏ qua mức Tắt).
- **Ngưỡng nằm ở backend** (một lớp policy) để frontend chỉ hiển thị và unit test bám vào một chỗ.

## 6. Backend

### 6.1 API

```
GET /api/system-monitoring?securityWindow=today|7d
[Authorize(Policy = Policies.AdminOnly)]
Response headers: Cache-Control: no-store
```

`SystemMonitoringController : BaseApiController` dùng route rõ ràng `[Route("api/system-monitoring")]` (route mặc định của `BaseApiController` là `api/[controller]`).

Ví dụ response:

```json
{
  "checkedAt": "2026-12-01T07:32:05Z",
  "overall": "Warning",
  "workersEnabled": true,
  "database": { "status": "Healthy", "latencyMs": 92 },
  "queues": [
    { "key": "email", "status": "Warning", "waiting": 4, "failed24h": 1,
      "oldestWaitingSeconds": 1080, "lastFailureKind": "SmtpRejected", "lastFailureAt": "..." },
    { "key": "aiFeedback", "status": "Healthy", "waiting": 0, "failed24h": 0, "oldestWaitingSeconds": null },
    { "key": "attendanceExport", "status": "Healthy", "waiting": 0, "failed24h": 0, "oldestWaitingSeconds": null },
    { "key": "scheduledAssignments", "status": "Healthy", "overdue": 0 },
    { "key": "catalogImport", "status": "Healthy", "waiting": 1, "failed24h": 0, "oldestWaitingSeconds": 120 },
    { "key": "googleCalendar", "status": "Warning", "connections": 12, "needsReconnect": 2, "overdue": 0 },
    { "key": "sessionCleanup", "status": "Healthy", "backlog": 0 }
  ],
  "security": { "window": "today", "loginFailed": 3, "accountLocked": 0,
                "refreshTokenReuse": 0, "passwordReset": 1, "status": "Warning" },
  "activeSessions": { "total": 41, "byRole": { "Student": 30, "Mentor": 6, "Coordinator": 3, "Admin": 2 } }
}
```

`lastFailureKind` là enum đã phân loại: `Expired | SmtpRejected | Timeout | Unknown`. Không bao giờ trả `LastError` thô.

### 6.2 Truy vấn: **một round trip**

DB chung trên Supabase tốn khoảng 85 ms mỗi round trip. Nếu viết 10 câu LINQ `CountAsync` chạy tuần tự thì mất khoảng 1 giây. Vì vậy làm theo pattern có sẵn trong `IApplicationDbContext` (các hàm `…Async` viết SQL thô trong `ApplicationDbContext`, ví dụ `PurgeEndedRefreshSessionsAsync`):

- Thêm `Task<SystemMonitoringSnapshot> ReadSystemMonitoringAsync(DateTimeOffset now, DateTimeOffset securitySince, CancellationToken ct)` vào `IApplicationDbContext`.
- Cài đặt bằng **một câu SQL**, mỗi chỉ số là một scalar subquery (`SELECT (SELECT count(*) FROM outbox_email_jobs WHERE status IN (...)) AS email_waiting, ...`). Tất cả chỉ đọc và chạy trên index đã có.
- Bọc bằng `Stopwatch` để lấy `latencyMs`. Nếu truy vấn ném lỗi, handler trả `database.status = "Critical"` và các khối khác `Unknown`, thay vì trả 500 khiến cả trang trắng.
- Đặt `statement_timeout` cục bộ khoảng 3 giây (`SET LOCAL` trong transaction chỉ đọc) để trang giám sát không bao giờ làm nặng DB chung.
- Tên cột và enum lấy từ cấu hình EF hiện có. Lưu ý cách lưu enum: `outbox_email_jobs.status` lưu **chuỗi chữ thường** (`pending`, `processing`, `sent`, `failed`); `submission_ai_feedbacks.generation_status` lưu **snake_case** (`pending`, `processing`, `generated`, `failed`). `attendance_exports.status` và `content_jobs.status` là chuỗi.

### 6.3 Application layer

```
Helix.Application/Features/SystemMonitoring/
  Queries/GetSystemMonitoring/GetSystemMonitoringQuery.cs        (securityWindow)
  Queries/GetSystemMonitoring/GetSystemMonitoringQueryHandler.cs (gọi ReadSystemMonitoringAsync + policy)
  Queries/GetSystemMonitoring/GetSystemMonitoringQueryValidator.cs
  SystemMonitoringPolicy.cs   (mọi ngưỡng ở mục 5, hàm thuần: snapshot -> status)
  DTOs/SystemMonitoringDto.cs
```

- **Cờ worker:** handler cần biết `BackgroundJobs:Enabled`, Google Calendar có được cấu hình không và Pronunciation có bật không. Thêm interface nhỏ `IBackgroundWorkState` trong Application, cài đặt ở Infrastructure, đọc `IConfiguration` và `GoogleCalendarOptions` giống `DependencyInjection.cs`.
- **Không ghi audit:** đây là thao tác đọc nên không thêm action vào `AuditActionLabels`, test coverage nhãn audit không bị ảnh hưởng.
- **Không migration, không sửa worker** ở giai đoạn 1.

### 6.4 Test backend (`Helix.UnitTests`)

- `SystemMonitoringPolicyTests`: mỗi ngưỡng có test biên (dưới, đúng ngưỡng, trên ngưỡng), mức Tắt khi worker bị tắt, trạng thái tổng lấy mức nặng nhất.
- `GetSystemMonitoringQueryHandlerTests`: mock `IApplicationDbContext.ReadSystemMonitoringAsync` và `IBackgroundWorkState`. Kiểm tra DB lỗi thì trả Critical/Unknown, không ném lỗi; phân loại `lastFailureKind`; DTO không có trường nào chứa email hay token.
- `Authorization/AuthorizationPolicyTests`: thêm controller mới vào danh sách AdminOnly.
- Validator: `securityWindow` chỉ nhận `today`/`7d`.

## 7. Frontend

### 7.1 File

```
src/features/admin/api/systemMonitoringApi.ts       (GET, kiểu dữ liệu)
src/features/admin/hooks/useSystemMonitoring.ts     (useQuery: refetchInterval 60_000, staleTime 30_000,
                                                     refetchOnWindowFocus: true; không chạy nền khi tab ẩn)
src/features/admin/pages/SystemMonitoringPage.tsx
src/features/admin/components/monitoring/StatusDot.tsx         (chấm + chữ, 4 mức)
src/features/admin/components/monitoring/MonitoringSummary.tsx (dải tổng kết)
src/features/admin/components/monitoring/QueueTable.tsx        (bảng desktop, thẻ mobile)
src/features/admin/components/monitoring/SecuritySignals.tsx   (Hôm nay/7 ngày dùng Tabs có sẵn)
src/features/admin/components/monitoring/QueueDetailPanel.tsx  (SlidePanel)
```

Dùng lại: `PageHeader`, `MetricStrip`, `Section`, `Tabs`, `SlidePanel`, `Button`, `InlineNotice` và `ErrorState`/`SkeletonState` trong `AsyncStates`.

Skeleton giữ đúng khung bảng để trang không nhảy khi dữ liệu về (cùng bài học với overview học sinh).

### 7.2 Route và menu

- `App.tsx`: `/admin/monitoring` → `<Guarded allow={roles.admin} view="admin-monitoring">`, lazy import.
- `AdminLayout.tsx`: mục đầu tiên trong nhóm `systemAudit`, icon `Activity` (lucide), nhãn `navigation.systemMonitoring`.
- Thêm `admin-monitoring` vào các chỗ liệt kê view nếu `AppShell` hoặc `App.tsx` có danh sách view.

### 7.3 Link sâu

| Từ | Tới |
|---|---|
| Đăng nhập sai | `/admin/audit?action=Auth.LoginFailed&datePreset=today` hoặc `7days` |
| Tài khoản bị khoá | `/admin/audit?action=Auth.AccountLocked&datePreset=7days` |
| Token bị dùng lại | `/admin/audit?action=Auth.RefreshTokenReuse&datePreset=7days` |
| Đặt lại mật khẩu | `/admin/audit?action=Auth.PasswordReset&datePreset=7days` |
| Phiên theo vai trò | `/admin/users?role=Student` … |

Lưu ý: preset `today` của audit tính từ 0 giờ (giờ trình duyệt), không phải 24 giờ gần nhất. Vì vậy cửa sổ bảo mật nên là **"Hôm nay / 7 ngày"** để hai trang hiểu giống nhau. Backend nhận mốc bắt đầu theo giờ Việt Nam (UTC+7) như các trang khác.

Danh sách user không lọc được "đang bị khoá tạm" (`LockoutEnd` không phải `status`), nên tài khoản bị khoá chỉ link sang audit.

### 7.4 i18n

- `admin.monitoring.*` cho tiêu đề, nhãn trạng thái, tên từng hàng đợi, mô tả, ngưỡng, hướng dẫn, trạng thái rỗng, lỗi.
- `navigation.systemMonitoring` và `navigation.monitoringDescription`.
- Viết đủ vi và en; chạy `npm run test:i18n`.

Giọng văn: ngắn, chủ động, nói việc cần làm. Ví dụ "Email chưa gửi được sau 15 phút. Kiểm tra cấu hình SMTP trên máy chủ.", không viết "Đã xảy ra lỗi".

### 7.5 Trang tổng quan `/admin` (sau khi NeikEl04 đồng ý)

- Thay khối "Ưu tiên hôm nay" bằng 3 dòng lấy từ cùng API: trạng thái tổng, hàng đợi cần chú ý, cảnh báo bảo mật. Mỗi dòng link sang `/admin/monitoring`.
- Nhãn "Giám sát" ở hero lúc đó mới đúng nghĩa.
- Dùng chung queryKey `["admin","system-monitoring","today"]` để chuyển trang không phải tải lại.

## 8. Kiểm tra trước khi mở PR

- Backend: `dotnet build`, toàn bộ unit test.
- Frontend: `tsc -b`, `npm run lint`, `npm run test:i18n`.
- Chạy local bằng tài khoản Admin trong seed:
  - Worker đang tắt ở dev, nên trang phải hiện mức **Tắt** đúng chữ, không đỏ.
  - Xem ở 375 / 1024 / 1440 px; dùng bàn phím Tab qua mọi link và nút; kiểm tra trình đọc màn hình đọc được chữ trạng thái.
  - Giả lập dữ liệu xấu bằng cách chặn response API trên trình duyệt, **không** chèn dữ liệu giả vào DB chung: kiểm tra các trạng thái Chú ý, Sự cố, DB lỗi và API lỗi.
  - Đăng nhập Student/Mentor gọi `GET /api/system-monitoring` phải nhận 403.
  - Đo thời gian API trong Network: mục tiêu < 400 ms trên DB chung.
- Xác nhận response không chứa email, nội dung email hay token.

## 9. Giai đoạn sau (chỉ làm khi đã chốt)

| Hạng mục | Cần gì | Rủi ro |
|---|---|---|
| **1b. Đăng nhập theo vai trò** (7 ngày, theo ngày) | Đếm `Auth.LoginSucceeded` join `users` theo role. Không migration. | Index `action` đủ dùng; nếu chậm thì cần index (action, created_at), tức là phải migration. |
| **2. Heartbeat worker** | Singleton `IWorkerHeartbeat` trong RAM; mỗi worker gọi `Beat()` sau mỗi vòng lặp. Hiện "vòng chạy gần nhất 3 giây trước". | Phải sửa 9 file worker do người khác viết. Chỉ phản ánh instance đang trả lời (Azure đang 1 instance nên chấp nhận được). |
| **3. Nút "Chạy lại"** cho email hoặc AI lỗi | Command ghi DB, audit action mới (`System.JobRetried`) cùng nhãn vi/en (`AuditActionLabels` và `audit-labels.unit.test.mjs`). | Thao tác ghi trên DB chung, cần confirm dialog và giới hạn tần suất. |
| **4. Chi phí AI** | Bảng mới lưu token theo mỗi lần gọi (hiện chỉ có cột `AiModel`), tức là **migration**. | Phải hỏi nhóm trước; ảnh hưởng mọi chỗ gọi AI. |
| **5. Trang Cấu hình hệ thống** | Việc riêng, không gộp. | — |

## 10. Rủi ro và cách tránh

| Rủi ro | Cách tránh |
|---|---|
| Lộ link kích hoạt, email hoặc token | Chỉ SELECT số đếm và thời gian; test DTO; review SQL. |
| Trang giám sát làm nặng DB chung | 1 round trip, chỉ dùng index có sẵn, `statement_timeout`, tự làm mới 60 giây, dừng khi tab ẩn. |
| Báo đỏ sai ở dev vì worker tắt | Mức **Tắt** riêng, đọc cờ cấu hình. |
| Tên cột hoặc enum sai trong SQL thô | Đối chiếu Configuration và migration; chạy thử SQL thật trên DB chung (chỉ SELECT) trước khi mở PR. |
| Đụng code admin của bạn khác | Giai đoạn 1 chỉ thêm file mới, cộng 1 route và 1 mục menu; sửa trang tổng quan là bước riêng sau khi hỏi NeikEl04. |
| Nội dung Report không khớp | Bổ sung use case "Admin xem tình trạng hệ thống" vào SRS và Report sau khi chốt phạm vi. |

## 11. Thứ tự làm

1. Backend: snapshot SQL, policy, handler, controller và unit test. (≈ 0.5–1 buổi)
2. Frontend: API, hook, trang, component, route, menu, i18n. (≈ 0.5–1 buổi)
3. Kiểm tra theo mục 8; chụp màn hình các trạng thái.
4. Commit theo từng phần (backend, frontend), PR vào `develop`.
5. (Sau khi hỏi NeikEl04) Nối trang tổng quan `/admin`.
6. Giai đoạn 1b, 2, 3, 4 tuỳ quyết định.

## 12. Câu hỏi cần chốt

1. Report hoặc SRS của nhóm đã có use case giám sát cho admin chưa? (`docs/requirements` trong repo đang trống.)
2. Cửa sổ bảo mật dùng "Hôm nay / 7 ngày" (khớp bộ lọc audit, khuyến nghị) hay "24 giờ / 7 ngày"?
3. Có làm giai đoạn 1b (đăng nhập theo vai trò) ngay trong PR đầu không?
4. Ai báo NeikEl04 về việc sửa trang tổng quan `/admin` và menu?
5. Giai đoạn 2–4 có cần cho buổi bảo vệ không, hay để sau?
