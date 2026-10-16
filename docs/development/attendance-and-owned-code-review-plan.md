# Kế hoạch review code của Hào và hoàn thiện điểm danh

> Lưu trữ lịch sử: các mốc, checklist và trạng thái chưa commit trong tài liệu này thuộc những lượt khảo sát ghi ngày bên dưới, không phải trạng thái hiện tại của nhánh. Phần Class đã được giao tại [báo cáo Class](class-pages-fixes-2026-10-14.md); phần Materials/font tiếp theo được ghi tại [báo cáo Materials](materials-polish-2026-10-14.md). Không dùng kế hoạch này để khẳng định mọi module đã nghiệm thu hoặc timeout cũ đã có root cause.

Ngày khảo sát: 07/10/2026. Branch: `feature/DE180444/mentor-workspace-review`.
HEAD: `a309812`. Đây là kế hoạch và kết quả kiểm tra ban đầu, không phải biên bản nghiệm thu toàn bộ.

## 1. Phạm vi và nguyên tắc

- Ưu tiên điểm danh: backend, roster, quyền, thời gian, cập nhật đồng thời, giao diện trong workspace và route cũ.
- Review các phần đã giao trong lịch sử yêu cầu: Mentor workspace, tài liệu/thư viện/folder, bài tập, import Word/PDF, thư viện đề, làm/nộp/rút/nộp lại bài, chấm điểm và cleanup storage.
- Đây là phạm vi dự kiến từ yêu cầu và tài liệu trong repo, chưa phải bảng xác nhận ownership từng task. Đối chiếu Google Sheet/SRS hiện hành trước khi sửa phần dùng chung hoặc phần người khác.
- Không kết luận Anti gây lỗi chỉ từ tên tác giả Git. Các agent có thể dùng chung cấu hình Git; dùng diff, thời điểm và hành vi làm bằng chứng.
- Không sửa source trong vòng lập kế hoạch này. Giữ nguyên 7 file frontend đang sửa chưa commit, không reset, stash, stage hoặc format hàng loạt.
- Giữ .NET 10, CQRS, EF Core, React/TypeScript/Tailwind 3 và component hiện có. Không dựng module điểm danh thứ hai.
- UI theo Evon `ui-ux` local duy nhất; giữ brand, English UI, không đưa skill/config máy vào repo.
- Unit test dùng xUnit/Moq/MockQueryable, không database thật. Kiểm chứng API/browser thật là bước nghiệm thu riêng, không đổi unit test thành integration test.

## 2. Hiện trạng đã đọc

Backend đã có `AttendanceController`, command/validator/handler, query/validator/handler, `AttendanceWindow`, DTO, entity và EF configuration.

- GET `/api/attendance/sessions/{sessionId}`: phân trang, scope Admin/Mentor được phân công/Student đang enrolled; Student chỉ xem bản thân.
- PUT `/api/attendance/sessions/{sessionId}/students/{studentId}`: Admin hoặc Mentor được phân công buổi học; nhận trạng thái, note và `expectedUpdatedAt`.
- Bốn trạng thái: Present, Late, Absent, Excused. Chưa có record thì GET trả Absent với `isRecorded=false`.
- Database có unique `(session_id, student_id)` và concurrency token `UpdatedAt`.
- Luật người dùng đã chốt: Mentor chỉ sửa trong ngày buổi học tại UTC+7. Đúng 00:00 ngày kế tiếp là hết quyền sửa; không áp dụng grace period 24 giờ.
- Ngoại lệ quyền quản trị giữ nguyên trong implementation và kiểm thử kỹ thuật; không đưa vào báo cáo nghiệm thu hoặc hướng dẫn Mentor. Ngoại lệ thời gian không bỏ qua kiểm tra version, scope và tính hợp lệ của dữ liệu.
- UI có hai nơi: `AttendancePage.tsx` và `SessionStudentsTab.tsx` trong workspace. Không cần tạo lại toàn bộ từ đầu.

Điểm tốt cần giữ: controller mỏng; actor được đọc phía server; query có projection, deterministic ordering, cancellation; unique index và optimistic concurrency; phân biệt `isRecorded` và `status` trong DTO.

## 3. Findings ban đầu có bằng chứng

Nguồn các findings là đọc code, chưa tái hiện bằng browser/API thật trong vòng này. P1 = ảnh hưởng dữ liệu hoặc luồng chính; P2 = hợp đồng/UX/chẩn đoán; P3 = maintainability.

