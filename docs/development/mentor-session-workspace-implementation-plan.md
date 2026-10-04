# Kế hoạch triển khai Mentor workspace và luồng bài tập — giao cho Anti

Ngày khảo sát: 03/10/2026. Baseline: `feature/DE180444/exercise-review-hardening`, commit `c7ed958`; worktree sạch trước khi thêm tài liệu này.

Đây là kế hoạch triển khai, không phải báo cáo đã code/test xong. Các thiết kế API/schema ghi là **đề xuất** chưa tồn tại ở baseline. Anti phải đối chiếu lại HEAD trước khi sửa.

## 1. Chỉ thị thực hiện

Bạn là kỹ sư chịu trách nhiệm triển khai trọn luồng, không chỉ dựng giao diện. Đọc toàn bộ tài liệu này trước khi sửa code. Làm theo từng giai đoạn, kiểm tra mỗi giai đoạn rồi tiếp tục. Không báo hoàn thành khi mới có ảnh chụp, dữ liệu mock hoặc nút bấm chưa nối API.

Mục tiêu: Mentor chọn lớp, chọn buổi học, quản lý nội dung/tài liệu/bài tập/học sinh trong cùng ngữ cảnh; tạo đề từ Word/PDF, tạo thủ công hoặc lấy từ thư viện; giao bài với deadline; học sinh làm/nộp bài; Mentor chấm và trả kết quả.

Ảnh được người dùng chọn:
Ảnh là bố cục ba vùng **My classes | Sessions | nội dung buổi học**, không phải phương án lịch tuần thay thế. Không tự đổi sang thiết kế khác và không yêu cầu người dùng chọn lại bố cục này.

Phạm vi “tất cả màn hình”: toàn bộ màn liên quan luồng dạy/học và bài tập nêu ở mục 5. Không redesign Admin, Coordinator, nhập học, tài khoản hoặc module người khác ngoài những contract dùng chung thật sự cần thay đổi. Với shared component phải kiểm tra các consumer.

Ràng buộc:

- Giữ kiến trúc React/TypeScript/Tailwind và .NET CQRS hiện tại. Không dựng app thứ hai, không tạo `v2`, `new`, `final` page để bỏ lại trang cũ.
- UI tiếng Anh; tài liệu, đề và câu trả lời giữ nguyên ngôn ngữ nguồn.
- Dễ dùng cho giáo viên lớn tuổi: nhãn rõ, icon có chữ (`lucide-react`), một thao tác chính nổi bật, hướng dẫn ngắn đúng chỗ.
- Không phục hồi checkbox “đã kiểm từng trang”, ghi chú coverage bắt buộc hoặc bước approve riêng chỉ để được publish. Giữ kiểm tra dữ liệu cần thiết để học sinh thực sự làm/nộp/chấm được.
- Người dùng đã yêu cầu xóa bài thật, không thêm Archive thay thế. Giữ cơ chế xóa hiện tại, xác nhận rõ tác động trước khi xóa, xử lý cleanup file đúng quyền sở hữu.
- Không tự mở quyền Mentor đổi lịch học; không tự bật nộp trễ hoặc chính sách điểm mới.
- Không commit secrets, dữ liệu học sinh, file Word của trường hoặc ảnh kiểm thử chứa tài khoản thật.
- Không tự merge vào develop. Commit/push/PR theo yêu cầu bàn giao hiện hành, không coi tài liệu này là lệnh triển khai production.
- Mọi nút, dropdown, form trong phạm vi phải có logic/API thật, xử lý lỗi và quyền đầy đủ; không áp dụng ví dụ "handler rỗng" của tài liệu thiết kế cho sản phẩm thật.

## 2. Quy chuẩn và bằng chứng hiện trạng

Đọc `AGENTS.md`, `docs/development/frontend/frontend.md`, `.agents/skills/frontend/SKILL.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`.

**Quy chuẩn thiết kế UI/UX**:
Chỉ dùng **DUY NHẤT** skill thiết kế Evon UI/UX (`ui-ux`) và các tài liệu tham chiếu (`references/`). Không áp dụng hoặc pha trộn `design-taste-frontend` và `redesign-existing-projects`, kể cả khi tài liệu kế hoạch cũ có nhắc tới chúng. Chỉ dẫn mới này thay thế hoàn toàn phần chọn skill thiết kế trước đây.

Tái sử dụng các token và component HELIX thật trong `tailwind.config.js` và `index.css`:
- Palette: `brand-50..950` (xanh thương hiệu), `accent-100..700` (cam nhấn), `ink`, `ink-muted`, `ink-subtle`, `surface`, `surface-muted`, `line`, `line-dark`, `border`, `input`, `ring`. Tuyệt đối không dùng class tự tưởng tượng như `brand-orange` khi cấu hình chỉ có `accent`.
- Controls & Radius: Giữ nguyên token thật của repo (`--radius-sm: 4px`, `--radius: 6px`, `--radius-lg: 8px`). `rounded-lg` là 8px. Không đổi global token CSS làm ảnh hưởng các màn hình khác ngoài scope.
- Thao tác nguy hiểm: Nút xóa bài tập, xóa template, gỡ file dùng nền mờ `rose-500/10`, chữ `rose-700`, kèm ConfirmDialog rõ ràng.

| Bằng chứng trong repo | Hiện có | Việc cần làm |
| --- | --- | --- |
| `frontend/src/features/mentor/pages/MyClassesPage.tsx` | Danh sách lớp, tìm kiếm/phân trang | Chuyển thành vùng chọn lớp trong workspace |
| `.../mentor/pages/ClassDetailPage.tsx` | Bảng sessions, nút đi `/mentor/session` làm mất ngữ cảnh lớp | Giữ class/session trong URL, vào thẳng workspace |
| `.../mentor/pages/SessionDetailPage.tsx` | Dropdown 100 sessions đầu; form teaching details; gắn/gỡ materials | Thay điều hướng, không giới hạn ngầm 100 buổi; tái sử dụng API |
| `frontend/src/features/sessions/pages/WeeklyTimetablePage.tsx` | Lịch dùng chung theo role | Tái sử dụng và nối deep link, không xây lịch thứ hai |
| `backend/src/Helix.Domain/Entities/Session.cs` | ClassId, MentorId, ngày/giờ, notes, links, materials | Chưa có Title/topic riêng để hiển thị như ảnh |
| `backend/src/Helix.Domain/Entities/Assignment.cs` | Bài tập thuộc ClassId, deadline, trạng thái | Chưa có SessionId; cần liên kết buổi học nullable |
| `backend/src/Helix.Domain/Entities/AssignmentExercise.cs` | Source, bản đề JSON, import status gắn AssignmentId | Chưa là thư viện đề độc lập |
| `.../Features/Assignments/AssignmentAccess.cs` | Quyền bài tập theo mentor của lớp | Không thay bằng kiểm tra frontend |
| `.../Features/Sessions/SessionAccess.cs` | Quyền teaching details theo mentor buổi; lịch theo Coordinator | Không nhập hai phạm vi quyền thành một |
| `.../Commands/UpdateAssignment/UpdateAssignmentCommandHandler.cs` | Chỉ sửa Draft | Đổi deadline sau publish cần command riêng |
| `.../Commands/ChangeAssignmentStatus/ChangeAssignmentStatusCommandHandler.cs` | Publish có kiểm tra đề và gọi đường approve sẵn có | UI gọi publish thật; không tái tạo cơ chế approve rườm rà |
| `frontend/src/features/exercises/api/exercisesApi.ts` | Import, review, save, retry, response, submit | Tái sử dụng; mở rộng có kiểm soát |
| `frontend/src/components/common/AnswerQuestion.tsx`, `ExerciseText.tsx` | Renderer câu hỏi, đoạn đọc dài, ảnh, ô điền | Mentor preview và Student tiếp tục dùng chung |
| `.../Features/Classes/Common/ClassTemplateContentCopier.cs` | Đã copy assignment, attachments, source exercise và page images bằng storage copy | Tái sử dụng phần logic phù hợp; kiểm tra đủ question crops và cleanup trước khi mở rộng cho library |
| `docs/development/exercise-hope-corpus-progress.md` | Ghi rõ mức hỗ trợ và giới hạn corpus | Không biến redesign thành tuyên bố import mọi Word chính xác |

