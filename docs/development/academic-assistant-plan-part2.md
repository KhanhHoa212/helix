# Trợ lý AI học vụ — Đợt 2 (tạo chương trình và khóa học): kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trợ lý chat tạo được chương trình và khóa học theo từng bước trong một cuộc trò chuyện (chương trình → khóa → lớp), mỗi bước hỏi xác nhận Có/Không, rồi đi tiếp tới lớp như Đợt 1.

**Architecture:** Theo **H1** của Phần II:
- `ClassAssistantDraft` (bản nháp hiện có) thêm `Target`, `Awaiting` và các trường của chương trình, khóa học. Mặc định `Target = Class`, nên bản nháp cũ vẫn đọc được.
- Một hàm chọn evaluator theo `Target`. Thêm hai evaluator mới cho chương trình và khóa học.
- Hai lệnh xác nhận mới (`confirm-program`, `confirm-course`) dùng phần lõi tách từ handler thủ công.
- Nút Có/Không và các nút mới đi qua lệnh sửa nháp hiện có, không gọi AI.
- Frontend vẽ thẻ nháp theo `target`.

**Tech Stack:** .NET 10, MediatR, FluentValidation, EF Core 10 + Npgsql, xUnit + Moq + MockQueryable.Moq; React 19, TypeScript, TanStack Query 5, Tailwind, i18next.

**Spec:** `docs/development/academic-assistant-design.md`, **Phần II** (người làm đọc cả Phần I và kế hoạch `academic-assistant-plan-part1.md`, vì mọi quy tắc Đợt 1 vẫn giữ).

**Điều kiện bắt đầu:** Đợt 1 đã test tay và **đã commit**. Làm trên một nhánh mới tách từ commit đó.

## Global Constraints

- Mọi Global Constraints của `academic-assistant-plan-part1.md` vẫn áp dụng. Nhắc lại các điều hay vấp:
  - **không** `git commit`/`git push`; file giữ LF;
  - file `.ts/.tsx/.js/.css` trong `frontend/src` **không có ký tự tiếng Việt**, kể cả comment;
  - không có chuỗi `confirm(`, `alert(`, `prompt(` trong `frontend/src`;
  - không đụng `window`/`document`/`crypto` lúc render;
  - khung chat không gọi API khi đang đóng;
  - mọi handler kiểm vai trò bằng `ClassAssistantAccess.RequireActorAsync`;
  - `Enrich` audit trước lần `SaveChangesAsync` cuối;
  - `AssistantMessage.CreatedAt` tự gán từ clock;
  - bản nháp và payload đọc/ghi bằng `ClassAssistantJson.Options`;
  - không gán dữ liệu `AsNoTracking` vào navigation của entity đang được theo dõi.
- **Không áp migration** lên database nào khi chưa hỏi người dùng.
- Mỗi command có audit khai báo **một chuỗi cố định** `public string AuditAction => "…";`. Dùng lại `Program.Created`, `Course.Created`, `Class.Created`; **không** thêm action mới.
- Lệnh xác nhận không đi qua validator của MediatR, nên evaluator kiểm **mọi** quy tắc của validator và handler thủ công:
  - chương trình: tên ≤ 200, bắt buộc ngày bắt đầu và kết thúc, kết thúc ≥ bắt đầu, mô tả ≤ 2000, link Hope School ≤ 255;
  - khóa học: chương trình tồn tại và chưa Completed/Archived, tên ≤ 200, trình độ thuộc `CourseLevel`, mục tiêu ≤ 500, mô tả ≤ 2000.
- Chương trình tạo qua trợ lý: **Draft**, coordinator phụ trách như form thủ công. Khóa học: **Active**.
- Mỗi cuộc trò chuyện tạo **tối đa** 1 chương trình, 1 khóa học, 1 lớp. Mỗi lần bấm tạo **đúng một** thứ. Cách chặn (bổ sung sau review Phase A):
  - bản nháp có hai cờ `ProgramCreated`, `CourseCreated` (mặc định false; `AfterProgramCreated`/`AfterCourseCreated` đặt true). Khi cờ bật, phép ghép **không** chuyển sang loại đó, evaluator **không** thêm nút `newProgram`/`newCourse`, và lệnh sửa nháp `CreateProgram`/`CreateCourse` trả 409;
  - lệnh xác nhận kiểm `ProgramCreatedAt`/`CourseCreatedAt` của cuộc: đã có thì 409 `ASSISTANT_DRAFT_INVALID` với câu `AlreadyCreated`, không lưu gì.
- **Không để AI đoán trình độ.** Server quy đổi đúng sáu từ khóa, không phân biệt hoa thường hay dấu:
  - "nhập môn"/"beginner" → `Beginner`;
  - "sơ cấp"/"elementary" → `Elementary`;
  - "trung cấp"/"intermediate" → `Intermediate`.
  - Từ khác, hoặc nhắc tới hai trình độ khác nhau, thì để trống.
- Nút Có/Không và mọi nút lựa chọn không gọi AI, không tính vào giới hạn 20 tin, **không** tăng `AssistantMessageCount` (bộ đếm này dùng để tính độ trễ trung bình của AI).
- Câu chữ cố định (vi / en):
  - **Tạo xong chương trình:** "Đã tạo chương trình {name}. Bạn có muốn tạo khóa học cho chương trình này không?" / "Created program {name}. Do you want to create a course in this program?"
  - **Tạo xong khóa học:** "Đã tạo khóa {name}. Bạn có muốn tiếp tục tạo lớp cho khóa này không?" / "Created course {name}. Do you want to continue with a class for this course?"
  - **Nút:** [Có] [Không] / [Yes] [No]
  - **Kết thúc bằng Không:** "Đã kết thúc. Bấm + Mới nếu muốn tạo thêm." / "Done. Press + New to create something else."
  - **Hỏi trình độ:** "Khóa này trình độ nào?" / "Which level is this course?" — nút [Nhập môn] [Sơ cấp] [Trung cấp] / [Beginner] [Elementary] [Intermediate]
  - **Hỏi chương trình:** "Khóa này thuộc chương trình nào?" / "Which program is this course in?"
  - **Nút đi lên:**
    - `Tạo khóa mới "{text}"` / `Create new course "{text}"`
    - `Tạo chương trình mới "{text}"` / `Create new program "{text}"`
    - `Tạo chương trình mới` / `Create a new program` (khi chưa có tên)
  - **Nút trùng tên:** "Dùng chương trình đã có" / "Use the existing program"; "Dùng khóa đã có" / "Use the existing course"
  - **Nhắc xác nhận:** "Bấm nút Tạo chương trình để xác nhận." / "Press Create program to confirm."; "Bấm nút Tạo khóa học để xác nhận." / "Press Create course to confirm."
  - **Sai bước** (409 `ASSISTANT_DRAFT_INVALID`): "Bản nháp đã sang bước khác. Mở lại cuộc trò chuyện rồi thử lại." / "The draft has moved to another step. Reopen the conversation and try again."
  - **Đã tạo rồi** (409 `ASSISTANT_DRAFT_INVALID`): "Cuộc trò chuyện này đã tạo một chương trình. Bấm + Mới để tạo chương trình khác." / "This conversation already created a program. Press + New to create another."; khóa học: "Cuộc trò chuyện này đã tạo một khóa học. Bấm + Mới để tạo khóa học khác." / "This conversation already created a course. Press + New to create another."
  - **Ngoài phạm vi:** "Hiện mình chỉ hỗ trợ tạo chương trình, khóa học và lớp học." / "I can only help you create programs, courses and classes for now."
  - **AI lỗi:** "AI chưa trả lời được. Bạn thử lại, hoặc tạo thủ công." / "The assistant could not answer. Try again, or create it manually."
- Đổi tên hiển thị (mã nguồn giữ nguyên tên `ClassAssistant…`):
  - tiêu đề khung chat "Trợ lý học vụ" / "Academic assistant";
  - nút mở "Mở trợ lý học vụ" / "Open the academic assistant";
  - tiêu đề thống kê "Trợ lý AI học vụ · {{days}} ngày gần nhất" / "Academic AI assistant · last {{days}} days".
- "Cuộc đã kết thúc" không còn đồng nghĩa "đã tạo lớp":
  - câu dự phòng của `ASSISTANT_CONVERSATION_COMPLETED`: "This conversation has ended.";
  - `errors.assistantConversationCompleted`: "Cuộc trò chuyện này đã kết thúc. Bấm + Mới để bắt đầu cuộc khác." / "This conversation has ended. Press + New to start another.";
  - `composer.completedHint`: "Cuộc trò chuyện đã kết thúc; bấm + Mới để tạo tiếp." / "This conversation has ended; press + New to start another.";
  - `history.completed`: "Đã kết thúc" / "Finished".
- Các chữ hiển thị khác đổi theo phạm vi mới:
  - `stats.completionRate`: "Tỷ lệ tạo thành công" / "Creation success rate";
  - `empty.description`: "Mô tả chương trình, khóa học hoặc lớp bạn muốn tạo. Mình sẽ hỏi lại phần còn thiếu, rồi bạn xem bản nháp và bấm nút tạo." / "Describe the program, course or class you want. I will ask for what is missing, then you review the draft and press the create button.";
  - `empty.example` giữ nguyên.

## Review Focus