| ID | Mức | Bằng chứng | Vấn đề và hướng xử lý |
| --- | --- | --- | --- |
| ATT-01 | P1 | `SessionStudentsTab.tsx:39,177` | Chặn chọn trạng thái đang có kể cả `isRecorded=false`. Học sinh mặc định Absent không thể được xác nhận Absent từ tab này. Chỉ chặn thao tác không đổi khi record đã được lưu; phải có đường ghi nhận Absent thật. |
| ATT-02 | P2 | `SessionStudentsTab.tsx:121` | Không có nhánh `resource.error`. GET lỗi lần đầu có thể hiển thị “No students enrolled yet”; lỗi refetch có thể giữ dữ liệu cũ mà không báo lỗi. Thêm ErrorState/retry và phân biệt stale/error với empty. |
| ATT-03 | P2 | `AttendancePage.tsx:29,67`, `AttendanceWindow.cs:7` | UI route cũ kiểm ngày theo timezone máy, server theo UTC+7. Có thể bật/tắt sai quyền sửa khi ở timezone khác. Không suy quyền từ đồng hồ browser; dùng thông tin quyền/thời gian server trả. |
| ATT-04 | P2 | `App.tsx` route `/mentor/attendance/:sessionId?`, `AttendancePage.tsx:34` | Route nhận sessionId nhưng page không đọc params, luôn khởi tạo lựa chọn rỗng. Deep link không mở đúng buổi. Đọc params, tải detail đúng scope, không phụ thuộc buổi nằm trong 100 dòng đầu. |
| ATT-05 | P2 | `AttendancePage.tsx:40`, `SessionStudentsTab.tsx:27,101` | Chỉ tải 100 sessions hoặc 100 students đầu; tab roster không có paging và đếm summary bằng số dòng hiện có. Có thể giấu dữ liệu và báo thiếu tổng. Dùng paging server, totals có ý nghĩa rõ; kiểm vượt ngưỡng 100. |
| ATT-06 | P2 | `AttendancePage.tsx:73,155,169` | Handler từ chối mọi dòng khi một dòng busy, nhưng UI chỉ disable dòng đó; giáo viên bấm dòng khác có thể không có phản hồi. Đồng bộ chính sách busy: khóa rõ toàn bộ hoặc quản lý pending theo student. |
| ATT-07 | P2 | `SessionStudentsTab.tsx:21,40,51` | Chỉ có một busyStudentId nhưng nhiều dòng vẫn có thể gửi đồng thời; finally của request trước có thể bỏ trạng thái pending của request sau. Dùng pending set theo student hoặc serialization rõ ràng; kiểm cả double-click cùng dòng. |
| ATT-08 | P2 | `RecordAttendanceCommandHandler.cs:116` | Bắt mọi DbUpdateException và báo xung đột. Lỗi constraint khác hoặc hạ tầng bọc trong DbUpdateException có thể bị báo sai 409. Chỉ map concurrency/unique attendance; lỗi khác đi theo middleware và log chuẩn. |
| MAT-01 | P1 | `ClassMaterialsView.tsx:184`, `SessionMaterialsTab.tsx:179` — diff chưa commit | Download mới gọi fetch rồi blob mà không kiểm HTTP status. HTTP 403/404 thường không reject fetch; có thể tải XML/HTML lỗi như tài liệu. Kiểm response.ok, không báo/tải thành công khi lỗi. |
| MAT-02 | P3 | Hai handler download/preview nêu trên | Logic lấy URL, tạo anchor/blob, fallback lặp ở class/session. Sau khi chốt contract, tái sử dụng helper/component phù hợp; không tạo abstraction chung cho toàn app khi chỉ cần trong feature tài liệu. Kiểm popup bị chặn, tên file/extension, CORS, cancel và dung lượng. |

### Bất nhất nghiệp vụ cần quyết định, chưa tự sửa

1. **Đã chốt ngày 07/10/2026:** giữ giới hạn cùng ngày UTC+7; 23:59:59 còn trong cửa sổ, đúng 00:00 ngày kế tiếp Mentor không được sửa. Yêu cầu trực tiếp này thay thế grace period 24 giờ trong AGENTS cho task điểm danh. Commit `fed985f` ngày 13/09 đã đưa luật cùng ngày vào, không phải riêng thay đổi workspace mới. Không đổi backend sang 24 giờ; kiểm hồi quy mốc nửa đêm và bỏ cách tính theo timezone browser. Thời điểm cho ghi lần đầu/trạng thái buổi vẫn cần đối chiếu task nếu muốn thay đổi hành vi hiện có.
2. GET/PUT dùng enrollment Active hiện tại, không xét `EnrolledAt`/`UnenrolledAt` theo buổi. Học sinh chuyển lớp có thể biến mất khỏi roster cũ dù record còn DB; học sinh mới vào có thể xuất hiện ở buổi cũ. Chốt roster lịch sử và quyền đọc lịch sử; không tự mở quyền cho mọi học sinh đã từng học.
3. `isLocked` vừa thể hiện record lock vừa được suy từ thời gian/quyền. Chốt có cần `canEdit`/lý do khóa/deadline riêng để tránh UI đoán. Không thêm schema nếu DTO tính toán đã đủ.
4. Chưa ghi nhận Absent có được tính là vắng trong thống kê không? Không được đánh đồng “chưa điểm danh” với một kết luận vắng đã xác nhận.
5. Ghi chú và lịch sử chỉnh sửa: code lưu recorder và thời điểm ban đầu nhưng chưa chứng minh có lịch sử old/new đầy đủ. Nếu task yêu cầu audit, chốt dữ liệu cần lưu và quyền xem; không tự tạo event/outbox nếu pipeline có sẵn đã đáp ứng.

## 4. Baseline và ownership — làm trước khi sửa

