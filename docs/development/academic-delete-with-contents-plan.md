# Xóa cùng toàn bộ nội dung: khóa học và lớp học — kế hoạch triển khai

> Soạn ngày **2026-11-23**. Người đề xuất đặt tên người làm: **Đại**. Tài liệu viết để người làm đọc là bắt tay được, không cần xem lại cuộc trao đổi gốc.
> Mọi con số ước lượng thời gian trong tài liệu này chưa được đo.
> Nhánh làm việc hiện tại: `feature/de180869/program-course-class`.

## Trạng thái triển khai (cập nhật 2026-11-23)

Các lát 0 đến 6 **đã làm xong trong working tree, chưa commit**. Khác biệt so với kế hoạch bên dưới (phần còn lại của tài liệu giữ nguyên làm lý do thiết kế):

- **Quyết định mới của chủ sản phẩm:** Coordinator xóa được **mọi** chương trình, khóa học, lớp, không bị giới hạn theo người phụ trách. Đã ghi vào `AGENTS.md` mục 7.
- **Tên file:** `NativeProgramDeletionAcceptance` đổi thành `NativeAcademicDeletionAcceptance`; thêm công tắc `--academic-delete` cho `Helix.CatalogAcceptance` để chạy riêng kịch bản này (không cần chạy cả chuỗi `--native`).
- **Mã lỗi, DTO và endpoint** đúng như mục 5.2 và 5.3. Cả sáu endpoint đã có; không có `HttpDelete` mới.
- **Lỗi tìm thấy khi chạy native và đã sửa:** EF/Npgsql bọc lỗi `40001` (không tuần tự hóa được) trong `InvalidOperationException` khi lệnh `ExecuteDelete` chạy qua execution strategy mặc định, nên bắt `PostgresException` ở ngoài sẽ bỏ lọt. `ExecuteAcademicDeletionAsync` bắt cả lỗi gốc lẫn lỗi bọc **bên trong** strategy. (`ExecuteAssignmentDeletionAsync` hiện có chỉ bắt `PostgresException` trần và có thể cùng điểm yếu này; chưa kiểm tra, chưa sửa vì ngoài phạm vi.)
- **Điều hướng sau khi xóa lớp:** quay về danh sách lớp với `location.search` hiện tại (đúng cách đường xóa thường đang làm), không tự dựng riêng đường về khóa học cha như mục 6.5 đề xuất.
- **Đã kiểm tra bằng đột biến:** bỏ `Serializable` (đỏ ở ca đồng thời), bỏ xếp hàng khóa file của bản xuất đang xử lý (đỏ ở kiểm tra hàng đợi), gỡ cả `program_id` dưới gốc lớp (đỏ ở kiểm tra liên kết chương trình), hiện dòng "Lớp" trong hộp thoại lớp và giữ mục "bị chặn" cạnh hành động mới (đỏ ở hai kiểm tra trình duyệt).
- **Vẫn chưa làm:** mọi mục trong phần 10 ("chưa kiểm tra") còn nguyên; các kiểm tra trình duyệt cũ đang đỏ sẵn (`test:programs`, `course-workspace`, `class-pages-regression`, `dashboard-preview`) chưa được sửa.

---

## 0. Tóm tắt

Hôm nay Admin chỉ xóa vĩnh viễn được khóa học **không có lớp** và lớp **chưa dùng** (không buổi học, ghi danh, bài tập, tài liệu, đề đánh giá). Lớp có buổi học là đã không xóa được. Chương trình vừa được thêm thao tác **"Xóa cùng toàn bộ nội dung"** (Admin và Coordinator, gõ lại tên để xác nhận). Kế hoạch này làm **cùng thao tác đó cho khóa học và lớp học**, dùng chung một cơ chế với chương trình.

**Không làm trong kế hoạch này:** bỏ hoặc thay đổi archive; tắt trigger bất biến của catalog, đáp án và kết quả học sinh; xóa đề đánh giá, ngân hàng câu hỏi, tài liệu thư viện; đổi quy tắc nghiệp vụ của archive.

---

## 1. Điều kiện tiên quyết (đọc trước khi làm)

Phần xóa **chương trình** đang **chưa commit**. Nó nằm trong working tree của nhánh `feature/de180869/program-course-class` và còn một bản trong `stash@{1}` ("WIP: delete-program-with-contents feature"). Kế hoạch này xây trên phần đó, nên:

1. Commit phần chương trình trước (hoặc xác nhận đã được commit) rồi mới bắt đầu.
2. Chạy lại bộ kiểm tra gốc để có mốc so sánh (mục 9).
3. Chỉ `git stash drop stash@{1}` sau khi chắc phần chương trình đã nằm trong lịch sử.

File của phần chương trình (để biết cái gì sẽ được tổng quát hóa):

| Lớp | File |
|---|---|
| Backend, lõi | `backend/src/Helix.Application/Features/Programs/Commands/DeleteProgramWithContents/DeleteProgramWithContentsCommand.cs` (command, validator, handler, `ProgramDeletionConflictCodes`) và `ProgramDeletionScope.cs` (các truy vấn "mọi thứ dưới một gốc" và `ProgramDeletionImpact`) |
| Backend, xem trước | `backend/src/Helix.Application/Features/Programs/Queries/GetProgramDeletionImpact/GetProgramDeletionImpactQuery.cs` |
| Backend, dùng chung | `backend/src/Helix.Application/Features/Assignments/Commands/DeleteAssignment/AssignmentFileKeys.cs` (liệt kê file của bài tập, cũng được `DeleteAssignmentCommand` dùng) |
| API | `backend/src/Helix.API/Controllers/ProgramsController.cs`: `GET {id}/deletion-impact`, `POST {id}/delete-with-contents` |
| Giao diện | `DeleteProgramWithContentsDialog.tsx`, `hooks/useCanDeleteProgramWithContents.ts`, `programsApi.deletionImpact/deleteWithContents`, kiểu `ProgramDeletionImpact`, `ProgramsPage.tsx`, `ProgramInspector.tsx`, chuỗi `academic:programs.deleteAll.*` (en và vi) |
| Kiểm thử | `backend/tests/Helix.UnitTests/Features/Programs/DeleteProgramWithContentsCommandHandlerTests.cs`, `backend/tools/Helix.CatalogAcceptance/NativeProgramDeletionAcceptance.cs`, `frontend/scripts/program-delete-with-contents.browser.mjs` (npm `test:programs:delete`) |
| Tài liệu | quy tắc ngoại lệ thứ hai trong `AGENTS.md` mục 7, một dòng trong `docs/architecture/current-state.md` |

---

## 2. Hiện trạng đã kiểm tra trong code

- **Xóa vĩnh viễn hiện có:** `HttpDelete` của `ClassesController` (dòng 126) và `CoursesController` (dòng 97) chỉ cho Admin (`Policies.AdminOnly`). Điều kiện "chưa dùng" nằm ở `AcademicDeletionPolicy` (`backend/src/Helix.Application/Features/Classes/Common/AcademicDeletionPolicy.cs`). Test `AcademicHardDeleteAuthorizationTests` khẳng định **mỗi controller chỉ có đúng một `HttpDelete`, và nó là AdminOnly**. Vì vậy các endpoint mới phải là `POST` (như phần chương trình) để test này vẫn đúng.
- **Giao diện xóa hiện có:** lớp ở `ClassWorkspacePane.tsx:293` (nút hiện khi `classDetail.canDeletePermanently`, cờ này do server tính và **chỉ bật cho Admin**, `GetClassDetailQueryHandler.cs:159`); khóa học ở `CoursesPage.tsx:740` và `CourseInspector.tsx:214` (`canHardDelete && classesCount === 0`).
- **Archive không bị đụng:** các handler archive/restore, các điều kiện chặn của archive và hơn 40 chỗ trong backend dựa vào trạng thái `Archived` giữ nguyên.
- **Không có kiểm tra "chủ sở hữu chương trình" ở tầng academic:** mọi handler academic chỉ phân quyền theo vai trò Admin hoặc Coordinator, không so `Program.CoordinatorId`. Phần mới giữ đúng như vậy.

### Cây phụ thuộc (đã vẽ từ model snapshot của EF, 69 bảng dưới chương trình)

Dưới một **lớp** nằm: `enrollments`, `sessions` (→ `attendance_records`, `session_materials`), `assignments` (→ `assignment_attachments`, `assignment_exercises`, `exercise_response_drafts`, `exercise_question_feedbacks`, `submissions` → `grades`, `grade_comments`, `submission_files`, `submission_ai_feedbacks`), `attendance_exports`, `class_materials`, và các bản ghi **có thể gỡ liên kết**: `assessments.class_id`, `question_banks.class_id`, `materials.class_id`, `import_batches.class_id`. Dưới một **khóa học** nằm các lớp đó cộng `course_attendance_policies` (xóa theo khóa học bằng cascade).