1. **Bản nháp và payload lưu từ Đợt 1** (không có `target`) vẫn mở được, sửa được, và tạo lớp được như cũ. Test: Task 3 `ReadDraft_WhenStoredBeforeTargets_IsClassDraft`; Task 5 `ToDto_WhenPayloadHasNoTarget_IsClassPayload`.
2. **Bấm tạo ở tab cũ** khi bản nháp đã sang bước khác hoặc đang chờ Có/Không: trả 409 `ASSISTANT_DRAFT_INVALID`, không tạo gì. Test: Task 9 `Handle_WhenDraftIsAwaitingAnswer_ThrowsDraftInvalidAndSavesNothing`, `Handle_WhenTargetIsNotProgram_ThrowsDraftInvalid`, `Handle_WhenTargetIsCourse_ThrowsDraftInvalid` (lệnh tạo lớp).
3. **Cuộc kết thúc bằng [Không]** không bị hiện "Lớp đã bị xóa" và không nhận tin mới. Test: Task 10 `GetConversation_WhenFinishedWithoutClass_DoesNotFlagClassRemoved`; Task 7 `Handle_WhenConversationFinished_ThrowsCompleted`.
4. **Từ gần giống trình độ** ("cơ bản", "basic", "nhập môn hoặc trung cấp") không bao giờ thành trình độ. Test: Task 3 `Parse_WhenWordIsNotALevelName_ReturnsNull`.
5. **Chương trình bị lưu trữ hoặc xóa** giữa lúc tạo xong chương trình và lúc tạo khóa: trả 409 `ASSISTANT_DRAFT_INVALID` kèm lý do, không phải 404 hay 500. Test: Task 9 `Handle_WhenProgramArchivedBeforeConfirm_ThrowsDraftInvalid`, `Handle_WhenProgramDeletedBeforeConfirm_ThrowsDraftInvalid`.

**Lệnh chạy test backend có lọc:** `dotnet test backend/Helix.slnx --filter "FullyQualifiedName~<Tên>"`

**Mẹo dựng dữ liệu test:**
- `AssistantTestContext` hiện có `Program` (Hope 2026, Active) và `Courses`, nhưng **chưa có DbSet `Programs`**. Task 4 thêm `List<Program> Programs` (chứa sẵn `Program`) và `Context.SetupGet(c => c.Programs)`.
- MockQueryable không nạp navigation: test phải tự gán `Course.Program`.
- `MockDbSetFactory` không sinh Id khi `Add`. Test của lệnh xác nhận gán Id trong callback `Add` (hoặc trong callback của `SaveChangesAsync`), như test tạo lớp ở Đợt 1.
- `MockDbSetFactory.CreateContext()` **không** mock `ExecuteInTransactionAsync`; Moq sẽ trả về một Task xong ngay mà không chạy callback, nên phần tạo không bao giờ chạy. Task 9 thêm vào `AssistantTestContext`:
  - setup chạy đúng callback được truyền vào;
  - cờ `InsideTransaction` (true trong lúc callback chạy), giống `InsideLock` của `ExecuteClassCreationAsync`.
- `ClassAssistantControllerTests` kiểm route bằng reflection (theory `Endpoint_UsesTheAgreedVerbAndRoute`); endpoint mới thì thêm dòng `InlineData`, không viết test gọi controller.

## Quy ước đường dẫn

- `Features/...` là `backend/src/Helix.Application/Features/...`.
- `Drafts/...`, `Commands/...`, `Queries/...`, `Replies/...`, `Prompts/...`, `Common/...`, `DTOs/...` nằm trong `backend/src/Helix.Application/Features/ClassAssistant/`.
- File test chỉ ghi tên (không có thư mục) nằm trong `backend/tests/Helix.UnitTests/Features/ClassAssistant/`.
- `components/...`, `hooks/...`, `types/...`, `api/...` nằm trong `frontend/src/features/class-assistant/`.

## Chia phase để review

Làm xong mỗi phase thì **dừng lại**, báo danh sách file đã đổi và kết quả test để review, rồi mới sang phase sau (như Đợt 1).

| Phase | Task | Kết thúc khi |
|---|---|---|
| A — Backend | 1–10 | `dotnet test backend/Helix.slnx` pass hết; `has-pending-model-changes` báo không đổi; `npm run test:audit-labels` pass |
| B — Frontend | 11–12 | typecheck, lint, build, quality, routes, i18n pass; e2e không thêm phát hiện; đã kiểm tay (nếu người dùng cho áp migration lên DB local) |
| C — Hoàn tất | 13 | Đủ mọi lệnh ở Task 13; tài liệu đã cập nhật; đã báo cáo |

## Cấu trúc file

| File | Trách nhiệm |
|---|---|
| `Features/Programs/Common/ProgramCreationCore.cs` (mới) | Phần lõi tạo chương trình, dùng chung cho form thủ công và trợ lý |
| `Features/Courses/Common/CourseCreationCore.cs` (mới) | Phần lõi tạo khóa học |
| `Features/ClassAssistant/Drafts/ClassAssistantDraft.cs` | Thêm `DraftTarget`, `Target`, `Awaiting` và các trường chương trình/khóa |
| `Features/ClassAssistant/Drafts/CourseLevelText.cs` (mới) | Quy đổi chữ sang `CourseLevel` |
| `Features/ClassAssistant/Drafts/ClassAssistantSteps.cs` (mới) | Các phép chuyển bước (hàm thuần) |
| `Features/ClassAssistant/Drafts/ProgramDraftEvaluator.cs`, `CourseDraftEvaluator.cs`, `AssistantDraftEvaluation.cs` (mới) | Kiểm tra theo loại và hàm chọn evaluator |
| `Features/ClassAssistant/Commands/ConfirmProgramDraft/*`, `ConfirmCourseDraft/*` (mới) | Hai lệnh xác nhận |
| `frontend/src/features/class-assistant/components/ProgramDraftCard.tsx`, `CourseDraftCard.tsx`, `draftCardParts.tsx` (mới) | Thẻ nháp theo loại và phần dùng chung giữa các thẻ |

---

### Task 1: Tách phần lõi tạo chương trình và khóa học (không đổi hành vi)

**Files:**
- Create: `backend/src/Helix.Application/Features/Programs/Common/ProgramCreationCore.cs`, `backend/src/Helix.Application/Features/Courses/Common/CourseCreationCore.cs`
- Modify: `Features/Programs/Commands/CreateProgram/CreateProgramCommandHandler.cs`, `Features/Courses/Commands/CreateCourse/CreateCourseCommandHandler.cs`
- Test: `backend/tests/Helix.UnitTests/Features/Programs/ProgramCreationCoreTests.cs`, `backend/tests/Helix.UnitTests/Features/Courses/CourseCreationCoreTests.cs`

**Interfaces — Produces:**
```csharp
internal sealed record NewProgramInput(string Name, string? Description, DateOnly StartDate, DateOnly EndDate, string? HopeSchoolLink);
internal sealed record CreatedProgram(Program Entity, string? CoordinatorName);
internal static class ProgramCreationCore
{
    // Thêm chương trình vào context (Draft, cắt khoảng trắng; coordinator = actorUserId nếu đó là Coordinator Active). KHÔNG lưu.
    public static Task<CreatedProgram> CreateAsync(IApplicationDbContext context, long? actorUserId, NewProgramInput input, CancellationToken ct);
}
internal sealed record NewCourseInput(long ProgramId, string Name, CourseLevel Level, string? Goal, string? Description);
internal static class CourseCreationCore
{
    // Đọc chương trình (thiếu → NotFoundException), Archived → ConflictException với đúng câu hiện có, rồi RequireOpenProgram;
    // thêm khóa Active, cắt khoảng trắng. KHÔNG lưu.
    public static Task<Course> CreateAsync(IApplicationDbContext context, NewCourseInput input, CancellationToken ct);
}
```

- [ ] **Step 1: Viết test cho phần lõi** (dựng dữ liệu bằng `AcademicCoreFixture` sẵn có, như `CreateCourseCoreTests`):
  - `CreateAsync_WhenActorIsActiveCoordinator_AssignsCoordinatorAndDraft`: `Status == Draft`, `CoordinatorId == actor`, tên đã cắt khoảng trắng;
  - `CreateAsync_WhenActorIsAdmin_LeavesCoordinatorEmpty`;
  - `CreateAsync_DoesNotSave`: `SaveChangesAsync` không được gọi;
  - khóa học: `CreateAsync_WhenProgramMissing_ThrowsNotFound`, `CreateAsync_WhenProgramArchived_ThrowsConflict`, `CreateAsync_WhenProgramCompleted_ThrowsConflict`, `CreateAsync_CreatesActiveTrimmedCourseWithoutSaving`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~CreationCoreTests"`. Kỳ vọng: FAIL (chưa có lớp).
- [ ] **Step 3:** Viết hai phần lõi. Hai handler thủ công đổi sang gọi phần lõi, rồi giữ nguyên cách lưu, `Enrich` và DTO trả về. `CreateProgramCommandHandler` truyền `request.StartDate!.Value`, `request.EndDate!.Value` (validator đã bảo đảm có).
- [ ] **Step 4:** Chạy `--filter "FullyQualifiedName~CreationCoreTests|FullyQualifiedName~CreateProgram|FullyQualifiedName~CreateCourse"`. Kỳ vọng: PASS cả test mới lẫn test cũ (`CreateCourseCoreTests`, `CreateProgramCommandHandlerTests`, `CreateCourseCommandHandlerTests`).
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 2: Lưu trữ — cột mới, loại tin mới, migration