Lưu ý ảnh minh họa có số học sinh lớp B2 là 28 nhưng mẫu số bài nộp là 30. Không copy các số này; thống nhất cách tính từ backend. `SessionStatus` thật là Upcoming/Done/Cancelled, không gửi `Completed` lên API chỉ vì ảnh ghi Completed. AssignmentStatus thật là Draft/Published/PastDue/Closed.

## 3. Thiết kế luồng và URL

```text
My classes → chọn lớp → chọn buổi → Overview / Materials / Exercises / Students
                                          ↓ Exercises
                   Upload Word/PDF | From library | Create manually
                                          ↓
                          Editor ↔ Student preview
                                          ↓
                       Publish: tên + deadline → giao bài
                                          ↓
                 Student mở bài → làm/lưu → nộp → kết quả
                                          ↓
                 Mentor xem bài nộp → chấm → trả kết quả

Exercise library → tạo trực tiếp (upload/manual) / lưu từ đề có sẵn → Use in session → bản bài tập riêng
Calendar → chọn buổi → cùng workspace, cùng class/session
```

Route canonical: `/mentor/classes/:classId/sessions/:sessionId?tab=exercises`.
- `/mentor/classes` là điểm vào; `/mentor/classes/:classId` tự động chọn buổi sắp tới (Upcoming) gần nhất hoặc hiện màn hình chọn buổi.
- `/mentor/exercise-library` là thư viện đề mẫu; editor bài đã giao giữ `/mentor/assignments/:assignmentId/exercise`.
- ClassId/sessionId/tab nằm trong URL. Tìm kiếm, trang danh sách và tuần lịch dùng search params khi cần phục hồi Back/Forward.
- API xác thực session thuộc class; URL sai cặp không được hiển thị nội dung của lớp khác.
- Legacy `/mentor/session/:sessionId` tải session để lấy classId rồi replace sang URL mới. Không redirect với chuỗi literal `:sessionId`.
- `/mentor/session` chuyển về chọn lớp/buổi. Link cũ assignments/materials/grading vẫn hoạt động; là màn tổng hợp, không được thành ngõ cụt.
- Editor mở từ buổi học phải có breadcrumb quay đúng lớp/buổi/tab. Return URL chỉ chấp nhận route nội bộ phù hợp.
- Back/Forward/reload/tab mới phải phục hồi đúng context; đổi lớp reset session, page, selection và cache key liên quan.
- Có unsaved-change guard (`useUnsavedChanges`) khi rời editor/form. Không mất nội dung do background refetch.

## 4. Bố cục và hành vi chung (Áp dụng Evon UI/UX)

Desktop rộng: header HELIX hiện có; vùng lớp khoảng 220–260 px, vùng sessions 220–280 px, vùng nội dung `minmax(0,1fr)`.

- **Từ khoảng 1280 px**: ba vùng như ảnh.
- **1024–1279 px**: vùng lớp thu thành selector/drawer phía trên, giữ sessions + nội dung.
- **Tablet/mobile (< 1024 px)**: lớp và buổi chọn gọn phía trên; nội dung chiếm toàn chiều ngang.
- **Cuộn trang**: Nội dung dài cuộn tự nhiên. Không giấu scrollbar để che overflow; tránh 3 thanh cuộn cạnh nhau hoặc modal lồng modal. Vùng sidebar chỉ cuộn riêng khi thực sự cần, có header và footer phân trang rõ.
- **Typography & Touch**: Body 14–16 px, câu hỏi học sinh tối thiểu khoảng 16 px; nút/chạm tối thiểu 40–44 px; contrast rõ (WCAG AA), focus ring (`ring-brand-600/20`), trạng thái không chỉ phân biệt bằng màu mà luôn có nhãn text đi kèm icon.
- **Heading**: Tiêu đề tối đa khoảng 24–28 px desktop, không chiếm nửa màn. Nền `bg-slate-50/surface-muted`, panel trắng `bg-white`, viền nhẹ `border-line`; màu nhấn xanh cho selection (`brand-600`), cam cho CTA chính (`accent-500/600`).
- **Tên bài/lớp dài**: wrap hợp lý; không truncate câu hỏi, hướng dẫn quan trọng hoặc deadline. Full title vẫn tiếp cận được nếu list rút gọn.
- **Trạng thái UI**: Loading (skeleton khớp layout)/empty/error/forbidden/not-found/busy/conflict đầy đủ. Không thay lỗi API bằng empty list. Nút thất bại giữ nguyên form để sửa/retry.
- **Phân trang server**: Mọi danh sách không giới hạn đều phân trang server (mặc định 20 bản ghi); reset page khi đổi filter, clamp khi xóa item cuối trang. Không tải 100 bản ghi rồi coi là tất cả.

## 5. Đặc tả từng màn hình

### M01 — My classes / workspace shell

- Cột lớp: search theo tên, tên lớp, khóa học ngắn, số học sinh có label/tooltip; selected state rõ.
- Tái sử dụng dữ liệu lớp được phép xem; không tin `mentorId` client để phân quyền. Không tải mọi session/bài tập của mọi lớp một lượt.
- Cột buổi: ngày, giờ, trạng thái, chọn lọc upcoming/all/completed tương ứng enum thật (`SessionStatus`: Upcoming/Done/Cancelled); phân trang rõ. Không dùng index trong trang làm “Session 05”. Hiển thị Thứ, Ngày, Giờ ổn định.
- Panel phải: breadcrumb lớp/buổi; tiêu đề; ngày/giờ; status; Join class khi có quyền/link hợp lệ; tabs: Overview, Materials, Exercises, Students.
- Không có lớp: empty state ngắn. Có lớp chưa có buổi: vẫn truy cập được bài tập cấp lớp/tài liệu, không tự tạo buổi.
- Bài tập cũ `SessionId=null` nằm ở mục rõ “Class assignments”, không mất khỏi UI và không bị gán vào một buổi ngẫu nhiên.

### M02 — Overview

- Hiển thị topic, ngày/giờ, mentor, meeting link, recording, notes. Nội dung dài đọc được; chỉnh sửa bằng panel gọn với Save/Cancel qua `PUT /api/sessions/{id}/teaching-details`.
- Chỉ mentor buổi được sửa teaching details/complete theo backend hiện hành. Date/time là read-only với Mentor.
- Join class dùng cơ chế thời gian/quyền hiện tại; không lấy URL private bị backend che và dựng lại phía client.
- Bổ sung `Session.Title`, nullable cho dữ liệu cũ; fallback `Session · <date>`. Không tự lấy câu đầu Notes làm tên chính thức.

### M03 — Materials

- Danh sách tài liệu gắn buổi: tên, loại, kích thước nếu contract có, Open/Download. Thêm từ thư viện materials hiện tại hoặc upload qua API hiện có rồi gắn buổi qua `POST /api/sessions/{id}/materials/{materialId}`.
- “Remove from session” (`DELETE /api/sessions/{id}/materials/{materialId}`) chỉ gỡ liên kết, khác “Delete file”. Không xóa vật lý file dùng ở buổi khác.
- Gắn trùng được xử lý đúng constraint/response; upload thành công nhưng attach lỗi cho retry attach, không upload lại vô hạn.
- Tách tài liệu học học sinh được tải với source đề GV chứa đáp án. Không tự đính kèm source import vào Materials công khai.
- Có tìm kiếm/phân trang ở picker; không select 100 item rồi mất các tài liệu còn lại.

### M04 — Exercises theo buổi

