# Exercise UI/backend review and acceptance plan

> **Nghiệm thu live bổ sung (2026-10-02):** [kết quả và giới hạn](exercise-live-acceptance-2026-10-02.md):
> 50 học sinh, hai tiến trình/bốn worker, 76 DOCX và 1.177 câu preview nối API thật.

> **Kết quả mới nhất (2026-10-02):** xem [review trước PR](exercise-pre-pr-review.md):
> 960 backend tests, frontend lint/typecheck/build và browser regression đạt;
> đã kiểm lại R2/PostgreSQL/worker bằng fixture riêng và áp dụng migration phiên bản.
> Các số liệu/lỗi môi trường ở phần lịch sử bên dưới không thay thế kết quả mới này.

> **Cập nhật sau đợt sửa:** xem [kết quả sửa và nghiệm thu](exercise-review-implementation.md). Đã thử PostgreSQL/R2/worker thật bằng dữ liệu tổng hợp rồi rollback/xóa; sửa lỗi timestamp và trigger readback, 682 backend tests đạt. Các bảng “chưa sửa” bên dưới là ảnh chụp lịch sử, không phải trạng thái mới nhất. Chưa ký nghiệm thu toàn bộ deployment/multi-worker; lint/audit còn fail.

Review date: 2026-09-30. Scope: assignment lists, Word/PDF import editor, student exercise, withdrawal/resubmission and supporting backend. This is **not a release sign-off**. Existing source changes from the earlier review remain uncommitted; this review does not claim to fix the findings below.

## Vòng review bổ sung — kế hoạch từ code đến giao diện

Phạm vi “mọi tính năng” trong tài liệu này là module bài tập và các luồng liên quan của Hào, không phải toàn bộ hệ thống HELIX. Chỉ sửa sau khi xác nhận nguyên nhân và có test tái hiện; lượt lập kế hoạch này không tự thay đổi nghiệp vụ hoặc database.

### Trạng thái nghiệm thu hiện tại

- Chạy lại trong vòng lập kế hoạch bổ sung: backend 665/665, frontend pure-function 10/10, TypeScript và production build đều đạt. Không chạy lại toàn bộ browser matrix trong vòng này; bằng chứng browser bên dưới thuộc vòng trước. Chưa chạy lint toàn repo trong vòng này.
- **Chưa đạt nghiệm thu**: các lỗi High bên dưới chưa được đóng.
- Kết quả unit test chỉ chứng minh những case đã có; số lượng test không chứng minh mọi nút, mọi định dạng hay môi trường thật đều đúng.
- Browser đã kiểm tra một số thao tác trên API giả lập, chưa hoàn thành toàn bộ ma trận.
- Hồ sơ Word hiện có: 9 file nguồn, 5 chuyển được, 3 bị chặn do lỗi nguồn, 1 bị chặn do bố cục chưa hỗ trợ. Không đánh dấu 9/9 chuyển thành công.
- PDF mẫu chưa được chứng minh chuyển đầy đủ mọi dạng câu. Dạng câu hỗ trợ nhập thủ công trên web không đồng nghĩa parser tự nhận được dạng đó từ mọi Word/PDF.

### Thứ tự thực hiện và đầu ra bắt buộc

| Đợt | Công việc | Đầu ra / điều kiện chuyển bước |
|---|---|---|
| R0 | Chốt branch/commit và diff, kiểm kê route, API, nút, worker, test và fixture | Danh mục phạm vi; giữ nguyên thay đổi người khác; không đọc/in secrets |
| R1 | Review code và hợp đồng frontend/backend; tái hiện 3 lỗi High | Mỗi lỗi có vị trí, bước tái hiện, expected/actual và regression test cần thêm |
| R2 | Sửa phân trang, giờ hạn nộp, bảo vệ bản nháp; chạy test tương ứng | Đạt từng regression trước khi test lan sang toàn module; không che lỗi bằng tăng giới hạn tải |
| R3 | Review chuyển đổi, đáp án, chấm điểm, quyền và trạng thái | Đối chiếu nguồn độc lập; mỗi loại câu và mỗi trạng thái có kết quả xác định |
| R4 | Thử từng nút và lỗi mạng; kiểm tra giao diện/responsive/accessibility | Ma trận bên dưới có bằng chứng, không chỉ screenshot màn hình ban đầu |
| R5 | Regression chức năng cũ và chạy lại kiểm tra kỹ thuật | Unit tests, typecheck, lint/build; ghi riêng lỗi tồn tại trước, không bỏ qua lỗi liên quan |
| R6 | Tổng hợp nghiệm thu | Không còn High/Critical mở; mọi case có trạng thái; phần môi trường thật chưa chạy phải ghi rõ và không ký đạt toàn luồng |