- [ ] Ghi HEAD, worktree, branch và thời điểm; diff staged/unstaged/untracked riêng.
- [ ] Fetch develop khi chuẩn bị đánh giá PR; dùng merge-base để phân biệt code sẵn có, commit nhánh, thay đổi chưa commit. `origin/develop` local không chứng minh remote mới nhất.
- [ ] Lập mapping task/UC/BR → frontend route → API → handler → entity/configuration → test → owner.
- [ ] Đối chiếu mọi tab task liên quan trong Google Sheet; ghi những task không thuộc Hào và dependency chỉ được đọc.
- [ ] Với 7 file dirty: review từng hunk, ghi giữ/sửa/cần hỏi và consumer chịu tác động, không commit toàn bộ vì “cùng frontend”.
- [ ] Phân loại finding: defect confirmed, business decision, maintainability, chưa kiểm chứng. Không dùng số dòng/file lớn làm bằng chứng “code rác”.
- [ ] Mỗi finding cần file:line, điều kiện tái hiện, kết quả mong đợi/thực tế, mức độ, regression test và trạng thái.

## 5. Thứ tự review và triển khai sau khi được duyệt

### R1 — Điểm danh backend

- [x] Chốt giới hạn sửa của Mentor: trong ngày học UTC+7, đóng đúng 00:00 ngày kế tiếp; không chuyển sang 24 giờ.
- [ ] Chốt roster/audit còn mở; cập nhật tài liệu và test cùng hành vi. Báo cáo nghiệm thu không mô tả ngoại lệ quyền quản trị.
- [ ] Review Controller → validator → actor/scope → state/time → enrollments → record → SaveChanges → DTO/error.
- [ ] Không tin studentId/mentorId/role do client tự khai; Mentor khác buổi không được đọc/ghi; Student chỉ đọc bản thân; Coordinator không được ghi nếu chưa được cấp nghiệp vụ.
- [ ] Session không tồn tại, Cancelled, Mentor thay thế, class hoàn thành, Student inactive, enrollment duplicate, vào/ra lớp trước/sau buổi đều có expected behavior rõ.
- [ ] Ghi lần đầu: Absent cũng tạo record thật; unique index chặn hai lần insert; record audit do server cấp.
- [ ] Sửa: ExpectedUpdatedAt bắt buộc cho record tồn tại; stale/missing version conflict; lần đọc lại thấy đúng trạng thái/version.
- [ ] Bảo vệ race giữa thay đổi session/enrollment/quyền và save: xác định consistency cần thiết trước khi chọn transaction/lock; không dùng lock bao trùm tùy tiện.
- [ ] Kiểm SQL translation của query projection trên PostgreSQL, indexes và kế hoạch truy vấn ở quy mô roster thực; unit mock không chứng minh được SQL.
- [ ] Không bắt mọi lỗi thành Conflict; giữ cancellation, log không lộ PII và version/message phù hợp.

### R2 — Điểm danh frontend trong workspace

- [ ] Chọn lớp → buổi → Attendance mở đúng ngữ cảnh; URL reload/back/forward không mất buổi.
- [ ] Dùng roster/component nghiệp vụ chung khi hai route cần cùng hành vi; không copy toàn bộ page vào tab và không import page từ page.
- [ ] Dùng quyền do server quyết định; hiển thị lý do read-only ngắn, không kiểm thời gian riêng theo browser.
- [ ] Phân biệt Not recorded và Absent; thao tác đơn giản, trạng thái pending/saved/failed rõ từng dòng.
- [ ] Chọn chính sách auto-save hoặc Save rõ ràng, không để hai thao tác trùng hoặc nút bấm im lặng.
- [ ] Success chỉ sau response; conflict cho refresh/reload an toàn; network lỗi giữ dữ liệu chưa lưu, không fake success.
- [ ] GET error/retry, empty, loading, refetch và 403 có UI riêng; session list lỗi không thành “chưa có buổi”.
- [ ] Paging/tổng số đúng; chuyển page/session không áp response cũ vào context mới; invalidate các consumer liên quan.
- [ ] Keyboard/focus/accessible label, status không chỉ bằng màu; tên dài và 30–50 học sinh dễ đọc.
- [ ] Kiểm browser ở 375/768/1024/1280/1440/1920 và sweep theo Evon; chưa có ảnh/render thật thì chưa ký nghiệm thu giao diện.

### R3 — Workspace và thay đổi chưa commit

- [ ] `App.tsx`: contained/full-bleed layout chỉ đổi route định sẵn; không phá scroll/navigation của Coordinator hoặc Student.
- [ ] `TeachingWorkspacePage`/`ClassMasterPanel`: class/session selection, drawer/collapse, deep link, page/filter reset, detail chưa nằm trong list và fetch errors.
- [ ] Không hiển thị No sessions nếu request failed hoặc trang hiện tại rỗng nhưng total còn dữ liệu.
- [ ] Shared counters đúng scope, không tính “needs grading” từ status không tương ứng.
- [ ] Bỏ comment mockup sai nghĩa, TODO bỏ dở, code chết sau khi kiểm consumer; không xóa chỉ vì không thấy trên màn chính.
- [ ] Kiểm class Tailwind thực sự có trong cấu hình, không dùng tên utility của phiên bản khác hoặc màu brand không định nghĩa.

### R4 — Tài liệu/folder/thư viện

- [ ] Coordinator upload shared library; Mentor chỉ quản lý kho riêng; Student chỉ access tài liệu được gắn đúng scope.
- [ ] Tạo/rename/delete folder, nested hierarchy, root, cycle, scope ownership, folder pagination và file pagination.
- [ ] Gắn file/folder vào class/session đúng quyền; không upload lại bytes để “tái sử dụng”; detach không xóa original.
- [ ] Trùng tên/bytes: semantics normalization rõ; parallel upload không tạo cloud duplicate; xung đột hiển thị hữu ích.
- [ ] Upload bounds/content/extension, storage journal và compensation; cleanup không xóa asset còn tham chiếu.
- [ ] Download/preview: HTTP status, URL an toàn, expiry, CORS, filename extension, blocked popup và lỗi cloud.
- [ ] Mutation refetch đúng query families; delete cuối trang clamp paging; busy không gây gửi lặp.