Phần còn lại của 69 bảng (phiên bản câu hỏi đã duyệt, đáp án và chấm điểm, kết quả placement, kế hoạch học, phiên tự học) **chỉ chạm tới qua `assessments` và `question_banks`**, nên không bao giờ bị xóa, chỉ bị gỡ `program_id`/`class_id`.

---

## 3. Quyết định đã chốt và mặc định

| # | Quyết định | Ghi chú |
|---|---|---|
| D1 | Làm **cả khóa học và lớp**, một đợt, một cơ chế chung | Thứ tự làm: tổng quát hóa → lớp → khóa học |
| D2 | **Admin và Coordinator** được dùng; Mentor, Student, Hope School thì không | Giống chương trình. Nút "Delete permanently" (chỉ Admin, bản ghi rỗng) **giữ nguyên** |
| D3 | **Không chặn cứng** theo trạng thái; **cảnh báo đỏ** khi có phần đang vận hành; vẫn bắt gõ lại tên | Chương trình hiện cho xóa mọi trạng thái, chặn riêng lớp sẽ thành kẽ hở. Xem mục 5.4 |
| D4 | Giữ và gỡ liên kết: đề đánh giá, ngân hàng câu hỏi, tài liệu thư viện, lô nhập Hope School | Lý do: trigger bất biến (mục 5.6). **Không bao giờ tắt trigger** |
| D5 | Gốc **khóa học hoặc lớp** chỉ gỡ `class_id`, **không** gỡ `program_id`. Gốc **chương trình** gỡ cả hai | Đề hoặc ngân hàng gắn với chương trình cha vẫn thuộc chương trình đó |
| D6 | Archive **giữ nguyên**, là đường chính cho lớp và khóa học đã kết thúc | Xóa cùng nội dung dành cho dữ liệu tạo nhầm hoặc dữ liệu thử |
| D7 | **Không migration** | Không đổi schema |
| D8 | Audit log ghi tên, loại đối tượng và số bản ghi đã xóa, một hành động riêng cho từng loại | `Program.DeletedWithContents`, `Course.DeletedWithContents`, `Class.DeletedWithContents` |
| D9 | Đổi hợp đồng API của chương trình sang dạng chung được phép | Phần chương trình **chưa phát hành**. Phải cập nhật hết nơi dùng trong cùng đợt (mục 5.3) |

**Cần xác nhận với người sở hữu sản phẩm (không chặn việc bắt đầu):**

- ~~Coordinator có nên chỉ xóa được chương trình mình phụ trách không.~~ **Đã chốt 2026-11-23:** không giới hạn, Coordinator xóa được mọi bản ghi. Toàn bộ phần academic vốn không có ràng buộc theo người phụ trách.
- Ngân hàng câu hỏi loại **"lớp"** (xem 5.6): có giữ tính năng này không. Đại là người viết nó (commit `ede8df4e`, 15/09), nên là người đúng để trả lời.

---

## 4. Phạm vi dữ liệu theo từng gốc

| | Gốc **chương trình** (đã làm) | Gốc **khóa học** | Gốc **lớp** |
|---|---|---|---|
| Xóa `programs` | có | không | không |
| Xóa `courses` | mọi khóa của chương trình | chính khóa đó | không |
| Xóa `classes` | mọi lớp dưới chương trình | mọi lớp dưới khóa đó | chính lớp đó |
| Xóa sessions, attendance, enrollments, assignments, submissions, grades, file đính kèm và bài nộp, exercise, drafts, attendance_exports, class_materials, thông báo liên kết bài tập | có | có | có |
| Gỡ liên kết `assessments`, `question_banks` | `program_id` **và** `class_id` | **chỉ** `class_id` | **chỉ** `class_id` |
| Gỡ liên kết `import_batches` | `class_id` | `class_id` | `class_id` |
| Giữ `materials` (chỉ `class_id` = null qua FK `SET NULL`) | có | có | có |
| Chuyển lớp (`TransferredToClassId`) trỏ vào lớp bị xóa | FK `SET NULL` | FK `SET NULL` | FK `SET NULL` |

Hệ quả cần chấp nhận và ghi trong tài liệu: bản ghi ghi danh **trong lớp bị xóa**, kể cả dòng lịch sử "đã chuyển đi", bị xóa cùng lớp. Ghi danh của học sinh ở lớp **đích** vẫn còn.

---

## 5. Thiết kế backend

### 5.1 Tổng quát hóa phạm vi