- Header gọn: From library, Upload Word/PDF, Create manually. Tên nút file phải phù hợp loại thực sự hỗ trợ.
- Mỗi row: tên, trạng thái, số câu nếu backend có, deadline; CTA chính theo trạng thái.
- Draft: “Continue editing”. Published/PastDue/Closed: “View submissions”. Menu phụ: Details/deadline, Duplicate khi có endpoint, Close/Reopen đúng state, Delete.
- Không ẩn nút chỉnh câu hỏi sau menu “Manage”. Không trộn Files (attachments) với Replace source file (đề import).
- Hiển thị số đã nộp từ backend, đếm học sinh/bài hiện hành đúng policy; không đếm số attempt thành số học sinh.
- Chuyển buổi học hoặc đưa bài tập về bài tập chung của lớp (`SessionId = null`) **chỉ áp dụng cho bài ở trạng thái Draft**. Bài đã giao (Published, PastDue, Closed) giữ nguyên liên kết buổi học ban đầu để bảo toàn lịch sử và bài làm của học sinh.
- Một session có nhiều bài. Cùng tên không được coi là cùng ID. Assignment cũ không session vẫn truy cập qua Class assignments.

### M05 — Upload / tạo đề

- Khi bắt đầu từ session, class/session lấy từ ngữ cảnh, không bắt chọn lại. Bước đầu ưu tiên chọn file; title có thể gợi ý từ filename và sửa được.
- Form ngắn: Title, Skill area, Deadline + file, class/session đã điền tự động.
- Deadline vẫn chỉnh ở bước publish. Đưa setting ít dùng vào Options với default hợp lệ hiện có.
- Sau tạo draft, upload vào ID đó. Upload lỗi giữ draft và retry đúng ID, không tạo bản sao. Hủy không tự xóa bản nháp đã có nội dung.
- Tiến trình phân biệt Uploading / Queued / Converting / Ready / Failed. Upload 100% không có nghĩa chuyển đổi hoàn tất.
- Polling có giới hạn/backoff, dừng khi terminal/unmount. PDF không cấu hình OCR chỉ báo tại lựa chọn PDF, không banner lớn trên mọi trang.
- File lỗi đưa thông báo cụ thể, không mất file/metadata đã nhập. Worker retry không được tạo câu/bài trùng.

### M06 — Editor / Replace file / Preview

- Giữ `ExerciseEditorPage.tsx` làm route; tách component có trách nhiệm rõ nếu cần, không rewrite parser vì đổi layout.
- Dùng sidebar số câu khoảng 25–30%, editor 70–75%. Số câu 1,2,3… theo grid; thêm/xóa câu rõ; Prev/Next; câu đang chọn có focus/selected state.
- Editor chỉ hiện câu hiện tại: loại câu, nội dung, đáp án/lựa chọn, đáp án đúng hoặc chế độ chấm tay. Points/giải thích/source evidence là tác vụ phụ khi cần.
- Source comparison là panel mở theo nhu cầu; bảo toàn Word/PDF gốc; không giả ảnh trang Word bằng đoạn text đã trích. Preview dùng cùng renderer học sinh.
- “Replace file” luôn dễ tìm với Draft. Xác nhận một lần nêu bản câu hỏi hiện tại sẽ bị thay, giữ concurrency token; file reject phải giữ đề cũ. Import chạy rồi mới lỗi phải có trạng thái phục hồi/nguồn rõ, không báo đề cũ còn an toàn nếu đã bị thay.
- Published có student work: không thay câu hỏi/đáp án tại chỗ. Cho xem preview/read-only; cần sửa nội dung thì tạo bản sao Draft theo luồng mới có API thật.
- Khi xóa câu, selection chuyển hợp lệ; xóa câu cuối hiện empty editor. Đổi loại câu xử lý options/answers/score không tương thích, không giữ hidden stale answer.
- Không tự tick Reviewed hay tự sinh evidence để lách rule. Metadata review legacy giữ tương thích nhưng không bắt nhập trên form mới.
- Save draft và Publish là hai hành động rõ. Publish nếu có thay đổi: chờ save thành công, lấy token mới rồi publish; save lỗi thì không publish.
- 409: giữ nội dung người đang sửa, giải thích có phiên khác cập nhật, cho reload có xác nhận; không tự ghi đè bằng retry mù.

### M07 — Publish / deadline / lifecycle

- Panel ngắn: tên bài, lớp/buổi read-only, Deadline, tùy chọn ít dùng thu gọn. CTA “Publish to class”. Không thêm màn approval độc lập.
- Chặn đúng vấn đề: thiếu title/deadline hợp lệ, không có câu trong đề tương tác, import chưa xong, loại/đáp án không hợp lệ cho tự chấm. Câu tự luận hợp lệ không bắt buộc có khóa tự chấm.
- Lỗi gắn vào field/câu có link chuyển đến câu lỗi, deduplicate; không lặp cùng lỗi 2 lần thành banner dài.
- Đổi deadline bài Published: command riêng `PATCH /api/assignments/{id}/deadline` chỉ deadline + version, không mở toàn bộ UpdateAssignment. Cho đổi sang thời điểm tương lai (UTC).
- Close / Reopen:
  - `POST /api/assignments/{id}/close`: chuyển sang Closed, khóa nộp bài.
  - `POST /api/assignments/{id}/reopen`: mở lại bài đã đóng/quá hạn với deadline mới tương lai.
- Dùng UTC cho Deadline instant, input theo timezone hiển thị rõ. SessionDate/TimeOnly là lịch địa phương.
- Delete nêu rõ mất bài nộp/điểm vì là hành vi backend thật.

### M08 — Exercise library (Thư viện đề mẫu độc lập)

- Chức năng backend mới, không phải đổi nhãn Materials. Đề mẫu độc lập với lớp/buổi/deadline và bài học sinh.
- Mặc định thư viện cá nhân Mentor (`OwnerId`), không cho phép mentor khác đọc đáp án.
- **Tạo mẫu trực tiếp**:
  - Upload file Word/PDF trực tiếp vào library: `POST /api/exercise-templates/import`.
  - Nhập câu hỏi thủ công trực tiếp: `POST /api/exercise-templates`.
  - Không tạo Assignment hoặc Class giả để làm container thư viện.
- **Background Worker & Retry cho Template**:
  - Trạng thái: `draft`, `queued`, `converting`, `ready`, `failed`.
  - Endpoint retry conversion: `POST /api/exercise-templates/{id}/retry`.
  - Tái sử dụng parser/extraction engine mà không phụ thuộc bảng Assignment.
- **Sao chép độc lập & Asset Ownership**:
  - “Save to library” từ đề Assignment: sao chép binary source document, page images và question crop images sang namespace storage của template qua `IFileStorageService.CopyFileAsync`.
  - “Use in session”: modal chọn class/session, title, deadline -> copy toàn bộ binary từ template sang namespace của Assignment mới -> tạo Assignment Draft độc lập.
  - Concurrency token (`UpdatedAt`) khi sửa/xóa/copy template.
  - **Cơ chế Cleanup Asset bền vững**: Không chỉ dùng khối try/catch cục bộ để cam kết dọn rác; hệ thống ghi nhận nhật ký thao tác copy/tạo asset. Nếu tiến trình bị gián đoạn giữa chừng hoặc cleanup tức thời thất bại, có job đối soát và dọn dẹp retry bền vững để thu hồi các key mới tạo mà không ảnh hưởng key nguồn.
  - Server-side Idempotency: API `assign` nhận client operation token/idempotency key chống tạo 2 bài tập khi bấm nhanh.
- List: search tên, skill area, số câu, updated time; pagination server; Open, Use in session, Delete.
- Sửa/xóa template không làm thay đổi bài đã giao của học sinh.

### M09 — Students / attendance / submissions / grading

- Tab Students trong session: roster thực từ nguồn có quyền; attendance dùng API/giới hạn thời gian hiện hành.
- View submissions mở danh sách đúng assignment, giữ breadcrumb lớp/buổi. Filter pending/submitted/graded; pagination server.
- Detail: danh tính học sinh, thời điểm nộp, câu trả lời/file, score suggestion phân biệt final grade, feedback, lịch sử chấm.
- Chấm lưu concurrency token; trả điểm bắt buộc có written feedback (`BR-24`).
- Sửa điểm bắt buộc có reason, lưu snapshot append-only grade history, chỉ có duy nhất 1 current grade. Mất mạng không hiện thành công giả.