### R5 — Import đề và thư viện bài tập

- [ ] Controller/validator/stream limit/file format, quyền class/session/template và idempotency.
- [ ] Import/re-import nhầm file/retry/cancel, stale draft/version, worker claim/reclaim/multi-worker.
- [ ] Word corpus từ nhỏ đến lớn: numbering reset, tables, passages, images, underline, answer keys GV/HS, nhiều kiểu câu hỏi.
- [ ] Không đoán đáp án khi evidence thiếu/ambiguous; đánh dấu cần sửa, không làm mất nội dung silently.
- [ ] Source metadata, question order, options, passages và ảnh khớp snapshot mong đợi; record file thật đã kiểm, không tuyên bố mọi DOCX.
- [ ] Lấy/lưu/xóa template, copy assets, rollback/cleanup ownership; không bỏ lỗi parse metadata rồi xóa mất references.
- [ ] Publish giữ validation dữ liệu cần thiết, không phục hồi checklist review rườm rà từng trang.

### R6 — Làm/nộp/rút/chấm bài

- [ ] Student chỉ truy cập đề được giao đúng lớp; API không lộ correct answers/explanations trước thời điểm cho phép.
- [ ] Renderer dùng chung mentor preview/student; đoạn văn dài/cuộn, nhiều blank, image, option order và keyboard hoạt động.
- [ ] Save draft/autosave, reload, nộp, double-submit/idempotency, deadline UTC, 30–50 người đồng thời.
- [ ] Rút/nộp lại: quyền, attempt count, khôi phục answer, reset score/grade đúng policy; không lộ đáp án qua draft.
- [ ] Grade calculation, precision/max score, penalty policy hiện hành, manual marking, return feedback và grade history/concurrency.
- [ ] Delete assignment đã giao theo quyết định người dùng: đúng dependency và cleanup, xác nhận tác động; không thêm Archive thay cho xóa thật.

### R7 — Clean code và bàn giao

- [ ] Thin controller, interfaces, CQRS folder đúng pattern; không business logic trong shared technical/UI primitives.
- [ ] Validation/API DTO/frontend types/schema consistent; nullability, enum/time/ID conversions và cancellation.
- [ ] Không any/ts-ignore vô cớ, mock fallback, empty handler, swallow catch, secrets/log PII, Result/Wait hoặc query không paging.
- [ ] Refactor duplication có lợi cụ thể, không tạo repository/service/hook generic chỉ để nhiều file hơn.
- [ ] Không snapshot/migration rewrite hoặc đổi dependency/Tailwind ngoài scope; mọi schema change mới được review.
- [ ] Diff review từng hunk lần cuối; chỉ stage file đã duyệt, commit theo nhóm rõ; không tự push/PR trong vòng lập kế hoạch.

## 6. Ma trận test điểm danh phải bổ sung

1. Validator: IDs <= 0, enum invalid, note null/empty/255/256, paging invalid và valid boundary.
2. Query: Mentor đúng/sai, Admin, Student self-only, Coordinator denied, user inactive, session missing/cancelled; thứ tự ổn định, empty/page cuối, >100 students.
3. Record: create cả bốn trạng thái; unrecorded Absent; trim note; actor audit; student khác lớp/inactive/un-enrolled; session missing/cancelled; locked record.
4. Time: trước/mở/đúng biên/sau cửa sổ đã chốt, UTC+7 qua nửa đêm, browser UTC/UTC+7/UTC-5; Admin ngoại lệ.
5. Concurrency: missing/stale/correct token; hai inserts cùng key; hai updates; lỗi DB không-concurrency không bị báo 409; cancelled request không swallowed.
6. Browser: không-record → Absent → reload vẫn recorded; Present/Late/Excused; pending từng dòng; fast clicks; GET/PUT lỗi, retry, conflict; đổi buổi lúc request pending; deep link và back/forward.
7. Lịch sử: enroll/transfer/unenroll trước/sau buổi, xem buổi cũ và correction theo roster đã chốt, không mất lịch sử trong DB hoặc mở sai quyền.
8. Smoke thật khi triển khai: Mentor/Student/Admin scoped fixtures, API thật, 30–50 concurrent operations cùng/khác record; ghi status/latency/errors/record count. Không chạy stress vào DB nhóm nếu chưa xác nhận fixture và giới hạn tải phù hợp hiện tại.

## 7. Checks đã chạy trong vòng này

- `dotnet test backend/tests/Helix.UnitTests/Helix.UnitTests.csproj --filter FullyQualifiedName~Attendance --no-restore --verbosity quiet`: **9 passed, 0 failed**. Có warning CS8604 tại `DuplicateClassCommandHandlerTests.cs:330`, không thuộc attendance; ghi nhận, chưa sửa scope khác.
- `npm run typecheck`: pass.
- `npm run lint`: pass.
- `git diff --check`: pass.
- Chưa chạy full unit suite/build/security/browser/live API/cloud trong vòng này; kết quả vòng cũ không tự thành kết quả hiện tại.
- Chưa xác minh remote develop mới nhất, chưa merge/commit/push.