Đổi `ProgramDeletionScope` thành `AcademicDeletionScope` (thư mục chung, ví dụ `Features/Academic/Deletion/`), nhận một **gốc**:

```csharp
public enum AcademicDeletionKind { Program, Course, Class }
public readonly record struct AcademicDeletionRoot(AcademicDeletionKind Kind, long Id);
```

- `Classes(db, root)`: Program → lớp có `course.ProgramId == Id`; Course → `CourseId == Id`; Class → `Id == Id`.
- `Courses(db, root)`: Program → các khóa của chương trình; Course → chính khóa đó; Class → rỗng.
- `Sessions`, `Assignments`, `Submissions` dựng từ `Classes(db, root)` như hiện nay.
- `Assessments`, `QuestionBanks`: với gốc chương trình giữ điều kiện `ProgramId == Id || ClassId trong Classes`; với khóa học và lớp **chỉ** `ClassId trong Classes`.
- `ReadAsync(db, root, now)` trả `AcademicDeletionImpact` (5.3).

Bước này là **refactor thuần**: kịch bản native và test của chương trình phải **vẫn qua** trước khi sang bước sau.

### 5.2 Lệnh, truy vấn, endpoint

- Một lệnh chung `DeleteWithContentsCommand(AcademicDeletionKind Kind, long Id, string ConfirmName)` và một truy vấn chung `GetDeletionImpactQuery(Kind, Id)`. Handler dùng lại **nguyên** khuôn của `DeleteProgramWithContentsCommandHandler`: kiểm tra tồn tại, so tên (trim, so sánh thứ tự), chặn khi có file bài tập đang `processing`, một transaction, ghi hàng đợi dọn R2, xóa theo thứ tự từ dưới lên, enrich audit.
- Thứ tự xóa không đổi so với chương trình; chỉ **bước cuối** khác theo gốc: chương trình xóa `courses` rồi `programs`; khóa học xóa chính khóa đó; lớp dừng sau khi xóa `classes`.
- Controller mỗi loại giữ đường riêng:

| Loại | Xem trước | Xóa |
|---|---|---|
| Chương trình | `GET /api/programs/{id}/deletion-impact` | `POST /api/programs/{id}/delete-with-contents` |
| Khóa học | `GET /api/courses/{id}/deletion-impact` | `POST /api/courses/{id}/delete-with-contents` |
| Lớp | `GET /api/classes/{id}/deletion-impact` | `POST /api/classes/{id}/delete-with-contents` |

Cả sáu endpoint: `[Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]`. Body của `POST`: `{ "confirmName": "…" }`. **Không** thêm `HttpDelete` nào.

### 5.3 DTO xem trước (chung)

`AcademicDeletionImpact(Kind, Id, Name, Courses, Classes, EnrolledStudents, Sessions, AttendanceRecords, Assignments, Submissions, SubmittedStudentWork, AssessmentsDetached, QuestionBanksDetached, MaterialsKept, OperationalClasses, UpcomingSessions, ActiveEnrollments)`.

Ba trường cuối là **mới**, phục vụ cảnh báo đỏ, và dùng đúng định nghĩa của archive để hai nơi không lệch nhau:

- `OperationalClasses`: lớp ở trạng thái `Upcoming` hoặc `InProgress`.
- `UpcomingSessions`: buổi học không bị hủy có ngày sau hôm nay, hoặc hôm nay và `EndTime` chưa tới. Dùng `AcademicDeliveryPolicy.LocalTime(IDateTimeService.UtcNow)`, y như `ArchiveProgramCommandHandler`.
- `ActiveEnrollments`: ghi danh `Active` trong lớp `Upcoming` hoặc `InProgress`.

Đổi tên các trường `programId`/`programName` thành `id`/`name` + `kind`. Hợp đồng của chương trình đổi theo (D9), nên **cập nhật ngay** kiểu TypeScript, mock của các script trình duyệt và test.

Mã lỗi `ConflictException` đổi từ `PROGRAM_DELETE_*` sang `ACADEMIC_DELETE_CONFIRMATION_MISMATCH`, `ACADEMIC_DELETE_EXERCISE_PROCESSING`, `ACADEMIC_DELETE_CHANGED`.

### 5.4 Cảnh báo thay vì chặn

Không có điều kiện chặn theo trạng thái. Hộp thoại hiện một dòng đỏ khi `OperationalClasses > 0 || UpcomingSessions > 0 || ActiveEnrollments > 0`. Lý do không chặn: chương trình đã cho xóa ở mọi trạng thái, nên chặn ở lớp hoặc khóa học sẽ thành kẽ hở (xóa cả chương trình vẫn được). Nếu sau này muốn chặn thì phải chặn ở **cả ba** gốc cùng lúc.