**Files:**
- Modify: `backend/src/Helix.Domain/Enums/AssistantMessageKind.cs` (thêm `ProgramCreated`, `CourseCreated`), `backend/src/Helix.Domain/Entities/AssistantConversation.cs`, `backend/src/Helix.Infrastructure/Persistence/Configurations/AssistantConversationConfiguration.cs`
- Create: migration `AddAssistantProgramCourse` (+ Designer), cập nhật `ApplicationDbContextModelSnapshot.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantModelTests.cs`

**Interfaces — Produces** (thuộc tính mới của `AssistantConversation`):
`long? CreatedProgramId`, `Program? CreatedProgram`, `long? CreatedCourseId`, `Course? CreatedCourse`, `DateTimeOffset? ProgramCreatedAt`, `DateTimeOffset? CourseCreatedAt`, `DateTimeOffset? ClassCreatedAt`.

Cột tương ứng:
- `created_program_id`, `created_course_id`: FK **ON DELETE SET NULL**, index `idx_assistant_conversations_created_program`, `idx_assistant_conversations_created_course`;
- `program_created_at`, `course_created_at`, `class_created_at`: `timestamptz` cho phép null.

Check constraint `ck_assistant_messages_kind` thêm `'program_created', 'course_created'`. `AssistantEnumText` tự đổi tên enum sang snake_case.

- [ ] **Step 1: Viết test model:**
  - `Model_MapsCreatedProgramAndCourseWithSetNull`: FK tồn tại, `DeleteBehavior.SetNull`, đúng tên cột;
  - `Model_KindConstraintAllowsProgramAndCourseCreated`: chuỗi check constraint chứa hai giá trị mới;
  - `Model_MapsCreatedAtColumns`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~ClassAssistantModelTests"`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Sửa entity và configuration. Tạo migration:
  ```
  dotnet ef migrations add AddAssistantProgramCourse -s backend/src/Helix.API -p backend/src/Helix.Infrastructure
  ```
  Trong `Up`, **sau** các `AddColumn`, thêm câu điền dữ liệu cũ:
  ```sql
  UPDATE assistant_conversations c
  SET class_created_at = COALESCE(
      (SELECT min(m.created_at) FROM assistant_messages m
       WHERE m.conversation_id = c.conversation_id AND m.kind = 'class_created'),
      c.last_message_at)
  WHERE c.status = 'completed';
  ```
  `Down` bỏ các cột, index và FK, đồng thời trả check constraint về như cũ.
- [ ] **Step 4:** Chạy test model, rồi `dotnet ef migrations has-pending-model-changes -s backend/src/Helix.API -p backend/src/Helix.Infrastructure`. Kỳ vọng: PASS, và lệnh sau báo "No changes have been made to the model since the last migration."
- [ ] **Step 5: Checkpoint** (không commit, không áp migration).

---

### Task 3: Bản nháp có loại, các phép chuyển bước, quy đổi trình độ (hàm thuần)

**Files:**
- Modify: `Features/ClassAssistant/Drafts/ClassAssistantDraft.cs`, `Drafts/AssistantInterpretation.cs`, `Drafts/ClassAssistantDraftMerger.cs`
- Create: `Drafts/CourseLevelText.cs`, `Drafts/ClassAssistantSteps.cs`
- Test: `CourseLevelTextTests.cs`, `ClassAssistantStepsTests.cs` (mới), `ClassAssistantDraftTests.cs`, `ClassAssistantJsonTests.cs` (trong `backend/tests/Helix.UnitTests/Features/ClassAssistant/`)

**Interfaces — Produces:**
```csharp
public enum DraftTarget { Class = 0, Course = 1, Program = 2 }   // Class = 0: bản nháp cũ đọc ra là lớp
// ClassAssistantDraft — thuộc tính mới (init):
DraftTarget Target; DraftTarget? Awaiting;
long? ProgramId; string? ProgramText; string? NewProgramName; DateOnly? ProgramStartDate; DateOnly? ProgramEndDate;
string? ProgramDescription; string? HopeSchoolLink;
string? NewCourseName; CourseLevel? CourseLevel; string? CourseLevelText; string? CourseGoal; string? CourseDescription;

public static class CourseLevelText { public static CourseLevel? Parse(string? text); }

public static class ClassAssistantSteps
{
    public static ClassAssistantDraft AfterProgramCreated(ClassAssistantDraft draft, long programId); // ProgramId=id; xóa NewProgramName, ngày, mô tả, link của chương trình; Awaiting=Course
    public static ClassAssistantDraft AfterCourseCreated(ClassAssistantDraft draft, long courseId);   // CourseId=id, CourseText=null; xóa các trường khóa mới; Awaiting=Class
    public static ClassAssistantDraft Continue(ClassAssistantDraft draft);                             // Target=Awaiting, Awaiting=null (Awaiting null thì trả nguyên)
    public static ClassAssistantDraft StartNewCourse(ClassAssistantDraft draft, string name);          // Target=Course, NewCourseName=name.Trim(), CourseId/CourseText=null
    public static ClassAssistantDraft StartNewProgram(ClassAssistantDraft draft, string? name);        // Target=Program, NewProgramName=tên đã cắt hoặc null, ProgramId/ProgramText=null
    public static ClassAssistantDraft UseExistingProgram(ClassAssistantDraft draft, long programId);   // ProgramId=id, ProgramText/NewProgramName=null, Target=Course
    public static ClassAssistantDraft UseExistingCourse(ClassAssistantDraft draft, long courseId);     // CourseId=id, CourseText/NewCourseName=null, Target=Class
}
// AssistantInterpretation — thêm tham số TÙY CHỌN ở cuối (mặc định null):
DraftTarget? Target, string? ProgramText, DateOnly? ProgramStartDate, DateOnly? ProgramEndDate, string? ProgramDescription,
string? HopeSchoolLink, string? NewCourseName, string? CourseLevelText, string? CourseGoal, string? CourseDescription
```

**Quy tắc ghép (`Merge`):**
- Chép đè trường mới nào khác null.
- Có `CourseLevelText` thì lưu chữ đó và đặt `CourseLevel = CourseLevelText.Parse(text)`.
- Chuyển `Target`: `interpretation.Target` khác `null` thì lấy giá trị đó; `null` thì giữ nguyên. Prompt (Task 6) chỉ cho AI
  đặt `target` khi người dùng nói rõ muốn tạo chương trình, khóa học hay lớp. Đây là "người dùng nói rõ" ở mục II.7.2/II.14
  của thiết kế; trường hợp "tên không khớp" đi qua nút ở Task 4.
- `ProgramText`: khi `Target` sau ghép là `Program` thì gán vào `NewProgramName`; ngược lại gán vào `ProgramText` (để tìm chương trình có sẵn) và đặt `ProgramId = null`.
- `Cancel` vẫn trả `Empty` như cũ (khi đang chờ Có/Không, handler xử lý trước khi gọi `Merge`, xem Task 7).

- [ ] **Step 1: Viết test.**
  - `Parse_MapsEachLevelName`, dạng theory:
    ```
    ("nhập môn",Beginner) ("nhap mon",Beginner) ("Beginner",Beginner) ("khóa AI nhập môn",Beginner)
    ("sơ cấp",Elementary) ("SO CAP",Elementary) ("elementary",Elementary)
    ("trung cấp",Intermediate) ("trung cap",Intermediate) ("intermediate",Intermediate)
    ```
  - `Parse_WhenWordIsNotALevelName_ReturnsNull`, dạng theory: `"cơ bản"`, `"co ban"`, `"basic"`, `"advanced"`, `""`, `null`, `"nhập môn hoặc trung cấp"`.
  - `Continue_MovesToAwaitedTargetAndClearsAwaiting`.
  - `AfterProgramCreated_SetsProgramAndAwaitsCourse_KeepsClassFields`: lịch, ngày lớp, mentor, sĩ số giữ nguyên.
  - `StartNewCourse_KeepsScheduleDatesMentorAndCapacity`.
  - `UseExistingProgram_SkipsToCourse`, `UseExistingCourse_SkipsToClass`.
  - `Merge_WhenTargetProgramWithName_SwitchesToProgramAndKeepsClassFields`.
  - `Merge_WhenTargetProgramWithoutName_SwitchesToProgram` ("tạo chương trình mới trước đã").
  - `Merge_WhenTargetNull_KeepsCurrentTarget`.
  - `Merge_WhenLevelTextUnclear_StoresTextAndLeavesLevelEmpty`.
  - `ReadDraft_WhenStoredBeforeTargets_IsClassDraft`: một chuỗi JSON Đợt 1 dạng phẳng, có `courseId`, `slots`, `mentorId`, đọc ra `Target == Class`, `Awaiting == null`, các trường lớp còn nguyên.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~CourseLevelText|FullyQualifiedName~ClassAssistantSteps|FullyQualifiedName~ClassAssistantDraftTests|FullyQualifiedName~ClassAssistantJsonTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt. `Parse` so khớp trên chuỗi đã bỏ dấu bằng `AssistantText.Fold`, chỉ nhận khi khớp **trọn từ**; khớp hai trình độ khác nhau thì trả `null`.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Kỳ vọng: PASS cả test cũ.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 4: Kiểm tra bản nháp chương trình và khóa học

**Files:**
- Modify: `Drafts/DraftEvaluation.cs`, `Drafts/ClassAssistantContextLoader.cs`, `Common/ClassAssistantLimits.cs`, `Drafts/ClassAssistantDraftEvaluator.cs`, `DTOs/ClassAssistantDtos.cs`
- Create: `Drafts/ProgramDraftEvaluator.cs`, `Drafts/CourseDraftEvaluator.cs`, `Drafts/AssistantDraftEvaluation.cs`
- Test: `ProgramDraftEvaluatorTests.cs`, `CourseDraftEvaluatorTests.cs` (mới), `ClassAssistantDraftEvaluatorTests.cs`; `AssistantTestContext.cs` (thêm `Programs`)