## 8. Điều kiện kết luận review

Mỗi giai đoạn phải có findings và test evidence riêng. “Không còn code rác” được đánh giá bằng cấu trúc, trách nhiệm, hành vi đúng và test regression; không phải lời hứa 100% không lỗi.

Đạt khi: task mapping đủ; các quyết định nghiệp vụ đã chốt; không còn Critical/P1 trong phạm vi; mọi P2 đã sửa hoặc được chấp nhận rõ; unit/checks pass; browser/API smoke của luồng chính pass; migration/cleanup/concurrency đã kiểm; diff chỉ chứa code được duyệt và không secrets. Nếu chưa kiểm một phần thì ghi pending, không ký nghiệm thu thay.

## 9. Tiến độ sửa và review lại — 07/10/2026

- Đã sửa ATT-01 đến ATT-08: dùng chung SessionStudentsTab cho route riêng và workspace; xác nhận Absent chưa ghi; error/retry; bỏ timezone browser; deep-link/detail độc lập page list; paging roster/session; khóa thao tác rõ khi saving/refetch; ref guard chống double-click; cache record mới; refetch sau 409; mapping lỗi DB theo loại/constraint.
- Summary ghi rõ counts trên trang, không đếm unrecorded là Absent đã xác nhận. Không đổi roster lịch sử khi chưa chốt nghiệp vụ.
- MAT-01/MAT-02 phần download: dùng chung helper trong feature materials, kiểm HTTP status trước đọc blob, cleanup anchor/object URL trong finally; lỗi network/CORS được báo thay vì fallback tải mù. Preview/popup và metadata filename còn cần smoke với cloud thật.
- Test bổ sung 16 cases backend; full suite **1.230 passed, 0 failed**. Warning CS8604 test Classes đã có từ trước vẫn được ghi nhận, không sửa phần khác.
- Browser regression mới `frontend/scripts/attendance.browser.mjs`: API giả lập, không ghi DB/cloud; kiểm deep link khi session ngoài trang list, Absent lưu/reload, paging >100, GET error, 409/retry, browser timezone khác Việt Nam và viewport 375/768/1440.
- Download unit: `node --experimental-strip-types --test scripts/material-download.unit.test.mjs`: **3 passed**.
- Typecheck, ESLint và build đã pass trong vòng sửa; chạy kiểm cuối sau lần chỉnh 409 trước bàn giao.
- Review diff vòng hai: chưa thấy migration/schema thay đổi; không stage/reset các file của người dùng; không thêm dependency; không đưa skill local vào repo. R3–R7 đầy đủ vẫn là kế hoạch chưa nghiệm thu, không coi lượt sửa attendance này là review xong toàn bộ module.
- Chưa nghiệm thu browser nối API/database/cloud thật hoặc tải đồng thời trong vòng này. Chưa commit/push.

## 10. Luật chuyển lớp và sửa điểm danh — 07/10/2026

### Đã triển khai

- Coordinator chuyển học sinh bằng `POST /api/enrollments/transfer`; nút Transfer tại danh sách học sinh của lớp, chọn lớp đích có phân trang. Chỉ chuyển giữa các lớp cùng course, còn chỗ và chưa hoàn thành/lưu trữ.
- Không có hạn chuyển cấu hình riêng: được chuyển trước giờ bắt đầu buổi đầu tiên chưa hủy của **cả lớp nguồn và lớp đích**; đúng giờ bắt đầu trở đi bị từ chối. Lớp chưa có buổi học chưa đóng hạn chuyển. Buổi Done cũng đóng chuyển, tránh dữ liệu lịch không nhất quán.
- Enrollment nguồn chuyển sang Transferred; tạo enrollment mới ở lớp đích, giữ các enrollment cũ và các record học tập. Không xóa record điểm danh/điểm/bài nộp.
- Transaction khóa class theo thứ tự ID, khóa session/enrollment liên quan; batch enrollment dùng cùng khóa capacity. Kiểm lại actor, lịch và enrollment sau khi lấy khóa. Notification realtime của batch chạy sau commit.
- Điểm danh khóa actor/session/enrollment trước khi kiểm lại quyền và ghi. Giữ optimistic concurrency record; chỉ mapping đúng lỗi concurrency/unique attendance thành 409, không che lỗi database khác.
- DTO điểm danh có `ServerNow`/`EditableUntil`. UI tự khóa tại nửa đêm Việt Nam theo thời gian server, tải lại khi focus/visibility thay đổi; không dùng timezone browser để quyết định quyền.
- Thêm nhập/sửa ghi chú tối đa 255 ký tự sau khi đã ghi điểm danh; hiển thị ghi chú kể cả ở chế độ chỉ đọc. Conflict không tự ghi đè; giữ nội dung đang nhập và yêu cầu xem lại record. Bảng hẹp cuộn trong khung và ghim tên học sinh, tránh bóp nút thành một cột rất dài.
- Không thêm dependency hoặc migration; giữ các thay đổi ngoài phạm vi đang có tại máy.

### Evidence và phần chưa nghiệm thu