### M10 — Student: lớp/buổi, bài tập, làm bài và kết quả

- Cập nhật `SessionsPage.tsx`, `AssignmentListPage.tsx`, `AssignmentDetailPage.tsx` hiển thị class/session context và backlink rõ.
- **Bảo mật & Quyền riêng tư Student API**:
  - API `GET /api/assignments/{id}/exercise` (dành cho student) và submission **tuyệt đối không trả về**: đáp án đúng, giải thích câu hỏi, evidence, key Word gốc của giáo viên hoặc review metadata nội bộ.
  - Chỉ trả về danh sách câu hỏi, prompt, crop ảnh/media và options không gắn cờ đúng/sai.
- Màn làm bài: desktop 30/70, trái lưới số câu/tiến độ/Prev–Next, phải câu hiện tại; mobile question-first, điều hướng số câu thu gọn.
- Đoạn đọc dài có không gian đọc riêng, giữ paragraph/underlining/ảnh; không truncate/cắt context. Mobile xếp đoạn trước câu.
- Autosave có 3 trạng thái: Saving... / Saved / Unable to save, retry không mất nội dung; hai tab không ghi đè mù.
- Nộp bài: tóm tắt số câu chưa làm và confirm ngắn; Submit hiện tại nhận `answers` + `idempotencyKey` qua `POST /api/assignments/{id}/exercise/submit`. Không ghi concurrency token nếu backend chưa triển khai. Double click/retry network dùng server idempotency chống nộp trùng.
- Rút bài nộp qua `DELETE /api/submissions/{submissionId}`: kiểm tra `AllowResubmission` và `MaxResubmissionCount` phía server. Sau khi được chấm, chỉ hiển thị kết quả đã trả.

### M11 — Calendar và điều hướng phụ

- Giữ `WeeklyTimetablePage.tsx`; Mentor click event có nút mở trực tiếp cùng session workspace (`/mentor/classes/:classId/sessions/:sessionId`).
- Student mở buổi tương ứng có quyền. Coordinator giữ thao tác scheduling hiện tại.
- AppShell Mentor có: My classes, Exercise library, Teaching schedule (Calendar); menu phụ cho Materials, Assignments, Grading tổng hợp để không mất chức năng cũ.

## 6. Thiết kế dữ liệu và API cần bổ sung

### 6.1 Assignment liên kết session & Quyết định Khóa ngoại (Foreign Key)

Thêm `long? SessionId` và navigation property vào `Assignment`; thêm `Title` nullable vào `Session`; EF config, index `(ClassId, SessionId)`. Migration mới, nullable cho toàn bộ dữ liệu cũ.

**Quyết định dứt khoát về Khóa ngoại (FK)**:
- Cấu hình: Khóa ngoại `Assignment.SessionId` liên kết đến `sessions(session_id)` sử dụng **`OnDelete(DeleteBehavior.Restrict)`**.
- **Lý do kỹ thuật và nghiệp vụ**:
  1. *Khảo sát mã nguồn `RebuildSessionsCommandHandler.cs`*: Khi Coordinator điều chỉnh lịch học cho cả lớp, logic hiện tại lọc các buổi `Upcoming` cũ và cập nhật `session.Status = SessionStatus.Cancelled`, sau đó thêm các session mới. Không có lệnh xóa vật lý session khỏi cơ sở dữ liệu. Do đó, `Restrict` hoàn toàn **không gây xung đột hay cản trở** tính năng Rebuild schedule của Coordinator.
  2. *Bảo toàn dữ liệu học sinh*: `Restrict` ngăn chặn bất kỳ hành vi xóa cứng vật lý Session nào nếu buổi học đó đã có bài tập gắn kèm (bài tập có thể đã có bài nộp và điểm số của học sinh). Tránh nguy cơ cascade delete làm mất bài làm học sinh.
  3. *Hành vi khi Session bị Cancelled*: Bài tập vẫn giữ liên kết `SessionId` tới buổi học đã hủy và vẫn truy cập bình thường từ màn hình bài tập. Trên giao diện Mentor Workspace, bài tập hiển thị kèm thẻ cảnh báo: "Buổi học này đã bị hủy lịch". Chỉ với bài ở trạng thái Draft, Mentor mới có thể chuyển bài tập sang buổi khác hoặc đưa về bài tập chung của lớp (`SessionId = null`). Bài đã giao giữ nguyên liên kết để bảo toàn lịch sử học tập.
- Phân quyền: Class mentor quản lý Assignment; Session mentor quản lý teaching details.

### 6.2 Session topic

Thêm `Title` nullable với max length 255 ký tự vào `Session`, đưa vào `UpdateSessionTeachingDetailsCommand` / Validator / DTO, fallback cho buổi cũ: `Session · <date>`.

### 6.3 Library template và asset ownership

- Entity `ExerciseTemplate` (BaseEntity):
  - `OwnerId` (`long`, mentor sở hữu).
  - `Title` (`string`, max 255).
  - `SkillAreaId` (`int`).
  - `SchemaVersion` (`int`, default 1).
  - `DraftJson` (`string?`).
  - `PagesJson` (`string?`).
  - `QuestionImagesJson` (`string?`).
  - `SourceKey`, `SourceName`, `SourceSha256` (`string?`).
  - `Status` (`string`: "draft", "queued", "converting", "ready", "failed").
  - `Failure` (`string?`).
  - Concurrency token: `UpdatedAt`.
- **Background Worker & Retry**: Tách engine parser/chuyển đổi Word/PDF thành service dùng chung, cho phép template import độc lập mà không tạo fake assignment.
- **Sao chép binary độc lập**:
  - Dùng `IFileStorageService.CopyFileAsync` sao chép sang namespace mới khi tạo template từ bài tập hoặc giao bài từ template.
  - Xử lý lỗi & Cleanup bền vững: Ngoài khối catch thu hồi key tức thời, lưu nhật ký thao tác copy/tạo asset để có cơ chế đối soát/cleanup bền vững, không xóa nhầm key nguồn.
  - Chống trùng lặp: Idempotency token trên API giao bài và nộp bài.

### 6.4 Danh sách API chuẩn hóa theo controller/client hiện có

| Công việc | Endpoint | Phương thức | Chi tiết contract hiện có & bổ sung |
| --- | --- | --- | --- |
| Lớp / buổi học | `/api/classes`, `/api/sessions` | GET | Tái sử dụng, lọc theo class/mentor/date |
| Teaching details | `/api/sessions/{id}/teaching-details` | PUT | Bổ sung `Title`, meetingLink, recordingLink, notes, expectedUpdatedAt |
| Gắn tài liệu buổi | `/api/sessions/{id}/materials/{materialId}` | POST | Tái sử dụng `AttachSessionMaterialCommand` |
| Gỡ tài liệu buổi | `/api/sessions/{id}/materials/{materialId}` | DELETE | Tái sử dụng `DetachSessionMaterialCommand` |
| Danh sách tài liệu buổi | `/api/sessions/{id}/materials` | GET | Tái sử dụng `GetSessionMaterialsQuery` |
| Bài tập buổi | `/api/assignments` | GET | Mở rộng param `sessionId`, `unassignedOnly` |
| Tạo bài tập | `/api/assignments` | POST | Mở rộng body nhận `sessionId` nullable |
| Đổi deadline | `/api/assignments/{id}/deadline` | PATCH | Body `{ newDeadline, expectedUpdatedAt }`, cho bài Published |
| Đóng bài tập | `/api/assignments/{id}/close` | POST | Body `{ expectedUpdatedAt }` |
| Mở lại bài | `/api/assignments/{id}/reopen` | POST | Body `{ newDeadline, expectedUpdatedAt }` |
| Library CRUD | `/api/exercise-templates` | GET/POST | Paged list theo owner, tạo đề thủ công |
| Library Detail | `/api/exercise-templates/{id}` | GET/PUT/DELETE | Xem chi tiết, cập nhật đề, xóa template |
| Library Import | `/api/exercise-templates/import` | POST | Upload file Word/PDF tạo template và bắt đầu convert |
| Library Retry | `/api/exercise-templates/{id}/retry` | POST | Retry convert template khi lỗi |
| Lưu mẫu từ bài | `/api/exercise-templates/from-assignment/{id}` | POST | Snapshot đề bài + copy binary sang template |
| Giao bài từ mẫu | `/api/exercise-templates/{id}/assign` | POST | Copy binary + tạo Draft assignment (kèm idempotency key) |
| Đề biên tập Mentor | `/api/assignments/{id}/exercise/review` | GET | Review đề cho giáo viên (kèm đáp án, review status) |
| Đề làm bài Student | `/api/assignments/{id}/exercise` | GET | Đề làm bài học sinh (che toàn bộ key/evidence/source) |
| Student Response | `/api/assignments/{id}/exercise/response` | PUT | Autosave câu trả lời `{ answers, expectedUpdatedAt }` |
| Student Submit | `/api/assignments/{id}/exercise/submit` | POST | Nộp bài `{ answers, idempotencyKey }` |
| Student Withdraw | `/api/submissions/{submissionId}` | DELETE | Body `{ expectedUpdatedAt }` |