### Review cấu trúc code

1. Đối chiếu AGENTS, manifest và các feature lân cận: controller mỏng, handler đúng tầng, dùng interface, không tạo client/query/storage abstraction trùng lặp.
2. Kiểm kê logic trùng giữa save/submit/withdraw, hai parser, editor/preview/student. Chỉ tách hàm khi giảm sai lệch thực tế; không refactor diện rộng cho đẹp.
3. Kiểm tra validation ở API chứ không chỉ disabled button: null, collection null, ID trùng/lạ, kind lạ, version thiếu/cũ, số âm, giới hạn chuỗi/body/file và tọa độ crop.
4. Đồng bộ DTO, tên trường, nullability, enum, mã lỗi và hình dạng response với Axios. Ví dụ handler trả scalar chưa đủ để kết luận sai contract: phải kiểm tra wrapper tại controller.
5. Soát async/cancellation, query read-only, ordering, N+1, giới hạn bộ nhớ, log không chứa đáp án riêng tư/token/signed URL.
6. Kiểm tra transaction/concurrency, unique constraint, retry và cleanup khi lỗi xảy ra sau upload nhưng trước commit. Không xóa object thuộc phiên bản khác hoặc nguồn của lớp gốc.
7. Frontend: effect/timer cleanup, closure cũ, remount mất state, query key và invalidate, autosave đang chạy khi nộp, refetch thất bại sau mutation thành công.
8. Không thay tiêu chí chấm, số lượt nộp hoặc giờ hết hạn để làm test pass. Điểm đề xuất không tự trở thành điểm chính thức.

Điểm mới cần làm rõ từ code: `AnswerQuestion.tsx` giới hạn ShortAnswer 2.000 ký tự, trong khi `ExerciseRules.ValidateAnswers` và validator lưu đáp án dùng mức 20.000 chung. Cần chọn một contract rõ ràng theo loại câu và kiểm tra 1.999/2.000/2.001, 19.999/20.000/20.001 ký tự. Đây là **bất nhất giới hạn cần xử lý**, chưa có bằng chứng mất dữ liệu thực tế.

### Ma trận bao phủ bổ sung

Trạng thái: **Có bằng chứng một phần** không phải PASS cả nhóm; **Chưa chạy đủ** không phải lỗi đã tái hiện.