- Full backend unit suite sau vòng sửa: **1.261 passed, 0 failed**. Thêm 25 cases transfer (validator, biên giờ UTC+7, cancelled/Done, capacity, quyền, chờ khóa, lịch sử enrollment) và 6 cases attendance (server deadline, hết ngày/chuyển mentor/hủy buổi/thay đổi enrollment hoặc actor lúc chờ khóa).
- Browser attendance với **API giả lập**: pass tại 375/768/1440, timezone America/New_York; deep-link, Absent xác nhận, ghi chú, reload, pagination, GET lỗi, 409/retry, tự khóa sau timeout. Đã xem screenshot mobile; sửa bảng bị ép các nút xếp dọc. Không coi mock API là bằng chứng ghi database thật.
- Material download unit: **3 passed**. Typecheck, ESLint và production build được chạy lại; `git diff --check` pass.
- Warning CS8604 tại test Classes đã có từ trước vẫn còn; không sửa module khác để che warning.
- **Pending:** browser transfer nối API thật; xác minh SQL locking/multi-request trên PostgreSQL thật. Unit test callback không chứng minh hoạt động row lock thực tế.
- **Pending roster lịch sử:** luật chuyển mới ngăn chuyển sau khi lớp bắt đầu nhưng không phục hồi roster dữ liệu cũ, không xử lý việc drop/enroll sau buổi học. GET roster vẫn lấy Active hiện tại; chưa có snapshot roster, không kết luận đã sửa hoàn toàn ATT lịch sử.
- Không commit/push trong lượt triển khai này; cần review phần pending riêng trước khi ký nghiệm thu toàn luồng.

## 11. Kiểm chứng thực tế trước khi tạo nhánh điểm danh — 07/10/2026

- Chạy host kiểm thử cục bộ với controller, authentication, validation, handler và PostgreSQL đang cấu hình thật; không chạy migration hoặc background jobs. Chỉ tạo tài khoản/lớp/buổi/enrollment thử riêng, không sửa dữ liệu nghiệp vụ có sẵn và không ghi cloud.
- Tám request tạo cùng record: đúng một thành công, bảy trả 409; tám request sửa cùng version: đúng một thành công, bảy trả 409. Kiểm DB không có record trùng.
- Hai request chuyển vào lớp chỉ còn một chỗ: một thành công, một 409; kiểm lại capacity trong DB. Chuyển từ lớp đã bắt đầu bị 409. Student không thể ghi điểm danh và chỉ đọc record của chính mình.
- Browser Chrome nối API thật, không mock: đăng nhập bằng mật khẩu, refresh cookie, đổi trạng thái, thêm ghi chú, reload vẫn giữ dữ liệu, khóa buổi tương lai; viewport 375/1440, timezone America/New_York, không overflow toàn trang hoặc JavaScript page error. Harness thử phải đổi sang trạng thái khác khi record đã chọn trạng thái đó, không click nút selected đang disabled.
- Đã xem screenshot mobile; bảng cuộn ngang trong khung, không ép các nút thành cột dài. Harness, credentials và ảnh nằm trong `artifacts/` bị gitignore, không đưa vào commit.
- Host đã dừng và cleanup thành công: chỉ xóa record/audit/refresh token của fixture vừa tạo. Không có file cloud cần xóa.
- Một lần khởi động thử gặp lỗi kết nối transient trước khi tạo fixture; chạy lại thành công. Đây không phải bằng chứng môi trường không bao giờ gián đoạn.
- Phạm vi trên là smoke/concurrency ngắn, không phải soak/load 30–50 người. Browser chuyển lớp chưa kiểm riêng. Roster lịch sử vẫn pending như mục 10; không tuyên bố nghiệm thu toàn bộ project hoặc mọi tình huống lịch sử.
- Tách riêng 21 file attendance/transfer/test/documentation sang worktree dựa trên `origin/develop` (`4899492`), áp patch ba chiều không conflict; không mang theo các thay đổi materials/workspace/router khác đang có ở máy.
- Trên bản ghép với develop: full backend unit **1.348 passed, 0 failed, 0 skipped**; frontend typecheck, ESLint, production build và kiểm Prettier các file frontend trong scope đều pass; browser regression API giả lập pass 375/768/1440; security mitigation regression hiện có **22 passed**. Build còn cảnh báo chunk lớn ở CoordinatorMonitoring ngoài scope. `npm ci` vẫn báo advisory dependency chung; regression mitigation pass không đồng nghĩa npm audit sạch.
- Kiểm API/browser thật ở trên chạy trước bước tách worktree; bản ghép với develop đã chạy lại unit/build/browser giả lập, không gọi lại DB thật. Không coi hai loại evidence này là một kiểm thử end-to-end trên cùng bản build.

## 12. Review bổ sung sau commit — 07/10/2026