### 5.5 File trên R2, đồng thời, và hai lỗ hổng cần vá ở phần chương trình

Phần chương trình hiện tại có **ba điểm yếu đã biết** (hai điểm đầu ngay dưới, điểm thứ ba là bản xuất điểm danh đang xử lý ở đoạn kế). Vá ngay ở bước 0 (mục 8) rồi hưởng chung cho khóa học và lớp:

1. **Mức cô lập giao dịch.** Handler đang dùng `ExecuteInTransactionAsync` (mặc định `ReadCommitted`). Chụp danh sách khóa file rồi xóa hàng loạt trong hai câu lệnh riêng; một `submission_files` được thêm vào một bài nộp **đang có** giữa hai câu lệnh sẽ bị xóa theo cascade mà khóa file **chưa được ghi** vào hàng đợi, thành file mồ côi trên R2 (không mất dữ liệu DB, chỉ rò chỗ lưu). `DeleteAssignmentCommand` tránh việc này bằng `ExecuteAssignmentDeletionAsync` (`Serializable`, `ApplicationDbContext.cs` quanh dòng 368). **Việc cần làm:** thêm phương thức tương tự dùng chung (ví dụ `ExecuteAcademicDeletionAsync`), cô lập `Serializable`, ánh xạ `40001`/`40P01` thành `ACADEMIC_DELETE_CHANGED`. Cập nhật mock trong unit test.
2. **Kịch bản native chưa phủ hai cấu hình có trigger.** Bước gỡ liên kết là `UPDATE` trên `assessments` và `question_banks`, và hai bảng này có trigger chặn `UPDATE`. Đã đọc nội dung chúng:
   - `adaptive_assessment_identity_guard` (`LearningDeliverySql.cs`, hàm `guard_adaptive_parent_identity`) chỉ chặn đổi `bank_id`, `purpose`, `is_staged` của đề đã có cấu hình giao đề.
   - `legacy_bank_purpose_guard` (`QuestionCatalogSql.cs`, hàm `guard_catalog_legacy_identity`) chỉ chặn đổi `type`, `owner_id` của ngân hàng có phiên bản câu hỏi hoặc có dòng `catalog_banks`.
   
   Gỡ `program_id`/`class_id` **không** nằm trong các cột bị chặn, và không có hàm SQL nào đọc hai cột này. Nhưng kịch bản native hiện tại chỉ dùng dữ liệu đơn giản. **Việc cần làm:** thêm vào kịch bản một đề **có `assessment_delivery_configs`** và một ngân hàng **có dòng `catalog_banks`** (hoặc có `question_content_versions`), rồi chứng minh việc gỡ liên kết vẫn qua. Đây là bằng chứng thay cho kết luận đọc code.

File trên R2 cần xếp hàng dọn (đã có trong `AssignmentFileKeys` và handler): đính kèm bài tập, file bài nộp, file nguồn, ảnh trang và ảnh câu hỏi của exercise. **File xuất điểm danh** (`attendance_exports.storage_key`) **không** nằm trong danh sách đó. Đã đọc code: khi một bản xuất hoàn tất, `AttendanceExports.cs:155` ghi sẵn một dòng `assignment_file_deletions` hạn `ExpiresAt` (24 giờ); khi thất bại, `AttendanceExportWorker.FailClaimAsync` ghi dòng dọn sau 15 phút. Nên với bản xuất đã `Ready` hoặc `Failed`, xóa dòng `attendance_exports` **không** làm rò file. Nhưng với bản xuất đang `Queued`/`Processing` lúc xóa, worker có thể tải file lên **sau khi** dòng đã mất, và `FailClaimAsync` không ghi gì vì không còn dòng để cập nhật (`changed == 0`). **Việc cần làm:** trong bước xếp hàng khóa file, thêm `storage_key` của mọi `attendance_exports` trong phạm vi có khóa khác rỗng. Bảng `assignment_file_deletions` không có chỉ mục duy nhất trên `storage_key` và việc xóa file là idempotent, nên dòng trùng vô hại. Thêm một ca native cho bản xuất đang `Processing`.

### 5.6 Ngân hàng câu hỏi loại "lớp" và hai dữ liệu không có khóa ngoại