| ID | Nhóm cần nghiệm thu | Case bắt buộc bổ sung | Trạng thái lúc lập kế hoạch |
|---|---|---|---|
| CODE-01 | Kiến trúc/contract | Soát tất cả endpoint và DTO module; không import ngược tầng; thống nhất giới hạn | Đang review, chưa ký đạt |
| LIST-01 | Danh sách/tìm kiếm/thống kê | 101+ bài, kết quả chỉ có ở trang cuối, tổng theo trạng thái, clamp sau mutation | Có lỗi High xác nhận |
| TIME-01 | Giờ và deadline | Round-trip không sửa giờ; sửa giờ; sát nửa đêm; giờ máy sai; reopen | Có lỗi High xác nhận |
| EDIT-01 | Bản nháp giáo viên | Back/sidebar/refresh, hủy rời trang, lưu chậm/thất bại, xung đột | Mất nội dung khi rời trang đã tái hiện |
| IMPORT-01 | Word/PDF | Nguồn hợp lệ, nguồn sai, định dạng chưa hỗ trợ, lỗi/timeout xử lý | Có bằng chứng một phần |
| KEY-01 | Nhận đáp án | Không có khóa, khóa mâu thuẫn, khóa thiếu/thừa, số câu lặp theo phần, HS/GV khác nội dung | Có bằng chứng một phần; không tự đoán khóa |
| TEXT-01 | Độ trung thực | Đếm câu/option, thứ tự, ngữ liệu, gạch chân, ký tự Unicode; lời giải không lộ | Có bằng chứng một phần trên fixture hiện có |
| SCORE-01 | Chấm gợi ý | Đúng hết/sai hết/bỏ trống/đúng một phần; điểm lẻ; true-false; short-answer NFC/hoa thường/dấu câu; essay chấm tay | Có unit tests, chưa chạy UI đủ từng dạng |
| STUDENT-01 | Làm bài/lưu/nộp | Chọn và đổi đáp án, autosave chậm, offline, retry, double-click, key idempotent, 409 | Có bằng chứng một phần |
| ATTEMPT-01 | Rút/nộp lại | Hủy xác nhận; phục hồi đáp án; giới hạn lượt; đã chấm; hết hạn; lỗi refetch sau rút | Có bằng chứng một phần |
| GRADE-01 | Chấm chính thức/trả bài | Giáo viên xem đáp án, chấm và trả; sửa điểm có lý do/lịch sử; học sinh xem đúng điểm | Chưa chạy đủ trong đợt UI này |
| ACCESS-01 | Phân quyền | Student A/B, mentor khác lớp, enrollment inactive, role đổi/session hết hạn, ID đoán, URL nguồn | Có unit tests; chưa đủ browser và môi trường thật |
| FILE-01 | Đính kèm/tài liệu học | Upload/download/remove theo quyền; tài liệu thường không tự trở thành bài làm; bài tập cũ vẫn hoạt động | Chưa chạy đủ regression |
| COPY-01 | Nhân bản lớp | Nguồn độc lập; mất approval; không copy bài nộp/điểm; rollback cleanup; nguồn đang xử lý | Có unit tests, chưa nghiệm thu môi trường thật |
| UI-01 | Mọi nút và layout | Ma trận chiều rộng, keyboard, dialog, loading/error/empty; 200 câu và nội dung dài | Chỉ một số thao tác ở 1440/390 đã thử |
| OPS-01 | Worker/storage/DB | Restart, job bị treo, hai worker, expired URL, cleanup và hai người thao tác cùng lúc | Chưa kiểm chứng thật |

### Chuẩn kiểm tra nội dung chuyển đổi

- Tạo bộ kỳ vọng từ file nguồn độc lập với parser: mỗi câu có phần nguồn, prompt, context, lựa chọn theo thứ tự, khóa và căn cứ nhận khóa. Không lấy output parser làm expected cho chính parser.
- So sánh cả nội dung và bố cục có ý nghĩa; chỉ chuẩn hóa khoảng trắng/ký hiệu khi đã quy định, không xóa dấu/gạch chân có thể thay đổi câu hỏi.
- Dùng bản GV và HS tương ứng để phát hiện sai lệch, không ghép khóa theo số câu khi nội dung khác nhau.
- Với nguồn không hỗ trợ, tiêu chí đạt là từ chối có lý do và giữ dữ liệu an toàn, không tạo đề thiếu mà báo thành công.
- Ghi đúng giới hạn format giáo viên được hỗ trợ; duyệt thủ công vẫn bắt buộc trước phát hành.

### Mẫu ghi kết quả từng test

`Case ID | branch/commit + diff | fixture/version | role/state/viewport/timezone | steps | expected | actual | PASS/FAIL/NOT RUN/BLOCKED | evidence | defect ID | retest`

Không đổi NOT RUN thành PASS vì đã đọc code. Khi sửa lỗi, chạy case tái hiện rồi regression xung quanh. Browser mock chỉ xác nhận component và request/response giả lập; kiểm tra vận hành thật là đợt riêng có test class/user được phép, không tự ghi vào lớp đang học. Giữ yêu cầu **unit tests, không bổ sung integration-test suite**.

## Evidence from this review