**Interfaces — Consumes:** Task 3 (`DraftTarget`, các trường mới, `CourseLevelText`).

**Interfaces — Produces:**
```csharp
// DraftField: thêm ProgramName, ProgramDates, CourseProgram, CourseName, CourseLevel
// DraftIssueCodes (chặn trừ khi ghi "cảnh báo"):
//   program_name_too_long, program_end_before_start, program_description_too_long, hope_school_link_too_long,
//   duplicate_program_name (cảnh báo), program_not_found, program_ambiguous, program_closed,
//   course_name_too_long, course_goal_too_long, course_description_too_long,
//   duplicate_course_name (cảnh báo), course_level_unclear (không chặn; Missing đã có CourseLevel)
public sealed record ProgramDraftDto(string? Name, DateOnly? StartDate, DateOnly? EndDate, string? Description, string? HopeSchoolLink);
public sealed record CourseDraftDto(long? ProgramId, string? ProgramName, string? Name, CourseLevel? Level, string? Goal, string? Description);
// DraftEvaluation: thêm tham số tùy chọn ở cuối
//   DraftTarget Target = DraftTarget.Class, ProgramDraftDto? Program = null, CourseDraftDto? Course = null
// ResolvedDraftLabels: thêm public static ResolvedDraftLabels None { get; } = new(null, null, null, null, null, new AssistantTimetable([], false));
//   evaluator chương trình/khóa dùng None cho Labels (không tải ca học, không có lớp); AskMentor = false, SessionsPreviewCount = null
public sealed record AssistantProgramOption(long Id, string Name, DateTimeOffset CreatedAt);
public static Task<IReadOnlyList<AssistantProgramOption>> LoadOpenProgramsAsync(IApplicationDbContext context, CancellationToken ct);
//   chỉ chương trình chưa Completed/Archived, sắp CreatedAt giảm dần rồi Id giảm dần
// ClassAssistantLimits: MaxProgramChoices = 5, MaxProgramDescriptionLength = 2000, MaxHopeSchoolLinkLength = 255,
//   MaxCourseGoalLength = 500, MaxCourseDescriptionLength = 2000
public sealed class ProgramDraftEvaluator(IApplicationDbContext context)
{ public Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct); }
public sealed class CourseDraftEvaluator(IApplicationDbContext context)
{ public Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct); }
public static class AssistantDraftEvaluation
{ public static Task<DraftEvaluation> EvaluateAsync(IApplicationDbContext context, IDateTimeService clock,
      ClassAssistantDraft draft, string language, CancellationToken ct); }   // chọn evaluator theo draft.Target
```

**Nút lựa chọn mới** (`DraftChoice.Field` → `Value`), nhãn theo `language` và đúng câu ở Global Constraints:
- `program` → id;
- `newProgram` → tên, hoặc `""` khi chưa có tên;
- `newCourse` → tên;
- `level` → `Beginner` | `Elementary` | `Intermediate`;
- `useExisting` → `program:{id}` hoặc `course:{id}`.

**Quy tắc của khóa học:**
- `NewCourseName` trống → Missing `CourseName`.
- Có `ProgramId`:
  - chương trình phải tồn tại và còn mở; không thì vấn đề chặn `program_not_found` / `program_closed`, và đặt `ProgramId = null`.
- Không có `ProgramId` mà có `ProgramText`: tìm theo trọn từ như cách tìm khóa hiện nay.
  - 1 kết quả → đặt `ProgramId`;
  - nhiều kết quả → `program_ambiguous` + các nút `program`;
  - 0 kết quả → `program_not_found` + nút `newProgram` mang đúng chữ người dùng gõ.
- Không có cả hai → Missing `CourseProgram` + 5 nút `program` (mới tạo nhất trước) + nút `newProgram` với giá trị `""`.
- Thiếu trình độ → Missing `CourseLevel` + 3 nút `level`. Nếu có `CourseLevelText` mà không quy đổi được thì thêm vấn đề không chặn `course_level_unclear` (args `text`).
- Trùng tên (bỏ dấu, không phân biệt hoa thường, bỏ khoảng trắng thừa) với khóa **cùng chương trình**, chưa Archived → cảnh báo + nút `useExisting` `course:{id}`.

**Quy tắc của chương trình:**
- `NewProgramName` trống → Missing `ProgramName`. Thiếu một trong hai ngày → Missing `ProgramDates`.
- Không có quy tắc "ngày phải ở tương lai": form thủ công cũng không có.
- Trùng tên với chương trình chưa Completed/Archived → cảnh báo + nút `useExisting` `program:{id}`.

**Lớp:**
- Khi tên khóa gõ không khớp khóa nào hoặc khớp nhiều khóa, thêm nút `newCourse` mang đúng `CourseText`.

- [ ] **Step 1: Viết test.**
  - Chương trình:
    - `EvaluateAsync_WhenNameAndDatesMissing_ReportsBothMissing`;
    - `EvaluateAsync_WhenEndBeforeStart_Blocks`;
    - `EvaluateAsync_WhenNameLongerThan200_Blocks`;
    - `EvaluateAsync_WhenDescriptionOrLinkTooLong_Blocks`;
    - `EvaluateAsync_WhenSameNameExists_WarnsWithUseExisting` (gõ "hope 2026", có sẵn "Hope 2026");
    - `EvaluateAsync_WhenSameNameIsArchived_DoesNotWarn`;
    - `EvaluateAsync_WhenComplete_CanConfirm`.
  - Khóa học:
    - `EvaluateAsync_WhenProgramNotGiven_OffersFiveNewestOpenProgramsAndNewProgram`;
    - `EvaluateAsync_WhenProgramTextMatchesNone_OffersCreateProgramWithText`;
    - `EvaluateAsync_WhenProgramTextMatchesTwo_BlocksWithChoices`;
    - `EvaluateAsync_WhenProgramArchivedOrCompleted_Blocks`;
    - `EvaluateAsync_WhenLevelMissing_OffersThreeLevelChoices`;
    - `EvaluateAsync_WhenLevelTextUnclear_KeepsLevelEmptyAndExplains`;
    - `EvaluateAsync_WhenSameNameInSameProgram_WarnsWithUseExisting`;
    - `EvaluateAsync_WhenComplete_CanConfirm`.
  - Lớp: `EvaluateAsync_WhenCourseNotFound_OffersCreateCourseWithText`.
  - Hàm chọn: `EvaluateAsync_UsesEvaluatorOfTarget`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~DraftEvaluator"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt. `CanConfirm = missing rỗng && không có vấn đề chặn`, giống bản nháp lớp. Evaluation điền `Target`, cùng `Program` hoặc `Course` của bước đó.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Kỳ vọng: PASS, kể cả toàn bộ test evaluator của Đợt 1.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 5: Câu trả lời theo mẫu, payload và DTO tin nhắn

**Files:**
- Modify: `Replies/ClassAssistantReplyComposer.cs`, `DTOs/ClassAssistantDtos.cs`, `Common/ClassAssistantConversations.cs`
- Test: `ClassAssistantReplyComposerTests.cs`, `ClassAssistantJsonTests.cs`

**Interfaces — Consumes:** Task 4 (`DraftEvaluation` có `Target`, `Program`, `Course`).

**Interfaces — Produces:**
```csharp
// ClassAssistantPayloadDto: thêm tham số tùy chọn ở cuối
//   DraftTarget Target = DraftTarget.Class, ProgramDraftDto? Program = null, CourseDraftDto? Course = null, DraftTarget? Awaiting = null
public sealed record CreatedItemPayloadDto(DraftTarget Kind, long? Id, string Name, IReadOnlyList<DraftChoice> Choices);
// ClassAssistantMessageDto: thêm tham số tùy chọn ở cuối CreatedItemPayloadDto? CreatedItem = null
// ClassAssistantReplyComposer:
public static ClassAssistantPayloadDto ToPayload(DraftEvaluation evaluation, string language);  // điền Target, Program, Course, Awaiting = evaluation.Draft.Awaiting
public static string ProgramCreated(string name, string language);
public static string CourseCreated(string name, string language);
public static IReadOnlyList<DraftChoice> ContinueChoices(string language);  // ("continue","",Có|Yes), ("finish","",Không|No)
public static string Finished(string language);
public static string AwaitingReminder(DraftTarget next, string language);   // nhắc lại đúng câu hỏi của bước kế tiếp
public static ClassAssistantPayloadDto AwaitingPayload(DraftEvaluation evaluation, string language);
//   = ToPayload(evaluation, language) with { Missing = [], Issues = [], Notices = null, Choices = ContinueChoices(language),
//     AskMentor = false, CanConfirm = false }   (Awaiting vẫn lấy từ bản nháp, nên giao diện ẩn thẻ và hiện hai nút)
public static string WrongStep(string language);
```

**Việc cần làm:**
- `Compose` theo `Target`: dòng "Mình đã ghi nhận", câu hỏi cho từng `DraftField` mới, câu nhắc xác nhận theo loại.
  Khi người dùng bảo "tạo đi" mà bản nháp chưa đủ, câu mở đầu theo loại: "Bản nháp chưa đủ để tạo chương trình." / "The draft is not ready to create a program yet." (khóa học: "…tạo khóa học." / "…create a course yet."; lớp giữ câu cũ).