- **Ngân hàng "lớp"**: backend vẫn có (`BankType.Class`, `POST /assessments/banks`, bài kiểm tra lớp `ClassTest`), nhưng **giao diện không tạo và không hiển thị chúng** (`assessmentAdminApi.getBanks`/`create` không có nơi gọi, trang chi tiết bài kiểm tra không có liên kết dẫn tới). Sau khi xóa lớp, ngân hàng đó còn `class_id = NULL`; quyền sửa câu hỏi lấy từ mentor của lớp (`UpdateQuestionCommandHandler.cs:50`), nên sẽ không ai sửa được. **Chấp nhận**, ghi vào tài liệu, và hỏi Đại ở mục 3. Seed dev có "ELE-01 Class Bank" (`ApplicationDbContextInitializer.cs:272`); xóa lớp ELE-01 trên DB dev sẽ chạm vào nó.
- **Thông báo**: chỉ xóa những thông báo có `LinkUrl == "/student/assignments/{id}"`. Thông báo có liên kết khác (ví dụ tới lớp) có thể **còn trỏ tới trang không tồn tại**. Chấp nhận, vì đó là mặc định hiện nay của phần xóa bài tập.
- **Audit log** giữ nguyên: nó lưu `entity_id` dạng chuỗi, không có khóa ngoại.

---

## 6. Thiết kế giao diện

1. **Tổng quát hóa hộp thoại**: `DeleteProgramWithContentsDialog` → `DeleteWithContentsDialog` nhận `kind`, `id`, `name`. Gọi `programsApi`/`coursesApi`/`classesApi.deleteWithContents` và `deletionImpact` theo `kind`. Ẩn dòng không áp dụng: gốc lớp ẩn "Khóa học" và "Lớp"; gốc khóa học ẩn "Khóa học". Thêm dòng đỏ ở 5.4.
2. **Chuỗi i18n**: chuyển `academic:programs.deleteAll.*` thành `academic:deleteAll.*`. Nhãn các dòng dùng chung; `menu`, `title`, `intro`, `deleted` có hậu tố theo loại (`.program`, `.course`, `.class`) vì tiếng Việt không ghép được tên loại vào câu bằng một biến. Giữ en và vi đối xứng (`npm run test:i18n`) và không có chuỗi tiếng Anh chưa dịch trong file mới (`npm run test:quality`).
3. **Quyền hiển thị**: dùng lại `useCanDeleteProgramWithContents` (đổi tên thành `useCanDeleteWithContents`) và `offersDeleteWithContents`. Quy tắc: Admin thấy "Delete permanently" cho bản ghi rỗng và "Xóa cùng toàn bộ nội dung" cho bản ghi có nội dung; Coordinator thấy mục sau cho **mọi** bản ghi (vì không có nút xóa thường).
4. **Nơi đặt nút**:
   - Khóa học: menu hành động trong `CoursesPage.tsx` (quanh dòng 740) và `CourseInspector.tsx` (quanh dòng 214).
   - Lớp: menu hành động trong `ClassWorkspacePane.tsx` (quanh dòng 293). Trạng thái hiện có `removalAction: "archive" | "delete"`; thêm một trạng thái riêng cho hộp thoại mới thay vì nhét vào `ConfirmDialog` đang có, vì nó cần ô gõ tên và danh sách số liệu.
   - Hai vùng Admin (`/admin/academic/*`) và Coordinator (`/coordinator/*`) dùng chung component qua `AcademicRoutesContext`, nên chỉ cần làm một lần.
5. **Sau khi xóa**: xóa cache chi tiết của đối tượng, `invalidateAcademicOperations`, và điều hướng ra danh sách nếu đang mở chi tiết của đúng đối tượng đó (mẫu: `completeDeleteWithContents` trong `ProgramsPage.tsx`). Ở trang chi tiết lớp, quay về danh sách lớp **của khóa học cha** nếu còn, giữ phạm vi `programId` như phần sửa liên kết khóa học vừa làm.

---

## 7. Kế hoạch kiểm thử

### 7.1 Unit test backend (xUnit + Moq, không DB)

Mỗi test dùng tên `Method_Scenario_ExpectedResult`.