- `dotnet test backend/Helix.slnx --no-restore --verbosity quiet`: 665 passed, 0 failed/skipped. Unit tests, no real database.
- `npm run typecheck`: passed.
- `npm run test:unit:exercises`: 10 passed.
- Local `word-capture.mjs`: actual converted 40-question Word fixture, mocked APIs; Student/Mentor at 1440 and 390 px, no horizontal document overflow or JavaScript page errors. Student has 160 choices; selecting D works; underline preserved; private answer evidence absent from student view.
- Local `withdraw-capture.mjs`: mocked APIs at 1440/390 px; confirmation sends exactly one DELETE with version and restores answer B into editable draft.
- Local `editor-review.mjs`: mocked API reload failure and remote version update preserve unsaved text; confirmed explicit reload replaces it.
- Extended browser reproduction confirms dirty teacher navigation reaches the assignment list with zero confirmation prompts and the edited text gone. The first new assertion ran before React finished the route transition; after waiting for the destination render, the reproduction completed. This is a confirmed defect, not a passing acceptance criterion.
- Inspected resulting student mobile and mentor desktop screenshots. No overflow is not proof of correct focus, every button, every state or every source file.
- Deadline round-trip reproduction on UTC+07: `2026-10-10T10:00:00Z` becomes form `2026-10-10T10:00`, then saves as `2026-10-10T03:00:00Z`.

The scripts above are local ignored acceptance harnesses under `frontend/artifacts/exercise-visual`, not a portable CI test suite. No live storage, worker or concurrent DB execution was tested here.

## Findings — must resolve before sign-off

| Priority | Finding and source | Impact / required correction |
|---|---|---|
| High | `student/pages/AssignmentListPage.tsx` requests only page 1, size 100, then filters/slices locally | Assignment 101+ cannot be reached; search and status counts cover only the first 100. Implement server-side search/submission-state filtering, pagination and truthful aggregate counts together. Do not just increase the cap or filter one page locally. |
| High | `mentor/pages/GradingPage.tsx` assignment selector also requests only page 1, size 100 | Teachers cannot select assignment 101+ in this grading screen. Use a searchable paged selector; keep selected assignment details available independently of the currently loaded options. |
| High | `student/pages/ExercisePage.tsx` initializes `draftVersion` once; “Tải lại trạng thái” only refetches data with the same component key | After a draft conflict, GET returns the new version but subsequent save still sends the old version, producing repeated 409. Confirmed with browser mock; require an explicit conflict-recovery choice that preserves local work and does not silently overwrite the other window's answers. |
| High | `mentor/pages/AssignmentsPage.tsx`: `item.deadline.slice(0, 16)` followed by `new Date(form.deadline).toISOString()` | Editing another field can silently move the deadline seven hours earlier in Vietnam. Populate datetime-local using local calendar components; test unchanged round-trip and actual changed time. |
| High | Exercise editor/student use only `beforeunload`; internal router links have no dirty-state guard | Unsaved changes can be discarded by in-app navigation. Reproduce teacher navigation and student navigation before autosave / after failed save; protect internal navigation without dropping answers on cancellation. |
| Medium | Mentor assignment list refetches after transitions but does not clamp the current page | Closing the only row on the last Published page can leave an empty out-of-range page. Clamp after total count changes, retain filters. |
| Medium | `ExercisePage.tsx`: all questions precede the progress/navigation/save/submit aside on narrow screens | A long Word exercise needs excessive scrolling to switch questions or save/submit. Provide readily reachable mobile navigation/actions, accounting for existing bottom navigation. Keep answers across question navigation. |
| Medium | Shared confirmation dialog is English while exercise actions are Vietnamese; submission status is a raw enum | Inconsistent student-facing language and warning tone. Use appropriate localized labels without globally changing unrelated role screens. |
| Medium | Mentor Word source panel shows literal `<answer-mark>` and unsupported decorative glyphs | Review is harder; distinguish raw diagnostic text from human-readable source preview. Never hide unsupported meaningful content or claim this is a visual Word rendering. |

### Tiếp tục review: lint và khôi phục xung đột