- Phát hiện và sửa mất lịch sử ở batch enrollment: khi ghi danh lại, tạo kỳ enrollment mới thay vì đổi trạng thái và xóa UnenrolledAt/TransferredToClassId của row cũ. Thêm hai regression cases cho Dropped và Transferred. Full unit suite sau sửa: **1.350 passed, 0 failed, 0 skipped**.
- Chạy lại host API từ chính worktree attendance dựa trên develop, nối PostgreSQL thật; 8 creates cùng key và 8 updates cùng version vẫn chỉ một request thành công mỗi nhóm. Chạy **50 request ghi điểm danh đồng thời vào 50 học sinh khác nhau**: 50 HTTP 200, tổng batch **7.140 ms**, kiểm DB đủ record, không trùng. Đây là burst của thao tác Mentor, không phải mô phỏng 50 tài khoản Student làm/nộp bài hoặc soak nhiều worker.
- Kiểm lại phân quyền Student, deadline transfer và hai transfer tranh một chỗ trên API thật: pass. Browser nối API thật từ frontend worktree này pass 375/1440: login/refresh cookie, thay trạng thái, ghi chú, reload, future-session lock, không page error hoặc overflow toàn trang.
- Đã dừng host và cleanup thành công các fixture riêng; không migration, cloud write hoặc sửa record có sẵn. Credential tạm không đưa vào Git.
- Roster lịch sử: chưa sửa. Đang giải thích/chờ chốt danh sách theo thời điểm buổi học hay Active hiện tại; không tự tạo snapshot hoặc thay đổi quyền xem dữ liệu lịch sử.
- Sửa bổ sung trong mục này chưa commit/push; commit `6b05404` là bản đã push trước review này.

## 13. Luật tự nghỉ và tự bổ sung vắng — 07/10/2026

- Người dùng chốt: tự bỏ học không loại học sinh khỏi roster; các slot đã diễn ra tiếp tục có nghĩa vụ điểm danh/vắng. Không áp dụng đề xuất bỏ các slot sau khi tự nghỉ. `Dropped` vẫn được giữ cho attendance; transfer thực tế trước khóa học kết thúc nghĩa vụ ở lớp nguồn.
- Dùng một truy vấn roster chung cho GET, ghi/correct attendance và finalizer. Học sinh nhập học sau lúc bắt đầu slot không bị tạo vắng lùi; kỳ enrollment lặp không làm trùng học sinh; record đã có vẫn được giữ cho lịch sử. Không tạo snapshot/migration.
- Worker xử lý theo keyset 20 slot/lượt; kiểm lại thời gian, cancellation và enrollment dưới khóa. Sau giờ kết thúc slot chưa hủy, chỉ thêm record Absent còn thiếu; ON CONFLICT DO NOTHING giữ nguyên kết quả Mentor và an toàn khi chạy lại/nhiều instance. Không giả RecordedBy là tài khoản Mentor. Trạng thái tương lai không tính vắng. Quét catch-up nhanh hơn vòng idle 30 giây; không cam kết tức thì nếu backlog hoặc DB gián đoạn.
- Thống kê Coordinator nhận diện Absent có RecordedAt do hệ thống tạo dù RecordedBy null; eligibility attendance thống nhất với tự nghỉ. Không đổi eligibility assignments hoặc giao diện/dashboard khác.
- Full suite trên worktree attendance dựa develop: **1.375 passed, 0 failed, 0 skipped**. Bổ sung test roster, late enrollment, lịch sử, midnight metadata, tất cả trạng thái đã ghi, replay, tự nghỉ/transfer, session đổi lúc chờ lock và batching; test báo cáo auto-Absent không bị tính thành unrecorded.
- PostgreSQL thật: 50 writes đồng thời vào 50 học sinh pass (batch **9.517 ms**); 8 creates/8 stale updates và transfer tranh chỗ pass. Bốn handler finalization với DbContext/transaction riêng chạy đồng thời chỉ tạo một record còn thiếu; kiểm self-withdrawal, no future/no late-enrollment absence, không ghi đè kết quả cũ. Query session được giới hạn bằng global filter **chỉ fixture IDs** trong harness, không backfill dữ liệu nhóm.
- Browser nối API thật: một lượt timeout đợi thông báo lưu; hai lượt chạy lại pass 375/1440, login/refresh, đổi trạng thái, note/reload, khóa tương lai, không page error/overflow. Chưa khẳng định đã tìm được nguyên nhân timeout ban đầu. Không sửa frontend trong vòng này.
- Host đã dừng và cleanup fixture thành công; credentials tạm đã xóa. Không chạy worker trên toàn database nhóm. Chưa kiểm soak dài hoặc worker process restart/failover production; dữ liệu enrollment từng bị legacy overwrite không thể tự tái dựng đầy đủ.
- Thay đổi này còn ở working tree, chưa commit/push. Thư mục `helix-attendance-review-20261007` chứa bản đầy đủ dựa develop; đã đồng bộ attendance vào `helix`. Hai file monitoring mới của develop không tồn tại ở nhánh IDE cũ nên được giữ/sửa chỉ trong worktree develop, không chép nguyên module của người khác vào nhánh cũ.
- Full suite tại thư mục IDE `helix` sau đồng bộ: **1.286 passed, 0 failed, 0 skipped**; warning CS8604 của DuplicateClassCommandHandlerTests đã có từ trước, ngoài scope. Số test khác worktree develop vì baseline/module ở hai nhánh khác nhau, không cộng hai số thành một suite.

## 14. Hai trạng thái và mở đúng giờ slot — 07/10/2026