- `IssueText` và `MissingText` có câu vi/en cho mọi mã và trường mới.
- `ToDto` đọc `PayloadJson` của tin `ProgramCreated`/`CourseCreated` thành `CreatedItem`.

- [ ] **Step 1: Viết test.**
  - `Compose_ForProgramDraftMissingDates_AsksForDatesInRequestLanguage` (vi và en);
  - `Compose_ForCourseDraftMissingLevel_AsksLevel`;
  - `IssueText_ForEveryNewCode_UsesOnlyTheRequestLanguage`: theory qua 13 mã mới, câu "en" không có ký tự tiếng Việt;
  - `ProgramCreated_UsesExactCopy`, `CourseCreated_UsesExactCopy`: so đúng nguyên văn câu ở Global Constraints;
  - `ToPayload_CarriesTargetProgramCourseAndAwaiting`;
  - `AwaitingPayload_HasOnlyYesNoChoicesAndCannotConfirm`;
  - `ToDto_WhenPayloadHasNoTarget_IsClassPayload`: payload JSON Đợt 1 đọc ra `Target == Class`, `Program == null`;
  - `ToDto_ReadsCreatedItemForProgramAndCourseKinds`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~ClassAssistantReplyComposer|FullyQualifiedName~ClassAssistantJsonTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Kỳ vọng: PASS.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 6: Prompt và khuôn JSON của Gemini

**Files:**
- Modify: `backend/src/Helix.Application/Contracts/Services/IClassAssistantInterpreter.cs`, `Features/ClassAssistant/Prompts/ClassAssistantPrompt.cs`
- Test: `ClassAssistantPromptTests.cs`, `backend/tests/Helix.UnitTests/Services/GeminiClassAssistantInterpreterTests.cs` (chỉ cần vẫn pass)

**Interfaces — Consumes:** Task 3 (`AssistantInterpretation` mới), Task 4 (`AssistantProgramOption`).

**Interfaces — Produces:**
- `AssistantInterpretationRequest` thêm tham số cuối `IReadOnlyList<AssistantProgramOption>? Programs = null`.
- `ClassAssistantPrompt.Version = "class-assistant-v2"`.

**Việc cần làm:**
- Khuôn JSON thêm các trường sau, giữ thứ tự cũ và nối thêm vào `propertyOrdering`:
  - `target` (STRING, nullable, enum `program`/`course`/`class`);
  - `programText`, `programStartDate`, `programEndDate`, `programDescription`, `hopeSchoolLink`;
  - `newCourseName`, `courseLevelText`, `courseGoal`, `courseDescription`.
- `Build` thêm:
  - danh sách chương trình (chỉ `id` và tên);
  - ba quy tắc: ngày của chương trình tách khỏi ngày của lớp, kèm một ví dụ cho mỗi loại; `courseLevelText` chép nguyên văn, không quy đổi; chỉ đặt `target` khi người dùng nói rõ muốn tạo chương trình, khóa hay lớp.
- `Build` sửa ba chỗ đang viết riêng cho lớp:
  - câu mở đầu: trợ lý tạo chương trình, khóa học và lớp (không còn "class creation assistant");
  - quy tắc `intent`:
    - `confirm` là đồng ý tạo, **hoặc** trả lời "có" cho câu hỏi "Bạn có muốn…";
    - `cancel` là muốn làm lại từ đầu, **hoặc** trả lời "không" cho câu hỏi đó;
    - `off_topic` chỉ khi câu gõ không nói về việc tạo chương trình, khóa học hay lớp.
  - phần tóm tắt bản nháp `DraftSummary`: đây là phép **chọn trường** cố định, trường mới không tự có. Thêm:
    - `target`, `awaiting`;
    - `programText`, `newProgramName`, `programStartDate`, `programEndDate`;
    - `newCourseName`, `courseLevelText`.
    - Giữ nguyên cách tóm tắt mentor là `none`/`selected`/`deferred`; **không** thêm mô tả, mục tiêu hay link (không cần cho việc đọc hiểu).
- `Parse` đọc các trường mới.

- [ ] **Step 1: Viết test.**
  - `Parse_ReadsProgramAndCourseFields`;
  - `Parse_WhenTargetUnknown_LeavesTargetNull`;
  - `Parse_KeepsCourseLevelTextVerbatim`;
  - `Build_ListsOpenProgramsByIdAndNameOnly`: prompt có tên chương trình, không có tên coordinator hay tên mentor;
  - `Build_TellsModelToKeepProgramAndClassDatesApart`;
  - `Build_DraftSummaryIncludesTargetAndProgramCourseFields_ButNoMentorName`;
  - `Build_TreatsProgramAndCourseRequestsAsOnTopic`: phần quy tắc nêu `off_topic` chỉ cho việc không phải tạo chương trình, khóa hay lớp.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~ClassAssistantPromptTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy `--filter "FullyQualifiedName~ClassAssistantPromptTests|FullyQualifiedName~GeminiClassAssistantInterpreterTests"`. Kỳ vọng: PASS.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 7: Lệnh gửi tin — chọn evaluator theo loại và trả lời câu hỏi Có/Không

**Files:**
- Modify: `Commands/SendMessage/SendClassAssistantMessageCommandHandler.cs`
- Test: `SendClassAssistantMessageCommandHandlerTests.cs`

**Interfaces — Consumes:** Task 3 (`ClassAssistantSteps`), Task 4 (`AssistantDraftEvaluation`, `LoadOpenProgramsAsync`), Task 5 (composer), Task 6 (`Programs` trong request).

**Hành vi:**
- Gửi `Programs` vào request của interpreter.
- Thay `ClassAssistantDraftEvaluator` bằng `AssistantDraftEvaluation.EvaluateAsync`. Việc đánh dấu `MentorAsked` chỉ làm khi `Target == Class`.
- Nếu `draft.Awaiting != null`, xử lý **trước** `Merge`:
  - `Cancel` → bản nháp `Awaiting = null`, `conversation.Status = Completed`; câu trả lời là `Finished(language)`, không có payload;
  - `Confirm` hoặc `ProvideInfo` → `Continue(draft)` rồi `Merge` thông tin vừa gõ (câu "có, khóa AI nhập môn" có thể được đọc là `confirm` mà vẫn mang thông tin), đánh giá lại, `Compose` với ý định `ProvideInfo`;
  - `OffTopic` → câu trả lời là `AwaitingReminder(draft.Awaiting.Value, language)`, payload là `AwaitingPayload(evaluation của bản nháp hiện tại, language)`; bản nháp giữ nguyên.
- Câu dự phòng của `ASSISTANT_CONVERSATION_COMPLETED` đổi thành "This conversation has ended."

- [ ] **Step 1: Viết test.**
  - `Handle_WhenAwaitingAndUserSaysNo_CompletesConversationWithoutCreating`;
  - `Handle_WhenAwaitingAndUserSaysYesWithCourseInfo_ContinuesToCourseWithInfo` (theory: ý định `confirm` và `provide_info` đều giữ thông tin);
  - `Handle_WhenAwaitingAndOffTopic_RepeatsQuestion`: payload có `Awaiting` và đúng 2 nút `continue`/`finish`, `CanConfirm == false`;
  - `Handle_WhenTargetProgram_EvaluatesProgramDraft`;
  - `Handle_WhenConversationFinished_ThrowsCompleted`;
  - `Handle_SendsOpenProgramsToInterpreter`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~SendClassAssistantMessageCommandHandlerTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Kỳ vọng: PASS, kể cả các test chống trùng tin (retry) của Đợt 1.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 8: Lệnh sửa nháp — các nút mới, Có/Không, ✎ của chương trình và khóa học

**Files:**
- Modify: `DTOs/ClassAssistantDtos.cs` (`ClassAssistantDraftEdit`, `ClassAssistantDraftUpdatedDto`), `Commands/UpdateDraft/UpdateClassAssistantDraftCommandValidator.cs`, `Commands/UpdateDraft/UpdateClassAssistantDraftCommandHandler.cs`
- Test: `UpdateClassAssistantDraftCommandHandlerTests.cs`, `UpdateClassAssistantDraftCommandValidatorTests.cs` (tạo mới nếu chưa có)

**Interfaces — Produces:**
```csharp
// ClassAssistantDraftEdit: thêm tham số tùy chọn ở cuối
//   long? ProgramId = null, string? ProgramName = null, DateOnly? ProgramStartDate = null, DateOnly? ProgramEndDate = null,
//   string? NewCourseName = null, CourseLevel? CourseLevel = null, string? CreateProgram = null, string? CreateCourse = null,
//   string? UseExisting = null, bool ReaskProgram = false, bool ContinueNext = false, bool Finish = false
// ClassAssistantDraftUpdatedDto: thêm tham số tùy chọn ở cuối ClassAssistantMessageDto? AssistantMessage = null
```

**Validator:**
- `HasAnyChange` tính cả các trường mới.
- `ProgramName`, `NewCourseName`, `CreateProgram`, `CreateCourse` sau khi cắt khoảng trắng ≤ 200.
- `ProgramEndDate ≥ ProgramStartDate` khi có cả hai.
- `CourseLevel` thuộc enum.
- `UseExisting` khớp `^(program|course):\d+$`.
- `ContinueNext` và `Finish` không cùng lúc.