- `npm run lint` đã chạy: **FAIL, 15 errors / 0 warnings**. Hai unused imports nằm ở `student/pages/AssignmentListPage.tsx` (`CheckCircle2`, `pageCount`). Các lỗi còn lại ở ClassesPage, MyCoursesPage, SessionsPage, StudentDashboardPage, StudentGradesPage và NotificationCenterPage. Không tự sửa các trang ngoài phạm vi; chưa đối chiếu lịch sử để quy lỗi cho commit/tác giả nào. Kết quả build/typecheck đạt không thay thế lint.
- Browser harness cục bộ `frontend/artifacts/exercise-visual/student-conflict-review.mjs` dùng API mock: chọn B → lưu trả 409 → tải lại nhận version mới → lưu lần nữa. Hai PUT đều gửi version cũ `2026-09-29T00:00:00Z`, mặc dù GET thứ hai trả `2026-09-30T00:00:00Z`. Đáp án B vẫn còn, nhưng không khôi phục được khả năng lưu bằng nút hiện có. Đây là test tái hiện lỗi, không phải nghiệm thu luồng thành công.
- Hợp đồng `saveResponse` đã đối chiếu controller: backend trả `{ updatedAt }` đúng như frontend mong đợi, không phải lỗi scalar/object.
- Thêm regression bắt buộc: tải bản mới có xác nhận thay đáp án; hủy phải giữ nguyên đáp án; không chỉ cập nhật token phiên bản rồi tự ghi đè bài từ cửa sổ khác. Kiểm tra cùng tình huống khi không có thay đổi cục bộ, lỗi GET, deadline vừa đóng và submission vừa được tạo.
- Thứ tự sửa R2 cần bao gồm cả phân trang selector chấm điểm và khôi phục xung đột bản nháp học sinh. Các lỗi mới ở đây chưa được sửa trong lượt review.

## Pagination and consistency assessment

### Review bổ sung: chấm/trả điểm và backend bài nộp

Đã đọc handler tạo bài nộp, danh sách bài nộp, chấm điểm, trả điểm, lịch sử điểm; đối chiếu GradingPage, StudentGradesPage và GradeFeedbackPage. Chạy riêng `GradeSubmissionTests` + `ExerciseWorkflowTests`: **62 passed, 0 failed/skipped**. Không phải 62 case mới; đây là chạy lại test hiện có. Chưa có browser acceptance đầy đủ cho luồng chấm/trả điểm.

| ID / mức độ | Bằng chứng từ code | Tác động và ca cần bổ sung |
|---|---|---|
| GRADE-02 / High | `GradeFeedbackPage.tsx` tải 100 assignments rồi tìm ID trên client; `StudentGradesPage.tsx` cũng tải 100 bài | Bài ngoài tập đó có thể bị báo chưa có điểm dù đã Returned; thống kê chỉ tính tập đầu. Trang chi tiết nên truy vấn đúng assignmentId như AssignmentDetailPage đã làm. Test mở deep link bài 101 có điểm và bài thực sự chưa trả điểm. |
| GRADE-03 / Medium | `StudentGradesPage.tsx` catch lỗi của cả assignments/sessions rồi trả mảng rỗng | Mạng lỗi có thể hiển thị như không có dữ liệu thay vì ErrorState. Test lỗi từng nguồn và cả hai; nếu giữ phần dữ liệu thành công phải ghi rõ phần còn thiếu, không tính thống kê thiếu thành số liệu hoàn chỉnh. |
| PAGE-02 / Medium | `GetSubmissionsQueryHandler` chỉ OrderByDescending AttemptNumber trước Skip/Take | Nhiều học sinh có cùng số lần nộp; thiếu ThenBy khóa duy nhất vi phạm ordering ổn định. Chưa tái hiện trùng/mất hàng trên DB thật. Bổ sung thứ tự ID và unit/query review; mocked LINQ không chứng minh planner DB ổn định. |
| ERROR-01 / Medium | CreateSubmission và GradeSubmission catch mọi DbUpdateException thành Conflict | Lỗi DB không phải cạnh tranh vẫn bị báo như trùng lượt/điểm. Thêm test lỗi unique đúng constraint, concurrency và lỗi DB khác; chỉ map các trường hợp xác định, giữ cleanup đúng. Đây là phân loại lỗi sai trong code, không có bằng chứng DB hiện đang hỏng. |
| GRADE-04 / Medium | CreateSubmission dựng TextResponse chỉ từ prompt và answer; GradingPage hiển thị chuỗi đó | Khối xem bài chấm không có context, ảnh câu hỏi, các lựa chọn hoặc khóa từng câu. Với bài tự luận/đọc hiểu có thể thiếu thông tin để chấm ngay trong dialog. Cần test đề phụ thuộc đoạn đọc/ảnh; đánh giá bổ sung viewer riêng cho mentor hoặc đường dẫn đối chiếu đề read-only, không đưa khóa vào DTO học sinh. |