- Từ chối không chạm DB (mỗi gốc): không tồn tại → `NotFound`; sai tên (hoa/thường, dấu chấm, hai dấu cách, rỗng) → mã `ACADEMIC_DELETE_CONFIRMATION_MISMATCH`; file đang `processing` thuộc phạm vi → `ACADEMIC_DELETE_EXERCISE_PROCESSING`; file `processing` **của đối tượng khác** không chặn.
- Validator: `Id > 0`, `ConfirmName` không rỗng, tối đa 200.
- Phân quyền bằng reflection (mẫu có sẵn trong `DeleteProgramWithContentsCommandHandlerTests`): cả sáu endpoint là `Admin,Coordinator`, và endpoint xóa là `HttpPost`, không có `HttpDelete` mới. `AcademicHardDeleteAuthorizationTests` phải vẫn qua nguyên văn.
- Xem trước: `NotFound` khi không có; hai trường mới tính đúng ở biên (buổi học hôm nay đã kết thúc không đếm; buổi bị hủy không đếm).

### 7.2 Kịch bản PostgreSQL thật (`Helix.CatalogAcceptance`)

Mở rộng `NativeProgramDeletionAcceptance` (đổi tên cho đúng nghĩa) với **ba gốc** trên cùng một bộ dữ liệu có **hai chương trình, nhiều khóa học, nhiều lớp**:

- **Gốc lớp:** chỉ lớp đó và con của nó mất; lớp anh em, khóa học và chương trình cha còn nguyên; đề và ngân hàng gắn với lớp có `class_id = NULL` và **giữ nguyên `program_id`**; chuyển lớp trỏ vào lớp bị xóa mất con trỏ nhưng không chặn.
- **Gốc khóa học:** mọi lớp dưới khóa mất, `course_attendance_policies` mất theo, chương trình cha và khóa anh em còn; đề và ngân hàng giữ `program_id`.
- **Hồi quy gốc chương trình:** kết quả như hiện nay (gỡ cả hai cột).
- **Đề có `assessment_delivery_configs` và ngân hàng có `catalog_banks`/phiên bản câu hỏi** được gỡ liên kết mà **không** dính trigger (mục 5.5, điểm 2).
- **Hàng đợi dọn file:** đúng và đủ khóa file của phạm vi, không có khóa của đối tượng khác; có cả khóa của bản xuất điểm danh đang `Processing` (5.5).
- **Lỗi giữa chừng** rollback hết kể cả hàng đợi (mẫu: bảng `zz_blocker` trỏ khóa ngoại vào `classes`).
- **Đồng thời (mới):** chèn một `submission_files` vào bài nộp đang có trong lúc xóa; mong đợi `ACADEMIC_DELETE_CHANGED` và không dòng nào bị xóa dở. Chạy một lần sau khi áp mức `Serializable`.
- **Đột biến:** bỏ lần lượt bước gỡ liên kết và bước xếp hàng file, runner phải đỏ đúng chỗ (như đã làm với chương trình).

### 7.3 Trình duyệt (Playwright-Core, API giả lập)

Script mới `course-class-delete-with-contents.browser.mjs` (npm `test:academic:delete`) và cập nhật script chương trình theo hợp đồng chung:

- Coordinator thấy mục xóa cho khóa học và lớp; Admin thấy "Delete permanently" cho bản ghi rỗng và mục mới cho bản ghi có nội dung; Mentor không thấy.
- Hộp thoại hiện đúng số liệu, đúng dòng bị ẩn theo gốc, dòng cảnh báo đỏ chỉ hiện khi có phần đang vận hành.
- Nút xóa chỉ bật khi gõ đúng tên (sai hoa/thường vẫn khóa); lỗi từ server giữ hộp thoại và hiện đúng thông báo của từng mã lỗi.
- Sau khi xóa: dòng biến mất, thông báo thành công, điều hướng đúng; không cuộn ngang ở 390 px.

### 7.4 Tiêu chí xong của cả đợt

Toàn bộ mục 9 xanh; kịch bản native có đủ các nhóm trên và đã thử đột biến; kiểm tra trình duyệt mới qua; tài liệu cập nhật. Báo cáo cuối **phải nêu** những gì chưa kiểm tra (mục 10).

---

## 8. Các lát công việc (theo thứ tự)

Ước lượng của một người **mới đọc phần code này**, chưa đo: tổng khoảng **2,5 đến 3 ngày làm việc**. (Con số 1 ngày nói miệng trước đó chỉ đúng cho người đã quen code và chưa tính phần vá, kịch bản native và trình duyệt.)