**Handler:**
- Đang chờ (`Awaiting != null`) thì chỉ nhận `ContinueNext` hoặc `Finish`; trường sửa khác → 409 `ASSISTANT_DRAFT_INVALID` với câu `WrongStep`. Không chờ mà gửi `ContinueNext` hoặc `Finish` → cũng 409 như vậy.
- `Finish` → `Awaiting = null`, `Status = Completed`; tin `DraftEdit` "Không tạo thêm" / "Nothing more"; không có payload.
- `ContinueNext` → `Continue(draft)`.
- Đổi bước theo nút:
  - `CreateCourse` → `StartNewCourse`;
  - `CreateProgram` → `StartNewProgram` (`""` nghĩa là chưa có tên);
  - `UseExisting` → `UseExistingProgram` hoặc `UseExistingCourse`.
- `ReaskProgram` → `ProgramId = null`, `ProgramText = null`.
- Các trường của chương trình và khóa ghi vào trường tương ứng của bản nháp.
- Tin `DraftEdit` vẫn mang payload của evaluation như hiện nay (trừ `Finish`).
- Khi `Target` đổi (Continue, Create…, UseExisting): ngoài tin `DraftEdit`, thêm **một** tin `Assistant`/`Text`:
  - nội dung là `Compose(evaluation, ProvideInfo, language).Text`, payload của evaluation;
  - trả về ở `AssistantMessage`;
  - **không** tăng `AssistantMessageCount`, **không** tăng `UserMessageCount`.
- Câu dự phòng của `ASSISTANT_CONVERSATION_COMPLETED` trong handler này cũng đổi thành "This conversation has ended."
- Dòng tóm tắt của tin `DraftEdit` (hàm `Summary`) thêm các mục sau, cùng dạng "Đã sửa: …" / "Updated: …" và nối bằng "; " như hiện có:

| Thao tác | vi | en |
|---|---|---|
| `ProgramName` | `Tên chương trình → {tên}` | `Program name → {name}` |
| `ProgramStartDate`/`ProgramEndDate` | `Thời gian chương trình → {dd/MM/yyyy} – {dd/MM/yyyy}` | `Program period → …` |
| `ProgramId`, `ReaskProgram` | `Chương trình → {tên}` hoặc `Chương trình → chọn lại` | `Program → {name}` / `Program → choose again` |
| `NewCourseName` | `Tên khóa → {tên}` | `Course name → {name}` |
| `CourseLevel` | `Trình độ → {Nhập môn/Sơ cấp/Trung cấp}` | `Level → {Beginner/Elementary/Intermediate}` |
| đổi bước (`ContinueNext`, `CreateCourse`, `CreateProgram`, `UseExisting`) | `Chuyển sang → tạo khóa học` / `tạo chương trình` / `tạo lớp` | `Next → create a course` / `create a program` / `create a class` |
| `Finish` | `Không tạo thêm` (dòng riêng, không có "Đã sửa:") | `Nothing more` |

- [ ] **Step 1: Viết test.**
  - Handler:
    - `Handle_WhenContinueNext_MovesToCourseAndAddsTemplateReply` (hai bộ đếm không đổi);
    - `Handle_WhenFinish_CompletesConversation`;
    - `Handle_WhenContinueWithoutAwaiting_ThrowsDraftInvalid`;
    - `Handle_WhenEditingWhileAwaiting_ThrowsDraftInvalid`;
    - `Handle_WhenCreateCourseFromClassDraft_KeepsClassFields`;
    - `Handle_WhenUseExistingProgram_SkipsToCourseDraft`;
    - `Handle_WhenLevelChosen_SetsLevel`;
    - `Handle_WhenReaskProgram_ClearsProgram`.
  - Validator:
    - `Validate_WhenContinueAndFinishTogether_Fails`;
    - `Validate_WhenUseExistingMalformed_Fails`;
    - `Validate_WhenProgramEndBeforeStart_Fails`.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~UpdateClassAssistantDraft"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Kỳ vọng: PASS.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 9: Lệnh xác nhận chương trình và khóa học; chặn sai bước ở lệnh tạo lớp

**Files:**
- Create: `Commands/ConfirmProgramDraft/ConfirmAssistantProgramDraftCommand.cs` (+ `Handler`), `Commands/ConfirmCourseDraft/ConfirmAssistantCourseDraftCommand.cs` (+ `Handler`)
- Modify: `Commands/ConfirmDraft/ConfirmClassAssistantDraftCommandHandler.cs`, `backend/src/Helix.API/Controllers/ClassAssistantController.cs`, `DTOs/ClassAssistantDtos.cs`
- Modify (test): `AssistantTestContext.cs`: thêm setup `ExecuteInTransactionAsync` chạy đúng callback, và cờ `InsideTransaction` (xem "Mẹo dựng dữ liệu test")
- Test: `ConfirmAssistantProgramDraftCommandHandlerTests.cs`, `ConfirmAssistantCourseDraftCommandHandlerTests.cs` (mới), `ConfirmClassAssistantDraftCommandHandlerTests.cs`, `ClassAssistantControllerTests.cs`

**Interfaces — Consumes:** Task 1 (hai phần lõi), Task 2 (cột mới), Task 3 (`AfterProgramCreated`, `AfterCourseCreated`), Task 4 (evaluator), Task 5 (composer, `CreatedItemPayloadDto`).

**Interfaces — Produces:**
```csharp
public sealed record ConfirmAssistantProgramDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language)
    : IRequest<ClassAssistantCreatedResultDto>, IAuditableCommand
{
    public string AuditAction => "Program.Created";
    public string AuditEntityType => "Program";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Created via AI assistant, conversation #{ConversationId}.";
}
// ConfirmAssistantCourseDraftCommand: giống hệt, với "Course.Created" / "Course"
public sealed record ClassAssistantCreatedResultDto(long ConversationId, DateTimeOffset Version, long CreatedId, string Name,
    ClassAssistantMessageDto SystemMessage);
// ClassAssistantController — hai action mới, dùng lại ConfirmClassAssistantDraftRequest, mỏng như ConfirmDraft:
//   [HttpPost("conversations/{id:long}/confirm-program")] public async Task<IActionResult> ConfirmProgramDraft(long id, [FromBody] ConfirmClassAssistantDraftRequest request, CancellationToken cancellationToken)
//   [HttpPost("conversations/{id:long}/confirm-course")]  public async Task<IActionResult> ConfirmCourseDraft(long id, [FromBody] ConfirmClassAssistantDraftRequest request, CancellationToken cancellationToken)
```

**Thứ tự trong handler** (giống lệnh tạo lớp):
1. Kiểm vai trò; đọc cuộc của chính người gọi bằng `GetOwnedAsync`.
2. Kiểm cuộc còn mở và `expectedVersion`: `Completed` → 409 COMPLETED; sai version → 409 CHANGED.
3. `draft.Target` sai loại, hoặc `Awaiting != null` → 409 `ASSISTANT_DRAFT_INVALID` với câu `WrongStep`.
4. Đánh giá bằng evaluator của loại đó. `!CanConfirm` → 409 `ASSISTANT_DRAFT_INVALID`, kèm câu của vấn đề chặn đầu tiên, hoặc `MissingText`.
5. Trong `context.ExecuteInTransactionAsync`:
   - đọc lại `Status`/`UpdatedAt` bằng `AsNoTracking`;
   - gọi phần lõi:
     - chương trình: `NewProgramInput(draft.NewProgramName!, draft.ProgramDescription, draft.ProgramStartDate!.Value, draft.ProgramEndDate!.Value, draft.HopeSchoolLink)`, `actorUserId = actor.Id`;
     - khóa học: `NewCourseInput(draft.ProgramId!.Value, draft.NewCourseName!, draft.CourseLevel!.Value, draft.CourseGoal, draft.CourseDescription)`;
     - `draft` ở đây là `evaluation.Draft`;
   - `SaveChangesAsync` để có Id;
   - cập nhật cuộc trò chuyện:
     - `CreatedProgramId` (hoặc `CreatedCourseId`) = Id vừa tạo;
     - `ProgramCreatedAt` (hoặc `CourseCreatedAt`) = `now`;
     - `Title` = tên vừa tạo;
     - `LastMessageAt` = `now`;
     - `CurrentDraftJson` = `WriteDraft(AfterProgramCreated(evaluation.Draft, id))` (hoặc `AfterCourseCreated(evaluation.Draft, id)`). Dùng `evaluation.Draft` chứ không dùng bản nháp thô, vì evaluator đã điền `ProgramId` tìm được từ chữ người dùng gõ;
   - thêm tin `System` loại `ProgramCreated`/`CourseCreated`: nội dung là `ProgramCreated(name, language)` (hoặc `CourseCreated`), payload `CreatedItemPayloadDto(kind, id, name, ContinueChoices(language))`;
   - `Enrich(id, details)`;
   - `SaveChangesAsync` lần cuối.
6. Ánh xạ lỗi:
   - `DbUpdateConcurrencyException` (kể cả khi nằm trong `ConflictException`) → 409 `ASSISTANT_CONVERSATION_CHANGED`;
   - `NotFoundException` từ phần lõi khóa học → 409 `ASSISTANT_DRAFT_INVALID` với câu `DraftTargetMissing`;
   - `ConflictException` vì chương trình đã đóng → 409 `ASSISTANT_DRAFT_INVALID` với câu của `program_closed`.

**Lệnh tạo lớp:** chặn thêm `Target != Class || Awaiting != null` (409 `WrongStep`); khi tạo xong gán `ClassCreatedAt = now`. Câu dự phòng của COMPLETED đổi thành "This conversation has ended."