Những kiểm soát đã nhìn thấy trong code (không suy rộng thành kiểm chứng môi trường thật):

- Chấm/trả điểm và lịch sử điểm giới hạn assigned mentor; query danh sách bài nộp của student lọc StudentId.
- Điểm gợi ý chỉ gán cho mentor trong danh sách submissions; current grade của student chỉ trả khi Returned.
- Chấm chặn trước deadline, bài không phải latest attempt, vượt điểm tối đa, version cũ; sửa điểm cần lý do, giữ lịch sử.
- Trả điểm cần trạng thái Graded và current grade, kiểm tra version rồi ghi thông báo trong cùng SaveChanges.
- Submit dùng fingerprint/idempotency, kiểm tra deadline trước và sau upload, và kiểm tra active enrollment. Việc có guard không thay thế kiểm thử đồng thời ở DB.

Rủi ro chưa tái hiện cần ưu tiên tiếp theo:

1. POST submit thành công nhưng GET refetch thất bại: form hiện vẫn có data cũ acceptingAnswers=true; kiểm tra có cho sửa rồi tạo idempotency key mới không, và UI có giúp phục hồi mà không gây hiểu nhầm đã nộp hay chưa.
2. Thời điểm deadline thay đổi/assignment bị đóng trong lúc một request dài đang xử lý: xác định snapshot và thời điểm kiểm tra quyền/trạng thái; không tự kết luận tính nguyên tử từ mocked test.
3. Sau sửa điểm bài đã Returned, GradeSubmission giữ Returned: cần xác nhận đây là nghiệp vụ mong muốn (điểm sửa hiện ngay hay phải trả lại), không tự đổi sang Graded.
4. `StudentGradesPage` tính attendanceRate từ số session Done / tổng session, không phải record đi học của từng học sinh. Đây là bất nhất ở phần thống kê liên quan ngoài lõi import bài tập; cần xác nhận nhãn/nghiệp vụ và nguồn attendance trước khi sửa, không coi hoàn thành buổi học đồng nghĩa học sinh có mặt.

Các phát hiện trên bổ sung kế hoạch sửa, chưa thay đổi code sản phẩm. Không khẳng định đã test mọi tính năng hay mọi nút.

Backend `GetAssignmentsQueryValidator` validates page > 0 and size 1–100. Handler uses deadline then ID ordering before Skip/Take and filters by actor/enrollment. Mentor list uses shared Pagination and resets on filter/page-size change. Student list violates the server pagination contract above.

Questions are an explicitly bounded child collection (max 200), unlike the assignment list. Rendering them together is not an unbounded-query defect; nevertheless mobile navigation, long passages, keyboard access and performance at 200 questions need acceptance. Mentor already edits a selected question, with source-section navigation.

Both role exercise screens reuse PageHeader, Button, shell, brand colors and common answer rendering. This is partial design-system consistency, not full UX acceptance: language, confirmations and long-form navigation remain inconsistent.

## Test execution plan

Use backend xUnit/Moq and existing frontend pure-function tests. Browser checks intercept all API requests; do not add integration tests or use production class data. Each test records setup, action, expected state, request payload/count, actual result and screenshot where visual.

### 1. Lists, filters and deadlines — first priority

- Seed mocked lists with 0, 1, 20, 21, 100 and 101+ items; reach the final item through server pages.
- Search by title/class/skill; change status, class and page size while on page > 1. Query and displayed totals must represent the same filtered collection.
- Equal deadlines must retain deterministic ID order across pages; no duplicates or omissions.
- Remove the last matching item by status transition; clamp page, avoid an empty impossible page.
- Loading, empty, 403, 500 and retry must preserve appropriate filters and not display stale success as fresh data.
- Edit only assignment title with an existing UTC deadline; verify deadline remains byte-equivalent as an instant. Test UTC+07 and UTC, midnight/date rollover and explicit deadline change.
- Invalid pagination and unauthorized class filters are rejected/enforced on the backend.

### 2. Teacher import and editing — every action