- Yêu cầu mới thay thế quy tắc đầu ngày: Mentor chỉ ghi/correct từ StartTime của slot đến trước 00:00 ngày kế tiếp theo UTC+7. Exact start được phép; trước start một giây và exact midnight bị từ chối. GET và PUT dùng chung AttendanceWindow, recheck bên trong transaction.
- API validation và input frontend chỉ nhận Present/Absent; UI chỉ hiện hai nút và hai bộ đếm. Giữ enum/schema và dữ liệu Late/Excused lịch sử để không đổi kết quả cũ hoặc phá contract đọc; không tự backfill/chuyển đổi các record này.
- DTO bổ sung EditableFrom; màn đang mở tự refetch tại giờ bắt đầu và khóa cục bộ ở midnight, refresh khi focus/visibility. Mobile đổi roster thành các dòng có nút trực tiếp dưới tên; desktop giữ bảng. Đây là sửa component theo Evon UI/UX, không redesign shell hay sửa component chung.
- Full unit suite worktree develop: **1.386 passed, 0 failed, 0 skipped**; bản IDE sau đồng bộ: **1.297 passed, 0 failed, 0 skipped**. Warning CS8604 ở test DuplicateClass vẫn ngoài scope. Typecheck, ESLint toàn frontend và production build đạt; build vẫn cảnh báo chunk lớn của module monitoring chung.
- PostgreSQL/API thật: 8 creates cùng key, 8 updates cùng version, burst 50 writes đạt; burst 8.978 ms. **Soak giới hạn 3 phút: 12 đợt × 50 versioned updates = 600 HTTP 200, không lượt ghi lỗi**. Không gọi đây là soak dài hoặc tải 50 tài khoản Student.
- Bốn handler finalization đồng thời và bốn BackgroundService thực chạy dưới scope fixture đạt: đúng một missing absence. Stop/dispose rồi dựng worker mới catch-up đạt. Ngắt transaction sau INSERT trước commit rollback sạch; retry tạo đúng một record. Kiểm API slot cùng ngày chưa bắt đầu 10 phút: roster locked, PUT 409 đúng attendance window.
- Browser nối API/database thật: các lượt cuối đạt Present/Absent, HTTP response 200, note, reload, khóa trước start và viewport 375/1440. Synthetic browser 375/768/1440 kiểm thêm exact-opening refetch, midnight lock, paging, GET error và conflict/retry. Hai timeout phát sinh trong script mới do fixture chưa set IsLocked và assertion còn chờ nhãn cũ; đã sửa fixture/assertion, không nới luật production để làm test pass. Timeout toast từ vòng trước chưa tái hiện; **không kết luận đã xác định nguyên nhân cũ**.
- Probe Evon đã chạy trên route có login thật; phát hiện nút bị khuất trên mobile và đã sửa/kiểm ảnh lại. Các cảnh báo shell/search/contrast/pagination/component chung không sửa vì ngoài scope. SignalR 404 trong probe là harness không map hub, không phải chứng cứ app production hỏng. Không tuyên bố probe toàn app sạch.
- Harness chỉ thao tác fixture riêng, không migration/cloud write hoặc kích hoạt worker backfill toàn DB nhóm. Chưa thử kill cưỡng bức process, network partition, DB failover hoặc soak nhiều giờ; **không ký nghiệm thu production tuyệt đối**. Code mới chưa commit/push.


## 15. Điều tra timeout browser gốc — 07/10/2026

- Đã truy xuất log gốc tại 13:47:24 UTC (20:47:24 UTC+7): `locator.waitFor: Timeout 30000ms exceeded` ở `artifacts/attendance-live/browser.mjs:29`, đang chờ đúng chuỗi `Attendance saved for Attendance student 1.`. Đây là timeout assertion UI; log không chứng minh một request HTTP/SQL đã timeout.
- Bản script tại thời điểm đó chỉ click rồi chờ toast thành công; không lưu request/response, lỗi transport, screenshot lúc thất bại hoặc trace. Listener HTTP lỗi được bổ sung **sau** lần thất bại. Vì vậy không thể khôi phục status/body của lần cũ hoặc phân biệt request không gửi, HTTP lỗi, transport lỗi và toast không xuất hiện. Không quy kết cho DB, worker, HMR, tải đồng thời hoặc race từ bằng chứng này.
- Diagnostic harness machine-local/ignored đã được tăng khả năng quan sát: timeline method/path/status/timestamp (không ghi cookies/token/password), lỗi request, chờ PUT trước click, assert response trước toast; kiểm chính tiến trình Vite mới khởi động thay vì nhận nhầm server có sẵn; chờ có action enabled trước chọn trạng thái. Đây là cải thiện test, không phải bằng chứng đã sửa root cause production.
- Chạy mới với login/API/PostgreSQL thật ở 375/1440: Present/Absent, note, reload và pre-start lock đạt; bốn PUT trả HTTP 200, thời gian từ request đến response lần lượt 1.335/1.582/2.090/1.526 ms. Burst 50 distinct writes: 50 thành công, 9.204 ms toàn batch; concurrent create/stale update, finalizers và transaction rollback/retry đạt.
- Fault injection **chỉ ở browser test**: một PUT được trả 409 có kiểm soát và một PUT bị abort `internetdisconnected`, mỗi loại ở cả 375/1440. UI hiện alert, không có success toast; harness nhận diện được 409/transport failure thay vì chỉ đợi success-toast timeout. Không coi đây là kiểm DB outage/network partition thật hoặc bằng chứng nguyên nhân timeout cũ.
- Kết luận: xác định được điểm lỗi và thiếu sót observability của test gốc; **root cause của sự kiện cũ vẫn chưa thể xác nhận** do không có telemetry tại thời điểm xảy ra. Không ghi “đã fix timeout cũ” hoặc ký production tuyệt đối từ rerun. Vòng này không đổi code ứng dụng, không commit/push, không đụng thay đổi ngoài scope.