## 7. Bản đồ file và cách tổ chức code

- Layout & Nav: `frontend/src/layouts/AppShell.tsx` (cập nhật nav Mentor), `frontend/src/app/App.tsx` (đăng ký routes).
- Mentor Workspace:
  - `frontend/src/features/mentor/pages/TeachingWorkspacePage.tsx` (hoặc nâng cấp `ClassDetailPage.tsx`).
  - `frontend/src/features/mentor/components/ClassNavigator.tsx`
  - `frontend/src/features/mentor/components/SessionNavigator.tsx`
  - `frontend/src/features/mentor/components/SessionOverviewTab.tsx`
  - `frontend/src/features/mentor/components/SessionMaterialsTab.tsx`
  - `frontend/src/features/mentor/components/SessionExercisesTab.tsx`
  - `frontend/src/features/mentor/components/SessionStudentsTab.tsx`
  - `frontend/src/features/mentor/components/AssignmentPublishDialog.tsx`
  - `frontend/src/features/mentor/components/ExerciseLibraryPickerModal.tsx`
- Exercise Library:
  - `frontend/src/features/mentor/pages/ExerciseLibraryPage.tsx`
  - `frontend/src/features/exercises/api/exerciseTemplatesApi.ts`
  - `frontend/src/features/exercises/types/template.ts`
- Editor & Student:
  - Tối ưu `ExerciseEditorPage.tsx` theo tỷ lệ 30/70.
  - Tối ưu `ExercisePage.tsx` cho học sinh (passage riêng, autosave, withdraw/resubmit).
- Backend:
  - `backend/src/Helix.Domain/Entities/Assignment.cs`, `Session.cs`, `ExerciseTemplate.cs`.
  - `backend/src/Helix.Infrastructure/Persistence/Configurations/`.
  - `backend/src/Helix.Application/Features/Assignments/`: Commands (`CreateAssignment`, `UpdateAssignment`, `UpdateAssignmentDeadline`), Queries (`GetAssignments`).
  - `backend/src/Helix.Application/Features/ExerciseTemplates/`: Commands (`Create`, `Update`, `Delete`, `Import`, `Retry`, `FromAssignment`, `Assign`), Queries (`GetTemplates`, `GetTemplateDetail`).

## 8. Trình tự triển khai và điều kiện qua cổng (P0 → P7)

| Giai đoạn | Đầu việc cụ thể | Điều kiện được chuyển tiếp |
| --- | --- | --- |
| **P0 Khảo sát & Baseline** | Kiểm tra git status sạch, verify 1049 xUnit tests pass, typecheck, lint, quality audit, route audit pass | Baseline đã kiểm chứng đầy đủ tại commit `c7ed958` |
| **P1 Contract & Schema** | Bổ sung `SessionId` (FK Restrict), `Session.Title`, `UpdateAssignmentDeadlineCommand`, Migration EF Core, xUnit unit tests mới | Migration chạy thành công, 100% tests backend mới và cũ pass |
| **P2 Workspace Shell** | Dựng layout 3 vùng theo Evon UI/UX, URL canonical, Tabs Overview/Materials/Students, deep link Timetable | API thật, chuyển lớp/buổi không mất context, không lỗi điều hướng |
| **P3 Session Exercises** | Tab Exercises theo buổi, Dialog Upload/Create, Refactor Editor 30/70, Publish drawer & Update deadline | Giao bài hoàn tất với API thật, có retry/concurrency, không mock |
| **P4 Exercise Library** | Backend ExerciseTemplate CQRS, copy binary độc lập, dọn dẹp key lỗi bền vững, UI Library & Picker | Tạo template trực tiếp, copy độc lập, xóa template không hỏng bài đã giao |
| **P5 Student & Grading** | Màn làm bài học sinh 30/70 (che key/evidence), Autosave, Nộp bài idempotent, Mentor grading & feedback | Học sinh nộp bài và Mentor chấm/trả kết quả đúng luồng |
| **P6 Nghiệm thu & Regression** | Chạy toàn bộ test suites (`build`, `format:check`, `quality`, `routes`, `unit`, `browser` API thật), kiểm tra responsive và permissions | Toàn bộ lệnh test pass 100%, không có lỗi Critical/High |
| **P7 Bàn giao** | Dọn dẹp git diff, cập nhật docs kiến trúc, tạo báo cáo bàn giao chi tiết | Diff sạch, không code chết, không file rác |

## 9. Checklist test bắt buộc

### Baseline đã xác nhận tại HEAD (`c7ed958`)
- [x] Backend xUnit: 1049/1049 tests PASSED (`dotnet test backend/Helix.slnx`).
- [x] Frontend Typecheck: 0 errors (`npm.cmd run typecheck`).
- [x] Frontend Lint: 0 errors (`npm.cmd run lint`).
- [x] Unit Test Exercises: 12/12 tests PASSED (`npm.cmd run test:unit:exercises`).
- [x] Quality Audit: Clean, 173 files scanned (`npm.cmd run test:quality`).
- [x] Route Previews: Tất cả các route render OK (`npm.cmd run test:routes`).

### Backend Unit Tests mới cần viết (xUnit + Moq)
- [ ] Assignment có / không có SessionId tạo được theo policy; Session sai lớp bị từ chối với NotFound/Conflict.
- [ ] Mentor lớp khác, student và actor không có quyền bị từ chối khi quản lý assignment hoặc template.
- [ ] Mentor dạy thay chỉ sửa được teaching details của session, không có quyền sửa assignment của class mentor.
- [ ] `Session.Title` nullable/empty/length boundary; Update teaching details stale token báo conflict.
- [ ] Filter `SessionId` và `UnassignedOnly` phân biệt chính xác; pagination và ordering ổn định.
- [ ] Đổi deadline bài Published chỉ nhận deadline tương lai UTC; stale token báo conflict.
- [ ] Close bài Published thành công; Reopen bài Closed/PastDue với deadline mới thành công.
- [ ] Publish đề đang converting/failed/rỗng bị chặn; đề hợp lệ tự động gọi validation/approval và publish thành công không cần checkbox thừa.
- [ ] Template CRUD: Chỉ owner mới xem/sửa/xóa được template của mình.
- [ ] Template direct create: Tạo template từ Word/PDF hoặc manual không qua Assignment/Class giả.
- [ ] Template snapshot & copy: Binary source, pages và crop images copy sang namespace độc lập; xóa template không ảnh hưởng bài đã giao.
- [ ] Copy file hoặc DB transaction lỗi: Handler tự động cleanup và có cơ chế đối soát bền vững.
- [ ] Mutation cạnh tranh: Snapshot/copy asset xử lý chính xác khi template hoặc assignment bị sửa/xóa đồng thời.
- [ ] Idempotency: Giao bài từ template hoặc nộp bài trùng token không tạo bản ghi thứ hai.
- [ ] Student DTO tuyệt đối không chứa `CorrectAnswer`, `Explanation`, `SourceEvidence` hoặc `SourceKey`.
- [ ] Withdraw & resubmit tuân thủ đúng `AllowResubmission` và `MaxResubmissionCount`.
- [ ] Chấm điểm lưu đúng concurrency token; trả điểm bắt buộc có feedback; sửa điểm lưu lịch sử append-only.
- [ ] `RebuildSessions`: Session có assignment chuyển `Cancelled`, không cascade xóa bài tập/bài nộp của học sinh (nhờ FK Restrict).