- [ ] **Step 1: Viết test.**
  - Chương trình:
    - `Handle_WhenProgramDraftComplete_CreatesOneDraftProgramAndAsksAboutCourse`: 1 chương trình, `Draft`, coordinator là người gọi; tin `ProgramCreated` có 2 nút `continue`/`finish`; bản nháp `Awaiting == Course`, `ProgramId` là Id mới; có `ProgramCreatedAt`; `Title` là tên chương trình;
    - `Handle_WhenDraftIsAwaitingAnswer_ThrowsDraftInvalidAndSavesNothing`;
    - `Handle_WhenTargetIsNotProgram_ThrowsDraftInvalid`;
    - `Handle_WhenVersionStale_ThrowsChanged`;
    - `Handle_WhenDraftIncomplete_ThrowsDraftInvalidWithReason`;
    - `Command_DeclaresProgramCreatedAudit`.
  - Khóa học:
    - `Handle_WhenCourseDraftComplete_CreatesActiveCourseAndAsksAboutClass`;
    - `Handle_WhenProgramArchivedBeforeConfirm_ThrowsDraftInvalid`;
    - `Handle_WhenProgramDeletedBeforeConfirm_ThrowsDraftInvalid`;
    - `Command_DeclaresCourseCreatedAudit`.
  - Lớp: `Handle_WhenTargetIsCourse_ThrowsDraftInvalid`, `Handle_WhenClassCreated_SetsClassCreatedAt`.
  - Tạo bên trong giao dịch: `Handle_AddsProgramInsideTransaction`, `Handle_AddsCourseInsideTransaction` (cờ `InsideTransaction` là `true` lúc `Programs.Add`/`Courses.Add` được gọi).
  - Controller: thêm hai dòng vào theory `Endpoint_UsesTheAgreedVerbAndRoute`:
    - `(nameof(ClassAssistantController.ConfirmProgramDraft), typeof(HttpPostAttribute), "conversations/{id:long}/confirm-program")`;
    - `(nameof(ClassAssistantController.ConfirmCourseDraft), typeof(HttpPostAttribute), "conversations/{id:long}/confirm-course")`.
    - Test sẵn có `OnlyTheMessageEndpointReachesGeminiSoOnlyItIsRateLimited` phải vẫn pass, nghĩa là hai endpoint mới **không** gắn giới hạn tần suất.
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~Confirm|FullyQualifiedName~ClassAssistantControllerTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy `--filter "FullyQualifiedName~Confirm|FullyQualifiedName~ClassAssistantControllerTests|FullyQualifiedName~AuditActionLabelCoverageTests"`, rồi `cd frontend; npm run test:audit-labels`. Kỳ vọng: PASS.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 10: Lịch sử và thống kê

**Files:**
- Modify: `DTOs/ClassAssistantDtos.cs`, `Queries/GetConversation/GetClassAssistantConversationQueryHandler.cs`, `Queries/GetConversations/GetClassAssistantConversationsQueryHandler.cs`, `Queries/GetStats/GetClassAssistantStatsQuery.cs`, `Queries/GetStats/GetClassAssistantStatsQueryHandler.cs`
- Test: `ClassAssistantHistoryTests.cs`, `ClassAssistantStatsTests.cs`

**Interfaces — Produces:**
- `ClassAssistantConversationDto` thêm tham số tùy chọn ở cuối: `long? CreatedProgramId = null, long? CreatedCourseId = null, bool CreatedProgramRemoved = false, bool CreatedCourseRemoved = false`.
- `ClassAssistantStatsDto` thêm tham số tùy chọn ở cuối: `int ProgramsCreated = 0, int CoursesCreated = 0`.

**Cách tính:**
- Cờ "đã bị xóa" của cả ba loại: `XCreatedAt != null && CreatedXId == null`. Cờ của lớp **không** còn dựa vào `Status`. Sửa ở cả hai query.
- Thống kê:
  - `ClassesCreated` đếm `ClassCreatedAt != null`;
  - `ProgramsCreated`, `CoursesCreated` đếm cột thời điểm tương ứng;
  - `CompletionRate` = số cuộc có ít nhất một cột thời điểm khác null / tổng số cuộc.
  - Vẫn là **một** truy vấn gom nhóm.

- [ ] **Step 1: Viết test.**
  - `GetConversation_WhenFinishedWithoutClass_DoesNotFlagClassRemoved`;
  - `GetConversation_WhenCreatedProgramDeleted_FlagsProgramRemoved`;
  - `GetConversations_WhenCreatedClassDeleted_StillFlagsClassRemoved`;
  - `Stats_CountsProgramsCoursesClassesFromTimestamps`;
  - `Stats_WhenCreatedItemsDeleted_CountsStay`;
  - `Stats_CompletionRateCountsConversationsThatCreatedAnything`;
  - cập nhật `Totals_TranslatesToOneGroupedSqlQuery` (vẫn đúng một câu SQL có `GROUP BY`).
- [ ] **Step 2:** Chạy `--filter "FullyQualifiedName~ClassAssistantHistoryTests|FullyQualifiedName~ClassAssistantStatsTests"`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2, rồi chạy toàn bộ `dotnet test backend/Helix.slnx`. Kỳ vọng: PASS tất cả.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 11: Frontend — hợp đồng API và chữ hiển thị

**Files:**
- Modify: `frontend/src/features/class-assistant/types/index.ts`, `frontend/src/features/class-assistant/api/classAssistantApi.ts`, `frontend/src/shared/i18n/locales/vi.json`, `en.json`

**Interfaces — Produces** (camelCase, enum là chuỗi PascalCase như backend):
```ts
export type DraftTarget = "Class" | "Course" | "Program";
export type CourseLevel = "Beginner" | "Elementary" | "Intermediate";
// DraftField thêm "ProgramName" | "ProgramDates" | "CourseProgram" | "CourseName" | "CourseLevel"
// AssistantMessageKind thêm "ProgramCreated" | "CourseCreated"
// DraftChoice.field thêm "program" | "newProgram" | "newCourse" | "level" | "useExisting" | "continue" | "finish"
export interface ProgramDraft { name: string | null; startDate: string | null; endDate: string | null; description: string | null; hopeSchoolLink: string | null }
export interface CourseDraft { programId: number | null; programName: string | null; name: string | null; level: CourseLevel | null; goal: string | null; description: string | null }
// ClassAssistantPayload thêm: target: DraftTarget; program: ProgramDraft | null; course: CourseDraft | null; awaiting: DraftTarget | null
export interface CreatedItemPayload { kind: DraftTarget; id: number | null; name: string; choices: DraftChoice[] }
// ClassAssistantMessage thêm: createdItem: CreatedItemPayload | null
// ClassAssistantDraftEdit thêm: programId?, programName?, programStartDate?, programEndDate?, newCourseName?,
//   courseLevel?: CourseLevel, createProgram?, createCourse?, useExisting?, reaskProgram?, continueNext?, finish?
// ClassAssistantDraftUpdated thêm: assistantMessage: ClassAssistantMessage | null
// ClassAssistantConversation thêm: createdProgramId, createdCourseId: number | null; createdProgramRemoved, createdCourseRemoved: boolean
export interface ClassAssistantCreatedResult { conversationId: number; version: string; createdId: number; name: string; systemMessage: ClassAssistantMessage }
// ClassAssistantStats thêm: programsCreated: number; coursesCreated: number
// classAssistantApi thêm:
//   confirmProgram(conversationId, input: { expectedVersion; language }, config?): Promise<ClassAssistantCreatedResult>  // POST .../confirm-program
//   confirmCourse(conversationId, input, config?): Promise<ClassAssistantCreatedResult>                                // POST .../confirm-course
```

**Locale:**
- Namespace `classAssistant`: các key đổi tên và đổi nghĩa ở Global Constraints; thêm `draft.programTitle`, `draft.courseTitle`, `draft.program`, `draft.programName`, `draft.level`, `draft.description`, `draft.createProgram`, `draft.createCourse`, `levels.Beginner|Elementary|Intermediate`, `messages.openProgram`, `messages.openCourse`, `messages.programRemoved`, `messages.courseRemoved`, `stats.programsCreated`, `stats.coursesCreated`.
- Nhãn trình độ tiếng Việt lấy đúng `academic.level.*` (Nhập môn / Sơ cấp / Trung cấp).
- Đổi `errors.assistantConversationCompleted`, `stats.completionRate`, `empty.description` theo Global Constraints.

- [ ] **Step 1:** Cài đặt types, api và locale.
- [ ] **Step 2: Kiểm tra.** Chạy `cd frontend; npm run typecheck; npm run lint; npm run test:quality; npm run test:i18n`. Kỳ vọng: 0 lỗi; i18n hai ngôn ngữ đủ key như nhau.
- [ ] **Step 3: Checkpoint** (không commit). Xác nhận file locale vẫn là LF.

---

### Task 12: Frontend — thẻ nháp theo loại, tin "Đã tạo…", nút Có/Không

**Files:**
- Create: `frontend/src/features/class-assistant/components/ProgramDraftCard.tsx`, `CourseDraftCard.tsx`, `draftCardParts.tsx`
- Modify: `components/AssistantDraftCard.tsx` (chuyển phần dùng chung sang `draftCardParts.tsx`), `components/AssistantMessageList.tsx`, `components/ClassAssistantDock.tsx`, `hooks/useClassAssistant.ts`, `frontend/src/layouts/AppShell.tsx`, `frontend/src/layouts/AdminLayout.tsx`

**Interfaces — Consumes:** Task 11.