| Lát | Việc | Ước lượng | Xong khi |
|---|---|---|---|
| 0 | **Vá phần chương trình**: mức `Serializable` (5.5, điểm 1), hai ca native còn thiếu (5.5, điểm 2), ca đồng thời, và khóa file của bản xuất điểm danh đang xử lý | 0,5 ngày | Native chạy, đột biến làm đỏ; unit test cập nhật |
| 1 | **Refactor** `ProgramDeletionScope` → `AcademicDeletionScope`, lệnh và truy vấn chung, DTO chung, mã lỗi `ACADEMIC_DELETE_*`; cập nhật chương trình theo | 0,5 ngày | Mọi test và native của chương trình vẫn qua; hành vi không đổi, chỉ tên và hợp đồng |
| 2 | **Gốc lớp**: scope, endpoint, hai trường cảnh báo, test native và unit | 0,5 ngày | Native gốc lớp qua, đột biến đỏ |
| 3 | **Gốc khóa học**: như trên | 0,25 ngày | Native gốc khóa học qua |
| 4 | **Giao diện**: hộp thoại chung, i18n, menu của khóa học và lớp, `api` và kiểu, điều hướng sau xóa | 0,75 ngày | `typecheck`, `lint`, `test:i18n`, `test:quality` sạch |
| 5 | **Kiểm tra trình duyệt** mới và cập nhật script chương trình | 0,5 ngày | Chạy qua, và đỏ khi bỏ từng thay đổi |
| 6 | **Tài liệu**: `AGENTS.md`, `current-state.md`, ghi chú ngân hàng lớp; chạy toàn bộ mục 9 | 0,25 ngày | Báo cáo cuối có phần "chưa kiểm tra" |

Mỗi lát tự chạy được và để cây ở trạng thái xanh. Nên commit riêng từng lát (không thêm dòng đồng tác giả).

---

## 9. Lệnh kiểm tra

Từ thư mục gốc của repo, chạy các lệnh tương ứng với phần đã đổi, và **chỉ báo "qua" khi đã chạy thật**:

```text
dotnet test backend/tests/Helix.UnitTests
dotnet ef migrations has-pending-model-changes --project backend/src/Helix.Infrastructure --startup-project backend/src/Helix.API --no-build

cd frontend
npm run typecheck
npm run lint
npm run test:i18n
npm run test:quality
npm run test:programs:delete
npm run test:programs:scope
npm run test:academic:delete        # script mới của đợt này
```

Kịch bản PostgreSQL thật cần một cụm tạm; làm đúng theo `backend/tools/Helix.CatalogAcceptance/README.md` (người chạy: user `catalog_test`, host `127.0.0.1`, cổng `55439`, **không** dùng DB dùng chung), rồi:

```text
dotnet run --project backend/tools/Helix.CatalogAcceptance -- --native
```

Mẹo nếu API đang chạy giữ `bin/Debug`: build và test vào cấu hình riêng (ví dụ `--configuration Rehearsal`) để không phải tắt API.

**Ba kiểm tra trình duyệt cũ đang đỏ sẵn trên nhánh này, không do đợt này gây ra:** `test:programs` (sai chữ "mentor gaps"), `course-workspace` (script đăng nhập Coordinator nhưng đòi nút chỉ Admin có), `class-pages-regression` và `dashboard-preview` (chờ thanh điều hướng và tiêu đề trang). Đừng nhầm chúng với lỗi mới; `test:programs` và `course-workspace` còn có đoạn kiểm tra "Delete permanently" cần sửa theo vai trò khi đụng tới.

---

## 10. Rủi ro và điều **chưa** kiểm tra

- **Chưa chạy trên DB dùng chung.** Chưa biết ở đó có ngân hàng loại "lớp" hay đề `ClassTest` thật hay không. Muốn biết cần một câu đếm chỉ-đọc theo `question_banks.type`; chỉ chạy khi chủ dự án cho phép.
- **Chưa bấm thử trên giao diện thật** với dữ liệu thật; mọi kiểm tra trình duyệt dùng API giả lập.
- **Màn hình Hope School** sau khi lô nhập mất `class_id`: `import_batches.class_id` vốn cho phép `NULL` nên về nguyên tắc hiển thị được, nhưng chưa mở thử.
- **Liên kết trong thông báo** tới lớp đã xóa có thể hỏng (5.6).
- **Hiệu năng với dữ liệu lớn** chưa đo; các câu lệnh xóa là set-based nhưng chưa thử với hàng chục nghìn bản ghi điểm danh. Nên đo một lần ở lát 2.
- **Không thể hoàn tác.** Bản sao lưu của DB là thứ duy nhất cứu được; nhắc người dùng cuối trong hộp thoại, và cân nhắc nhắc người vận hành sao lưu trước khi xóa lớn trên môi trường thật.