### Frontend & Browser Test (API thật & Corpus)
- [ ] Responsive 1440px, 1280px, 1024px, 768px, 390px, 320px; zoom 200%; keyboard accessibility.
- [ ] Chuyển đổi Lớp A -> Buổi A -> Lớp B khi mạng chậm: Không flash dữ liệu của A sang B.
- [ ] Deep link, reload, back/forward giữ đúng ngữ cảnh lớp, buổi và tab.
- [ ] Danh sách > 100 lớp / buổi / tài liệu phân trang chuẩn xác; xóa item cuối trang clamp page đúng.
- [ ] Đầy đủ 4 trạng thái UI (Loading skeleton, Empty có CTA, Error có retry, Success).
- [ ] Upload Word/PDF: file sai định dạng, oversize, mạng lỗi hiển thị thông báo rõ ràng; không mất nội dung đã nhập.
- [ ] Replace file giữ concurrency token; reject file giữ đề cũ; upload 100% chưa báo Ready cho đến khi convert xong.
- [ ] Editor 30/70: thêm/xóa câu, Prev/Next hoạt động mượt mà; đoạn đọc dài và ảnh không bị cắt.
- [ ] Unsaved changes guard chặn điều hướng khi chưa lưu. Xung đột 409 giữ nguyên dữ liệu đang sửa.
- [ ] Student làm bài: autosave hiển thị rõ trạng thái; mất mạng có cảnh báo; nộp bài có xác nhận.
- [ ] Kiểm thử đối chiếu tập corpus Hope School: số câu, thứ tự, context, underline, options, key, ảnh/ô trống đúng baseline.
- [ ] Chạy tài khoản Mentor và Student test thật, lớp thử riêng nối API thật từ đầu đến cuối luồng (phân biệt rạch ròi với browser mock).

## 10. Lệnh kiểm tra và bằng chứng bàn giao

Từ repo root:
```powershell
git status --short
git diff --check
dotnet test backend/Helix.slnx
```

Từ `frontend`:
```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
npm.cmd run test:unit:exercises
npm.cmd run test:review:exercises
npm.cmd run test:quality
npm.cmd run test:routes
npm.cmd run test:e2e
```

Bàn giao phải có:
1. Danh sách màn hình, route cũ -> mới, ảnh chụp UI thật trên desktop và mobile.
2. Danh sách endpoints, schema migration, policy permission, deadline và delete thực tế.
3. Luồng demo hoàn chỉnh từ class/session đến student result trên dữ liệu test nối API thật.
4. Báo cáo kết quả kiểm thử thực tế tại commit bàn giao (phân biệt baseline với test mới).
5. Diff sạch không code chết, không file rác, không secret.

## 11. Material library implementation checkpoint — 2026-10-03

This checkpoint concerns the material library only; it does not certify the other
workspace changes in this working tree.

### Implemented backend contracts

- Shared library: Coordinator can upload/manage; Mentor can browse and attach.
- Private library: Mentor owns their folders/files; other mentors cannot browse
  or attach them by guessing identifiers.
- Nested folders: create, rename, move with cycle prevention; delete empty folders.
- Library uploads: normalize titles, reject conflicting names within a folder,
  reuse an existing material with the same SHA-256 content hash within that library.
- Library writes use a PostgreSQL transaction-scoped advisory lock; unique indices
  additionally protect names and hashes. This is implemented, not load-verified.
- Attach a folder's current descendants or selected files to a class/session by
  references, without copying storage objects. Folder attachment is a snapshot:
  files subsequently added to the folder are not automatically assigned.
- Class detachment removes the link only. Deleting a linked library material is
  blocked; deletion of an unlinked file queues durable storage cleanup.
- Existing class-bound materials remain unchanged (library owner is null).

### Verification actually performed

- Materials unit tests: **51 passed**, 0 failed.
- API project build: passed.
- Frontend `npm.cmd run typecheck`: passed for the API/type additions.
- `git diff --check`: passed (line-ending warnings only).
- The unit-test project has an unrelated existing compilation error in
  `StudentImportsControllerTests` (old IFormFile calls versus the new request DTO).
  Material tests were compiled using a temporary machine-local MSBuild target that
  excludes that test file. This is **not** a clean full-suite result; neither that
  test file nor the repository project configuration was changed to hide the error.

### Required before end-to-end acceptance

- [ ] Connect the approved folder UI, shared/private scope controls and upload forms
  using Evon's machine-local UI/UX skill; no fake success handlers.
- [ ] Connect class/session folder-and-file pickers, pagination and detachment.
- [ ] Preserve an accessible path for legacy class-bound materials; do not silently
  mark old uploads shared or assume they have hashes.
- [ ] Apply and verify `AddMaterialLibraryFolders` on the intended database after
  checking all pending migrations. It has been generated, **not applied** here.
- [ ] Verify real PostgreSQL concurrent uploads/attachments/deletes and cloud cleanup.
  Mock-based unit tests do not prove locks or database indices work in deployment.
- [ ] Address upload interruption/ambiguous transaction commit reconciliation. The
  current cleanup handles a SaveChanges failure; it is not a guarantee against an
  orphaned cloud object on process death or an ambiguous commit.
- [ ] Verify student access with active/inactive enrollments through a real browser.
- [ ] Deduplication currently applies to new library uploads within one scope, not
  to legacy class upload endpoints or independently uploaded files in different
  private/shared libraries. Selecting an existing shared file avoids a cloud copy.
- [ ] Complete real UI responsive, keyboard, empty/error and upload retry checks.

No migration application, bulk Drive import, commit or push was performed for this
checkpoint. The full library workflow is **not yet accepted**.

### Follow-up — 2026-10-04

- Replaced the routed Mentor Materials screen with a shared-role library page;
  added `/coordinator/materials` and its navigation entry. The old unused Mentor
  page source was removed; the `/mentor/materials` URL is unchanged.
- Added private/shared scope controls, folder navigation, create/rename/delete,
  upload, file access, separate server pagination for folders/files, and visible
  loading/empty/error/retry states. Existing design tokens and shared primitives
  are reused; no UI skill files were copied into the repository.
- Added folder/file selection through "From library" in class and session views.
  Existing class-bound upload/selection remains available for legacy files.
- Class material DTOs expose `isAttachedToClass`; the class screen can detach a
  library link without deleting its source or links in other sessions.
- Applied `20261003164623_AddMaterialLibraryFolders` to the configured database
  after verifying it was the only pending migration. No existing data was deleted.
- Materials unit tests: **51/51 passed**, with the same machine-local exclusion of
  the unrelated broken StudentImports controller test described above.
- Frontend TypeScript and production build passed. Targeted ESLint passed for the
  material domain, new shared page and new browser script. Diff whitespace check passed.
- `node scripts/material-library.browser.mjs`: **4/4 role/viewport scenarios passed**
  (Mentor/Coordinator, 375px/1440px). Covers folder creation/rename/deletion,
  drill-down/back navigation, upload request, shared-scope read-only controls,
  request failure/retry, no page errors and no horizontal overflow. APIs are
  intercepted with synthetic fixtures, **not real cloud uploads**.
- Screenshots: `frontend/artifacts/material-library/`. Visual inspection caught
  cramped folder names at 375px; row actions were moved below the name on mobile
  and the browser scenarios rerun successfully.