**Interfaces — Produces:**
```ts
// draftCardParts.tsx: export DraftRow, EditActions, DraftNotices, DraftFooter (tách từ AssistantDraftCard, không đổi giao diện)
export interface AssistantLinks { program(id: number): string; course(id: number): string; class(id: number): string }
// ClassAssistantDock props: { links: AssistantLinks; onCreated?: (kind: DraftTarget, id: number) => void }   // thay cho classLink/onClassCreated
// useClassAssistant: confirmDraft() chọn API theo latestPayload.target; thêm awaiting: DraftTarget | null
```

**Hành vi:**
- **Trạng thái chờ:** lấy từ tin mới nhất có `payload` hoặc `createdItem`. Là `createdItem` thì `awaiting` = bước kế tiếp; là `payload` thì `awaiting = payload.awaiting`. Khi `awaiting !== null`, `latestPayload` là `null`, tức là không có thẻ nháp.
- **Thẻ nháp:** Dock vẽ `ProgramDraftCard`, `CourseDraftCard` hoặc `AssistantDraftCard` theo `latestPayload.target`.
  - Chương trình:
    - Tên ✎ → `{ programName }`;
    - Thời gian ✎ (hai ô ngày) → chỉ gửi ô có đổi;
    - Mô tả: chỉ hiện khi có giá trị, không có ✎;
    - nút **Tạo chương trình**.
  - Khóa học:
    - Chương trình ✎ → `{ reaskProgram: true }`;
    - Tên ✎ → `{ newCourseName }`;
    - Trình độ ✎ → 3 nút `{ courseLevel }`;
    - nút **Tạo khóa học**.
  - Mọi thẻ có `DraftNotices` và `DraftFooter`. Giá trị không đổi thì không gửi.
- **Tin `ProgramCreated` / `CourseCreated`:**
  - khung xanh như tin tạo lớp;
  - link `links.program(id)` hoặc `links.course(id)`; nếu `createdProgramRemoved`/`createdCourseRemoved` thì hiện chữ đã bị xóa;
  - nút `createdItem.choices` (Có/Không) chỉ hiện ở tin mới nhất, khi cuộc còn `Drafting` và không `busy`.
- **Tin nào được hiện nút lựa chọn:** `AssistantMessageList` hiện chọn "tin mới nhất **có payload**". Đổi thành "tin mới nhất có `payload` **hoặc** `createdItem`", và chỉ tin đó được hiện nút:
  - có `createdItem` thì dùng `createdItem.choices`;
  - có `payload` thì dùng `payload.choices`.
  - Nếu không đổi, khi đang chờ Có/Không, các nút cũ của thẻ khóa học (ví dụ 3 nút trình độ) sẽ hiện lại dưới tin cũ.
- **`editForChoice` thêm:**
  - `program` → `{ programId }`;
  - `newProgram` → `{ createProgram: value }`;
  - `newCourse` → `{ createCourse: value }`;
  - `level` → `{ courseLevel: value }`;
  - `useExisting` → `{ useExisting: value }`;
  - `continue` → `{ continueNext: true }`;
  - `finish` → `{ finish: true }`.
- **Sau `editDraft`:** ghi cả `editMessage` lẫn `assistantMessage` (nếu có) vào cache. `finish` thành công thì đặt `status = "Completed"` trong cache.
- **Sau `confirmProgram`/`confirmCourse`:**
  - ghi `systemMessage`, `version`, `title`, `createdProgramId`/`createdCourseId` vào cache;
  - gọi `onCreated(kind, id)`.
- **Layout:**
  - `AppShell` truyền `links` dạng `/coordinator/...`;
  - `AdminLayout` truyền `links` dạng `/admin/academic/...`;
  - cả hai truyền `onCreated={() => void invalidateAcademicOperations(queryClient)}`.

- [ ] **Step 1:** Cài đặt.
- [ ] **Step 2: Kiểm tra.** Chạy `cd frontend; npm run typecheck; npm run lint; npm run build; npm run test:quality; npm run test:routes; npm run test:e2e`.
  - Kỳ vọng: các lệnh đầu PASS.
  - `test:e2e` **không thêm phát hiện nào** so với một lần chạy trên commit trước task (lệnh này đã exit 1 từ trước vì lỗi có sẵn: SignalR, lịch tuần của Student, a11y ở `/admin/audit` và `/mentor/*`).
- [ ] **Step 3: Kiểm tay** (backend + frontend chạy local).
  - Bước này cần migration `AddAssistantProgramCourse` trên **DB local**. **Hỏi người dùng trước khi áp.**
  - Lệnh `dotnet ef` không đọc `backend/.env`: đặt biến `HELIX_DESIGN_CONNECTION` từ khóa `ConnectionStrings__DefaultConnection` (không in giá trị), rồi chạy `dotnet ef database update -s backend/src/Helix.API -p backend/src/Helix.Infrastructure`.
  - Người dùng chưa đồng ý thì bỏ qua bước này và ghi lại là chưa kiểm tay.
  - Các việc cần kiểm:
    - dựng chương trình → khóa → lớp trong một cuộc;
    - [Không] sau khi tạo chương trình: ô nhập khóa lại, lịch sử ghi "Đã kết thúc";
    - đang chờ Có/Không: không có thẻ nháp, không có nút cũ nào hiện lại;
    - từ thẻ lớp với khóa chưa có: [Tạo khóa mới "…"];
    - gõ "cơ bản": thấy 3 nút trình độ;
    - gõ trùng tên: thấy cảnh báo và [Dùng … đã có].
- [ ] **Step 4: Checkpoint** (không commit). Xác nhận các file `.tsx` là LF.

---

### Task 13: Thống kê Admin, tài liệu và kiểm tra toàn bộ

**Files:**
- Modify: `frontend/src/features/admin/components/ClassAssistantStatsCard.tsx` (thêm 2 ô: Chương trình tạo qua trợ lý, Khóa học tạo qua trợ lý), `frontend/scripts/browser-audit.mjs` (thêm `programsCreated`, `coursesCreated` vào dữ liệu giả của `/api/class-assistant/stats`)
- Modify: `AGENTS.md`
  - mục 1: câu "The one conversational AI feature is the class creation assistant" → trợ lý học vụ, tạo chương trình, khóa học và lớp;
  - mục 6: cập nhật danh sách đã có;
  - mục 7, ngoại lệ thứ tư: đổi tên gọi, giữ nguyên quy tắc.
- Modify: `docs/architecture/current-state.md` (dòng Class assistant: hai endpoint mới, cột mới), `docs/deployment/azure-app-service.md` (mục 4: migration `AddAssistantProgramCourse` phải áp trước khi deploy)

- [ ] **Step 1:** Cài đặt thẻ thống kê và dữ liệu giả. Cập nhật tài liệu.
- [ ] **Step 2:** Chạy `dotnet test backend/Helix.slnx`. Kỳ vọng: PASS tất cả.
- [ ] **Step 3:** Chạy `cd frontend; npm run typecheck; npm run lint; npm run build; npm run test:quality; npm run test:routes; npm run test:audit-labels; npm run test:i18n; npm run test:e2e`. Kỳ vọng: PASS, riêng `test:e2e` như Task 12.
- [ ] **Step 4: Database.** Nếu Task 12 chưa áp migration lên DB local, làm như Task 12 Step 3 (hỏi trước). **Không bao giờ** áp lên DB dùng chung hay production: việc đó do người dùng làm trong bước deploy đã được duyệt.
- [ ] **Step 5: Kịch bản demo** (Gemini thật, đăng nhập Coordinator):
  1. "tạo chương trình Hope 2027 từ 1/1 đến 30/6/2027" → thẻ chương trình → Tạo chương trình → câu hỏi Có/Không;
  2. Có → "khóa AI nhập môn" → thẻ khóa đủ thông tin → Tạo khóa học → câu hỏi Có/Không;
  3. Có → "2 4 6 19h-21h từ 5/1 đến 30/3/2027" → chọn mentor → Tạo lớp;
  4. cuộc mới: "tạo lớp Robotics, 3 5 18h-20h" → [Tạo khóa mới "Robotics"] → [Tạo chương trình mới] … → quay lại tạo lớp;
  5. Admin: thẻ thống kê hiện đúng số chương trình, khóa học, lớp.
- [ ] **Step 6: Báo cáo cho người dùng:**
  - phần đã làm, test đã chạy và kết quả;
  - mốc ảnh `test:visual`/`test:header` cần chụp lại sau khi người dùng duyệt giao diện (tiêu đề khung chat đổi);
  - trạng thái **chưa commit**.


---

## Bổ sung sau review Phase A

Review Phase A đạt (backend 4811/4811, model khớp migration, audit-labels 8/8). Migration `AddAssistantProgramCourse` **đã được áp lên DB local (localhost:5433) ngày 30/11**; không áp lại, không áp lên DB nào khác.

1. **Chặn tạo chương trình/khóa thứ hai trong một cuộc** (kế hoạch ban đầu thiếu): cờ `ProgramCreated`/`CourseCreated` trong bản nháp (bản cũ đọc ra false), phép ghép bỏ qua `target` đó, evaluator bỏ nút `newProgram`/`newCourse`, lệnh sửa nháp và lệnh xác nhận trả 409 `ASSISTANT_DRAFT_INVALID` với câu `AlreadyCreated`. Không đổi model nên không có migration mới.
2. **Chương trình bị xóa lúc tạo khóa:** nhánh `NotFoundException` của `confirm-course` dùng câu của `program_not_found` ("Mình không tìm thấy chương trình đang mở." / "I could not find an open program.") thay cho `DraftTargetMissing`.
3. **Câu chữ theo phạm vi mới:** câu ngoài phạm vi và câu AI lỗi đã đổi (xem Global Constraints), không còn nói riêng về lớp.