- Choose/cancel file; valid DOCX/PDF, wrong extension/content, empty/oversize/corrupt file. Invalid input must not create a job.
- Upload double-click, slow response and connection loss. Replacing a wrong DOCX/PDF in a draft requires confirmation and the current exercise version; cancellation or invalid upload preserves the old draft, success queues a fresh conversion, and queued/processing jobs cannot be replaced.
- Queued, processing, failed, retry, review, approved and published/read-only states. Retry only when permitted; worker diagnostics must not leak secrets.
- Change source section, open original file, expand extraction warnings; valid signed-source access only for assigned teacher.
- Select/add/delete question; select/add/delete options; delete selected correct option; change kind, points, prompt, context and key. Ensure invalid keys cannot be approved and editing revokes review.
- PDF crop in both drag directions, tiny/outside-page crop, reset crop; Word source must not imply a PDF image exists.
- Approval no longer requires per-question/page checkboxes or coverage notes. It must still reject missing prompts, invalid answer keys, duplicate IDs and invalid crops. If question points do not total the assignment score, approval distributes them automatically; custom weights that already total correctly remain unchanged.
- Preview answers must not modify the draft or disclose teacher-only explanation to students.
- Save success/error/conflict; version sent must match loaded draft. Refetch failure must not erase work.
- Internal back link, sidebar, browser Back, refresh and tab close with unsaved changes; cancel keeps work, confirmed departure behaves explicitly.
- Save questions, then publish from the assignment list in one action. Publishing approves the saved exercise automatically only when its questions and answer keys are valid; published data is read-only and students receive that version.

### 3. Student work and buttons

- Single-choice, true/false, short answer and essay: mouse/touch/keyboard input, multiline text, Vietnamese Unicode, empty/max-length answers.
- Progress and question navigator reflect answers; revisiting a question preserves its value. Reading passage stays associated with the correct questions.
- Save button and autosave: successful save, edit during save, failure/retry, concurrent-tab 409. Never label unsaved data as saved.
- Leave before autosave and after failed save; require safe confirmation. Test internal links, not just full browser unload.
- Missing/failed/expired image: visible warning, refresh image, block submission until required images load, retain text answers.
- Submit: cancel confirmation sends no request; confirm sends expected values once; double-click guarded; unknown outcome retry reuses idempotency key.
- Submit failure retains inputs. Successful submit followed by failed GET must allow state recovery without a duplicate attempt.
- One second before deadline, exactly at deadline and after deadline: backend clock authoritative. Reopening with a future deadline restores eligibility.
- Withdrawal: confirm/cancel, failure, stale version, already graded, no remaining attempt, closed/past deadline; restore last submitted answers only on success.
- Resubmit consumes permitted attempt; no old suggested score/answer payload remains on withdrawn submission; teacher-only key/score not in student response.
- Official returned grade is discoverable through the existing grading/submission workflow; do not confuse suggested score with final grade.

### 4. Visual and accessibility matrix

- Widths 320, 390, 768, 1024 and 1440; portrait/landscape; 200% zoom; 1, 40 and 200 questions.
- Long unbroken text, long titles/options, multi-paragraph passages and large images: no clipped text or horizontal page overflow.
- Sticky header/mobile bottom bar must not cover focused controls, dialog actions or question anchors.
- Keyboard Tab/Shift+Tab, radio arrows, Enter/Space, Escape; focus visible, dialog focus contained/restored, controls meaningfully labelled.
- Disabled controls must explain why; submitting/loading prevents duplicate action without trapping the user.
- Validation announcements, save status and image failures understandable without relying only on color.
- Check every upload/editor/list/submit/withdraw button in success, failure and busy states. Current browser evidence covers only a subset, not this entire checklist.

### 5. Backend robustness and release gate

- Keep unit regressions for teacher/student permissions, enrollment, malformed documents, answer privacy, approval, exact deadline, attempts, idempotency, optimistic concurrency and cleanup.
- Review DTO/API fields against UI state transitions. Add unit tests whenever a finding changes business/query behavior.
- Real worker restart/recovery, object-storage access/expiry/cleanup and simultaneous DB writes need a separate authorized acceptance run using isolated test users/classes. Mocked conflicts do not prove database concurrency.
- Re-run relevant unit suite, TypeScript, targeted lint/build and browser matrix after fixes. Log failures rather than suppressing them.
- Sign-off requires all High findings fixed with regression evidence, remaining visual issues resolved or explicitly accepted, and each planned case marked passed/failed/not run. Do not claim universal lossless Word/PDF conversion from one passing fixture.