- The Evon `probe.mjs --sweep` attempt could not run because its required
  `playwright` package is not installed (the repo has `playwright-core`). The
  separate browser regression above ran successfully; a full probe sweep is not
  claimed.

Still outstanding: browser-to-real-API upload/attach/detach acceptance, PostgreSQL
concurrent mutation tests, ambiguous upload commit reconciliation, cross-library
deduplication, and upgrading legacy class uploads to the new deduplication path.
The new picker is connected to real API methods, but its class/session end-to-end
flows are not covered by the four library-page browser scenarios above. Folder
attachment remains a snapshot, not a live synchronized folder reference.

The web server is running on port 5173 and API on 5250 for manual testing. No
commit/push or bulk Google Drive import was performed.

### Materials review fixes — 2026-10-04

This checkpoint supersedes the earlier implementation gaps for new class uploads
and upload reconciliation; it does not certify live infrastructure acceptance.

- Class uploads now use the same owner-scoped content/name deduplication as the
  library. A class receives a `ClassMaterial` link, not another cloud object.
  Existing legacy rows are preserved; they are not retroactively hashed or merged.
- Legacy deletion now saves a cleanup job with the material deletion. A database
  save failure can no longer trigger an earlier destructive cloud delete.
- Uploads reserve a generated key and persist an `AssetOperationLog` before any
  cloud write. The material and completed journal status are saved inside the
  library transaction. No blind deletion follows an ambiguous commit response.
- The existing reconciliation worker has a material-only branch using the same
  owner lock as uploads. It rechecks journal state after taking the lock, preserves
  referenced objects, and retains failed cleanup jobs when storage returns false.
  A request whose journal has been cleaned cannot start a late upload.
- Assigned class/session mentors can read the linked material even when a previous
  mentor uploaded it; access to unrelated private files remains forbidden.
- Session attachment no longer disguises every database failure as a duplicate.
  Existing duplicate prechecks remain; unrelated database errors propagate.
- Material search and skill filters now run on the server before count/pagination;
  ordering includes an ID tie-breaker. The class screen forwards both filters in
  its API request/query key, resets on filter changes, and uses the shared page size.
  Its pagination stays mounted to clamp the page after deletion. No visual redesign,
  dependency installation, or machine-local skill copy was introduced.
- Removed a redundant SkillArea include and the duplicated class upload path;
  formatted the session attachment block and added regression coverage.

Verification: 84 targeted Materials/R2/reconciliation tests passed. The broader
suite passed 1,132 tests **with the existing machine-local exclusion of
StudentImportsControllerTests**, whose request-signature compile errors remain
outside this task. This is not a clean full-suite build. Frontend typecheck,
production build, scoped lint, and diff whitespace checks passed.
The browser script passed five scenarios using intercepted APIs: Mentor and
Coordinator library controls at 375px/1440px, plus the class Materials route with
21 fixtures to verify that searching reaches the API and resets page 2 to page 1.
These browser results do not represent uploads to real storage.

Remaining gates: real API/cloud/browser upload and cleanup, PostgreSQL lock and
multi-worker verification, and isolating the mixed workspace/template/material
changes into independently buildable commits. No commit or push in this checkpoint.

### Mentor workspace review checkpoint — 2026-10-04

Scope: Anti's workspace, template library, session assignment and material-library
changes. The unrelated local StudentImportsController edit and unused mockup/
superseded navigator files are excluded from the deliverable; they remain local.
This section supersedes the earlier test-exclusion limitation for the staged tree.

Corrections in this review:

- Template and assignment copying now fails as a unit when a question image cannot
  be copied. It no longer reports success with missing images.
- Cleanup retains a retryable failure when storage does not confirm deletion.
  Cancellation is not swallowed as a normal cleanup/conversion failure.
- Template worker claims now advance their concurrency token. Stale conversion
  saves are discarded; technical exception messages are not returned to teachers.
- Template imports bound streamed bytes, reject length mismatches, persist the
  asset journal before upload and do not report a saved template as failed solely
  because completing its journal failed.
- Template writes reject malformed/oversized draft structures, use the existing
  exercise bounds, prevent edits during conversion and return the updated skill.
- Assignment list queries no longer swallow database exceptions to accommodate
  incomplete test mocks. Tests configure their dependencies instead.
- Workspace URLs have safe view/tab defaults; slot changes reset tab component
  state, session load errors offer retry, and off-page slot numbers are not invented.
- Class navigation, session exercises, unassigned exercises and the class-material
  picker have page controls. Material search runs before server pagination.
- Template editor fetch failures no longer leave an endless spinner with no exit.
- Evon ui-ux was used for compatibility review; existing branding/layout and real
  API handlers are retained. No design skill or secret file is included.

Verification evidence: the isolated staged tree passed 1,149 backend tests with
no exclusions. Its merge rehearsal with develop at 6e6006b passed 1,204 tests.
The only textual merge conflict was the EF model snapshot: both the assessment
entities from develop and the workspace/material entities must be retained.
Frontend typecheck, scoped lint, production build, 12 exercise unit checks and
five intercepted-API material browser scenarios passed during this review.

Acceptance boundaries: this is a reviewed development checkpoint, not a claim
that every page and every Word layout is defect-free. Browser scenarios mock APIs;
real R2/database end-to-end and multi-worker load acceptance remain open. Generic
template asset reconciliation cannot infer writer termination from age alone.
Unreferenced pending copy/import logs now become `needs_review` without deleting
their objects; automatic orphan cleanup requires a fenced-operation/lease design.
Material uploads retain their own owner-lock cleanup path. Template PDF crop/source rendering and cross-tab mutation races need
live-browser acceptance before production sign-off. Do not label these gates passed
on the strength of unit tests or a successful merge alone.

Final merge verification: develop 6e6006b is included with both entity families
retained in the snapshot. Dependency installation reported 8 high-severity audit
findings in the shared dependency tree; no package manifest/lockfile was changed
and no force-upgrade was attempted. These findings require separate ownership.

The final merged code passed 1,205 backend tests without exclusions, frontend
typecheck, scoped lint, production build and 12 exercise unit checks. EF's
`migrations has-pending-model-changes` reported no model changes. Existing warnings
remain for the older local EF CLI, Class.ScheduleSlots value comparer, and one
nullable assertion in DuplicateClass tests; they were not hidden or silenced.

### Live acceptance follow-up — 2026-10-04

Status: functional evidence improved; production acceptance and the requested
conditional commit/push are not approved yet. No UI redesign or Tailwind major
upgrade was performed. The following results supersede the earlier statement that
no live database/storage or multi-worker checks had been run for this checkpoint.

Verified against the configured PostgreSQL and R2 using isolated test accounts:

- Full backend unit suite: 1,206 passed, zero failed/skipped. Student import multipart
  binding uses a form DTO; tests cover both a missing request and a missing file.
- Fifty distinct enrolled students completed 250 reads, 150 answer saves, 50
  submissions and 50 verification reads: 500/500 requests succeeded in that run.
  A separate read-only database check confirmed one submission per student,
  attempt 1, four preserved answers and suggested score 10.
- Latency remains material: read p95 5,834 ms, save 8,338 ms, submit 16,380 ms,
  verification 5,443 ms. Correctness at 50 concurrent requests is not an acceptable
  latency guarantee or proof of sustained deployment capacity.
- Two independent API processes with two assignment-import workers each and
  connection pools of 4 + 4 processed 12 Word imports in 24,982 ms. Each process
  completed six; per-key conversion counts were one, all drafts had four questions,
  and the final run had no failed review reads. This is assignment-worker evidence,
  not a template-worker or worker-crash recovery test.
- Eight concurrent material uploads across both processes returned the same
  material ID. Downloaded bytes matched the uploaded bytes. Conflicting content
  under an existing name returned 409; mentor shared-library writes returned 403.
  An enrolled student could read the attached material and was denied after detach.
  Deletion while attached was blocked; detach followed by deletion succeeded.
- The earlier R2 round trip also checked upload/copy/download byte integrity and
  removal. Acceptance cleanup removed 26 test assignments, 51 test users and their
  isolated class/course/program. All 42 recorded test object keys were deleted and
  checked with HEAD returning 404; test-owned material records/folders and journals
  were removed. Temporary credentials were deleted from ignored artifacts.
- `npm audit --omit=dev --json`: zero findings. Full `npm audit`: eight high findings
  remain in the development dependency chain (braces, chokidar, micromatch,
  fast-glob, ts-morph, @ts-morph/common, shadcn, tailwindcss). No audit suppression,
  force upgrade or lockfile workaround was used.
- Freshly fetched `origin/develop` is still 6e6006b and is an ancestor of HEAD
  a39e287. No new develop merge conflict is present at this checkpoint.

Failures and boundaries must remain visible:

- Some earlier concurrent requests returned 500 with Npgsql connection failures
  rooted in DNS name resolution (`SocketException`). Later reruns passed; the DNS
  problem has not been proven fixed. Do not automatically retry whole upload
  transactions: cloud side effects and ambiguous commits need careful handling.
- The acceptance host needed its SignalR/realtime-notification registrations updated
  after the develop merge. This was a local harness correction, not a production
  notification bypass. An older standalone verification harness no longer compiled;
  the database verification above ran through the updated harness instead.
- The first material script incorrectly combined ClassId and FolderId, which the
  public contract rejects with 400. The corrected test uploads to a private folder
  and attaches the resulting library material separately. A repeated folder name
  correctly returned 409. These were test-input corrections, not relaxed validation.
- Hosts used real controllers, authorization, handlers, persistence and storage but
  restricted worker queues to test data. Email/outbox/background cleanup were disabled.
  Explicit object cleanup does not certify the production cleanup scheduler.
- Current live-browser regressions, template multi-worker imports/copies, PDF crop
  rendering, cross-tab races, sustained load and fault recovery remain open. Do not
  reuse the older browser report as evidence that the new workspace passed them.

Release gate: investigate deployment/local DNS failures and agree a practical
latency budget, complete the outstanding browser/template checks, and then commit
only verified source/tests/docs. Unused local mockups and superseded navigator
files remain excluded; no secrets or acceptance fixtures belong in a commit.

### Additional verification and source handoff — 2026-10-04

The user subsequently requested commit/push of the reviewed work. This checkpoint
is a source handoff, not an unconditional production certificate.

Additional live checks completed:

- Twelve Word templates imported through four template workers on two independent
  API processes. The processes completed eight and four conversions respectively;
  every source was converted once and all templates contained four questions.
- Assigning a ready template produced an assignment with the same question prompts.
  Repeating the same assignment idempotency key returned the existing assignment.
  This checks a Word source without embedded images, not PDF/image-copy recovery.
- Chrome used the real frontend and API with **zero intercepted/mocked requests**.
  The mentor preview displayed all four question prompts. The student selected
  answers, saved, reloaded and submitted; the subsequent API response confirmed a
  submission and closed answer editing. Teacher answer keys were absent from the
  student response and the review endpoint returned 403 for the student.
- The student page had no horizontal overflow at 375, 768 and 1440 px; Chrome
  reported no page errors. The first browser run encountered the existing optional
  learning-profile onboarding modal; the corrected scenario dismissed it through
  its real "Remind me later" action rather than bypassing application logic.
- Full frontend ESLint, TypeScript, production build and 12 exercise unit checks
  passed. The backend suite passed again: 1,206 tests, no failures or exclusions.
- Four unused, untracked files (two mockups and the superseded mentor class/session
  navigators) were moved to a recoverable machine-local backup, outside the repo.
  No active frontend component or visual design was changed. Evon ui-ux informed
  the compatibility checks, not a new design or replacement component system.
- A fresh fetch still finds develop 6e6006b already included in HEAD; no new merge
  resolution is required.
- The second isolated fixture was cleaned up: 12 templates, one assignment, nine
  test users and their class/course/program were removed. All 13 source/copy object
  keys were deleted and confirmed absent with HEAD 404. Test API/worker processes
  and the dedicated frontend on port 5185 were stopped.

Outstanding production risks are unchanged where not explicitly covered above:
intermittent database DNS failures, the measured 16.4-second submission p95 at a
50-request burst, eight development-only audit findings, PDF/image fidelity,
cross-tab races and sustained/fault-recovery testing. No automatic retry of cloud
transactions, audit suppression, or Tailwind major upgrade was introduced to hide
these limitations. Production dependency audit had zero findings in this review.

### Remaining-risk investigation — 2026-10-04

- Fixed a concrete template-deletion fault: malformed stored page/image references
  previously produced a warning but still allowed the template to be deleted,
  losing the metadata needed for cloud cleanup. Deletion now returns a conflict
  before mutation; the template is preserved for repair. Null page entries are
  handled explicitly rather than causing an unclassified null-reference failure.
- Cancellation after the durable deletion queue is saved is now propagated;
  immediate cloud deletion stops and the queued work remains available for retry.
  Eight regression cases cover malformed metadata, false storage acknowledgements,
  successful cleanup and cancellation. Full backend suite: 1,214 passed, none skipped.
- An independent ten-call system DNS check reproduced one lookup failure for the
  configured database hostname before any API/database command was executed. Nine
  subsequent lookups succeeded. This establishes a local resolver/network issue
  remains; it does not establish a safe application-level retry or justify pinning
  a managed database to an IP address.
- The existing local Python environment and three OCR models were found and the
  real model warmup succeeded. All ten PDF-helper unit tests passed. LocalOcr
  configuration was added only to the ignored local backend/.env, using absolute
  paths to those existing files. Restart the local API to use it. No model binaries,
  secrets, machine-specific configuration or dependency files were committed.
  This does not enable OCR on teammates' machines or certify arbitrary PDF content.
- Registry/advisory recheck still reports braces 3.0.3 as the latest version and no
  patched release for GHSA-vfj7-8cjw-p6xm. Keeping Tailwind 3 while claiming the full
  dependency audit is clean would be inaccurate. A major toolchain migration needs
  explicit agreement to change the previously retained Tailwind-3 baseline and
  regression verification across the application.

No new 50-student latency improvement or full-file PDF fidelity result is claimed
by this checkpoint. The production gates above remain open until measured again.

### Tailwind 3 retained — dependency reduction

At the user's explicit request, Tailwind stays at 3.4.19. The unused installed
`shadcn` generator CLI was removed from devDependencies and the lockfile. No source
component, components.json, design token or Tailwind configuration was removed.
Repository searches found no source/script invocation of this CLI. Developers who
use it manually must treat future generator installation as a separate tooling
decision; it is no longer installed by npm ci.

The lockfile dropped 229 package entries without changing the versions of retained
packages. Full npm audit decreased from eight to five high findings; production-only
audit still reports zero. The remaining braces/chokidar/fast-glob/micromatch/Tailwind
chain is **not patched**. Do not hide its advisory or replace transitive major versions
without compatibility evidence. Advisory: https://github.com/advisories/GHSA-vfj7-8cjw-p6xm.

Until a compatible patch is available, keep these tools build-time-only: deploy
the built frontend assets, not a public Vite development server; build trusted source
and configuration, and never feed uploaded document contents into glob patterns or
Tailwind content/safelist configuration. These are operating requirements, not a
claim that production hosting or CI policies were changed in this patch.

After removal, frontend typecheck, full ESLint, all 12 exercise unit checks and the
production build passed. No browser regression run was added for this dependency-only
change; the live-browser evidence above predates it.

### Repository-maintained dependency patch

The previous statement that the retained dependency was unpatched is superseded
for normal installations of this revision: a hash-pinned local patch now bounds
braces parser and AST-walker nesting while retaining Tailwind 3. See
[dependency security](frontend/dependency-security.md) for the exact advisory,
reproduction, 22 regression checks, lifecycle enforcement and maintenance policy.
Full audit remains version-based and still reports five findings; no suppression
or fictitious package version is used. This patch does not close the independent
database/DNS, performance or full PDF fidelity gates.
