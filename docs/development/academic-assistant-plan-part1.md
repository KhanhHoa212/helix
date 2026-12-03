# Trợ lý AI học vụ — Đợt 1 (tạo lớp): kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coordinator/Admin tạo một lớp sẵn sàng dạy (lớp, lịch tuần, mentor, buổi học) bằng cách chat với trợ lý dùng Gemini. Có lịch sử 12 tháng, nút xóa, 👍/👎 và thống kê cho Admin.

**Architecture:** Theo "Cách 1" của bản thiết kế:
- Mỗi lượt chat gọi Gemini **một lần** để đọc hiểu câu gõ thành JSON theo khuôn cố định.
- Code C# ghép bản nháp, phân giải, kiểm tra, viết câu trả lời theo mẫu và lưu từng lượt vào hai bảng mới.
- Nút **Tạo lớp** chạy một lệnh mới: tạo lớp, lịch, mentor và buổi học trong **một giao dịch**, dùng lại phần lõi tách ra từ hai handler hiện có.
- Frontend là một feature dùng chung `class-assistant`. Trạng thái khung chat nằm ở một provider đặt một lần trong `App.tsx`; khung chat gắn vào `AppShell` (Coordinator) và `AdminLayout` (Admin).

**Tech Stack:** .NET 10, MediatR, FluentValidation, EF Core 10 + Npgsql, xUnit + Moq + MockQueryable.Moq; React 19, TypeScript, TanStack Query 5, Tailwind, i18next.

**Spec:** `docs/development/academic-assistant-design.md`, **Phần I** (người làm đọc cả hai tài liệu). Phần II (tạo chương trình và khóa học) là Đợt 2, có kế hoạch riêng.

## Global Constraints

- **Không chạy `git commit`/`git push`**: người dùng tự commit. Mỗi task kết thúc bằng một checkpoint liệt kê file đã đổi.
- File frontend và file locale giữ **xuống dòng LF** (`.gitattributes` eol=lf).
- File `.ts`, `.tsx`, `.js`, `.css` trong `frontend/src` **không được chứa ký tự tiếng Việt, kể cả trong comment**: `npm run test:quality` quét từng dòng. Mọi chữ hiển thị nằm trong `vi.json` / `en.json`.
- Mọi handler của trợ lý kiểm vai trò qua `ClassAssistantAccess.RequireActorAsync` (Task 6), không chỉ dựa vào `[Authorize]` của controller.
- Khi thêm hoặc đổi nhãn audit, chạy cả `dotnet test` (gồm `AuditActionLabelCoverageTests`) **và** `npm run test:audit-labels`. Lệnh sau không nằm trong `test:quality`.
- Trong các command có audit, khai báo `AuditAction` và `AuditEntityType` đúng dạng `public string AuditAction => "…";` như `CreateClassCommand`, vì `audit-labels.unit.test.mjs` tìm chúng trong mã nguồn bằng biểu thức chính quy `AuditAction\s*=>\s*…;`.
- Ca học đọc `TimetableConfigurations` trước, chưa có mới dùng `TimetableDefaults.ReadAsync`. Đã cấu hình thì giờ phải khớp một ca; chưa cấu hình thì nhận giờ tự do (giống `TimetableSlotPolicy`).
- Lệnh xác nhận không đi qua MediatR validator, nên evaluator tự kiểm mọi quy tắc của `CreateClassCommandValidator`, cộng giới hạn 28 ca.
- Dòng audit do `AuditBehavior` thêm vào chỉ được ghi khi handler gọi `SaveChangesAsync` sau đó. `Enrich` phải được gọi trước lần lưu cuối.
- `SaveCoreAsync` chỉ tự gán `CreatedAt` cho entity kế thừa `BaseEntity`. `AssistantMessage` không kế thừa lớp này, nên mọi handler thêm tin phải tự gán `CreatedAt = clock.UtcNow` ngay lúc thêm, như `SendAiPracticeTurnCommand` đang làm. Các mốc `LastMessageAt`, `DeletedAt`, `ContentPurgedAt`, `FeedbackAt` cũng lấy từ clock. (`UpdatedAt` của `AssistantConversation` thì tự cập nhật, vì `BaseEntity` cài `IHasUpdatedAt`.)
- Bản nháp (`current_draft`) và payload (`payload`) được ghi và đọc bằng **một** bộ `ClassAssistantJson.Options` dùng chung (kiểu Web, enum dạng chuỗi), để lịch sử mở lại không bị hỏng.
- Khung chat phải an toàn khi render phía server: `npm run test:routes` dựng trang bằng SSR. Không đụng `window`, `document`, `crypto` trong lúc render; chỉ dùng chúng trong handler hoặc effect.
- Trong `frontend/src` **không được có chuỗi `confirm(`, `alert(`, `prompt(`**: quy tắc chặn hộp thoại trình duyệt của `quality-audit` khớp cả tên hàm và lời gọi phương thức. Hàm xác nhận phía frontend đặt tên `confirmDraft`.
- Khung chat **không gọi API nào khi còn đóng**, để `npm run test:e2e` (mọi API chưa giả lập đều trả 404 và bị tính là lỗi console) không bị ảnh hưởng ở các trang Coordinator/Admin.
- **Không gán** dữ liệu đọc bằng `AsNoTracking` (khóa học, chương trình, mentor) vào navigation của entity đang được theo dõi, vì EF sẽ tìm cách INSERT lại chúng. Các bước kiểm tra dùng một bản sao không được theo dõi, như `CreateClassCommandHandler` đang làm.
- Câu lỗi **cố định** của trợ lý có mã (`ASSISTANT_…`) và được dịch ở frontend qua `shared/i18n/errorMessages.ts` (giao diện mặc định là tiếng Anh); câu trong exception chỉ là bản dự phòng tiếng Anh. Câu lỗi **thay đổi theo từng trường hợp** do server viết theo `Language` của request.
- Gemini là nhà cung cấp AI duy nhất:
  - mỗi lượt chat gọi **một lần** (cộng model dự phòng khi lỗi), toàn bộ các lần thử chung ngân sách `Assistant:TimeoutSeconds` = 20;
  - model riêng `Assistant:Model` (trống thì `Gemini:Model`), model dự phòng `Assistant:FallbackModels` (trống thì `Gemini:FallbackModels`). **Không** dùng `Gemini:FastModel`, vì đó là model của luyện nói;
  - tắt "thinking": `Assistant:ThinkingBudget` = 0, chỉ gửi kèm khi model là `gemini-2.5-flash…`, giống `ExerciseQuestionExtractors`;
  - `responseSchema` cố định, `temperature` = 0, không function calling.
- **Không gửi cho Gemini** tên, email, số điện thoại mentor hay dữ liệu học viên. Trong prompt, mentor chỉ là trạng thái `none` | `selected` | `deferred`. Lịch sử gửi kèm chỉ gồm tin `User`/`Text` do coordinator gõ, **không** gồm câu trả lời của trợ lý (câu trả lời có họ tên mentor).
- Không giữ kết nối hay giao dịch database trong lúc chờ Gemini.
- Đường ghi lớp duy nhất là `ConfirmClassAssistantDraftCommand`. Lớp, lịch, mentor và buổi học nằm trong **một giao dịch**; lỗi thì không lưu gì.
- Vai trò:
  - `Admin` và `Coordinator` được dùng trợ lý;
  - thống kê chỉ `Admin`;
  - không phải chủ cuộc trò chuyện thì trả `NotFoundException` (404).
- Giới hạn:
  - 20 tin chat của coordinator mỗi cuộc (sửa ✎ và bấm lựa chọn không tính);
  - 1.000 ký tự mỗi tin;
  - `RateLimiting:AiAssistant:PermitLimit` = 10 mỗi phút, `RateLimiting:AiAssistant:DailyLimit` = 200 mỗi ngày, theo từng người.
- Bảng `assistant_conversations` (PK `conversation_id`) và `assistant_messages` (PK `message_id`). Nội dung tin không bao giờ sửa, trừ `feedback` và `feedback_at`.
- Thời hạn lưu `Assistant:RetentionDays` = 365. Xóa nghĩa là xóa nội dung (tin nhắn, `title`, `current_draft`), giữ dòng tóm tắt và các bộ đếm.
- Phân trang lịch sử:
  - `PageNumber > 0`, `1 ≤ PageSize ≤ 100`, frontend mặc định 10;
  - sắp xếp `last_message_at` giảm dần, rồi `conversation_id` giảm dần.
- Tên mẫu: `<Tên khóa> - Lớp <NN>` (vi), `<Course> - Class <NN>` (en), `NN` hai chữ số.
- Chia buổi theo giờ bắt đầu: sáng < 12:00, chiều 12:00–16:59, tối ≥ 17:00.
- "Hôm nay" tính theo giờ Việt Nam (`AcademicDeliveryPolicy.LocalTime`). Thời gian lưu UTC.
- Câu chữ cố định (vi / en):
  - **Ngoài phạm vi:** "Hiện mình chỉ hỗ trợ tạo lớp học." / "I can only help you create a class for now."
  - **AI lỗi:** "AI chưa trả lời được. Bạn thử lại, hoặc tạo lớp thủ công." / "The assistant could not answer. Try again, or create the class manually."
  - **Tin bị gián đoạn (chưa có câu trả lời):** "Tin nhắn chưa nhận được phản hồi do gián đoạn." / "This message was interrupted before getting a reply."
  - **Chưa cấu hình** (mã `ASSISTANT_NOT_CONFIGURED`): "Trợ lý AI chưa được bật trên máy chủ này." / "The AI assistant is not enabled on this server."
  - **Nhắc xác nhận:** "Bấm nút Tạo lớp để xác nhận." / "Press Create class to confirm."
  - **Tạo xong:** "Đã tạo lớp {name} với {n} buổi học." / "Created class {name} with {n} sessions."
  - **Tạo xong khi chưa có mentor:** "Đã tạo lớp {name}. Chưa sinh buổi học vì chưa có mentor." / "Created class {name}. No sessions yet because no mentor is assigned."
  - **Thẻ nháp khi mentor trống:** "Mentor: để sau · chưa sinh buổi học" / "Mentor: later · no sessions yet"
  - **Hộp xác nhận xóa:** "Xóa vĩnh viễn nội dung cuộc trò chuyện này? Lớp đã tạo không bị ảnh hưởng." / "Permanently delete this conversation? Classes it created are not affected."
- Câu trả lời của trợ lý hiển thị dạng chữ thường. Không render HTML, không `dangerouslySetInnerHTML`.

## Review Focus

1. **Xác nhận một bản nháp đã cũ** (ngày bắt đầu đã qua, mentor vừa bận) phải trả 409 kèm lý do cụ thể và không tạo gì. Test: Task 9 `Handle_WhenDraftNoLongerValid_ThrowsConflictWithReason`.
2. **Mạng chập chờn hoặc server khởi động lại**: gửi lại cùng `clientMessageId` (kể cả khi tin đã lưu mà chưa có câu trả lời) không sinh tin trùng; nếu sau tin đó đã có lượt mới hơn thì từ chối (409) để không ghi đè bản nháp; bấm Tạo lớp hai lần không sinh lớp trùng. Test: Task 6 `Handle_WhenClientMessageIdAlreadyAnswered_…`, `Handle_WhenUserMessageSavedWithoutReply_…`, `Handle_WhenSupersededMessageRetried_ThrowsConflict`; Task 9 `Handle_WhenAlreadyCompleted_ThrowsConflict`.
3. **Tên khóa gõ không dấu, hoặc trùng tên ở hai chương trình** ("ai co ban" phải khớp "AI cơ bản"). Trùng thì đưa lựa chọn kèm tên chương trình. Test: Task 3 `EvaluateAsync_WhenCourseTextMatchesTwoPrograms_…`, `…WithoutDiacritics…`.
4. **Giờ không đúng ca của trường** ("19h-20h30" khi trường **đã cấu hình** ca 19:00–21:00): không tự làm tròn, mà báo và gợi ý ca gần nhất. Trường **chưa cấu hình** ca thì giờ đó được nhận, giống luồng thủ công. Test: Task 3 `EvaluateAsync_WhenSlotTimeNotInTimetable_…`, `EvaluateAsync_WhenTimetableNotConfigured_AcceptsAnyValidTime`.
5. **Lớp tạo từ cuộc trò chuyện sau đó bị xóa**: lịch sử vẫn mở được và hiện "Lớp đã bị xóa" thay cho link hỏng. Test: Task 10 `GetConversation_WhenCreatedClassWasDeleted_FlagsCreatedClassRemoved`; kiểm tay ở Task 15.

**Lệnh chạy test backend có lọc** (thay `<Tên>` bằng tên lớp test):

```
dotnet test backend/Helix.slnx --filter "FullyQualifiedName~<Tên>"
```

**Mẹo dựng dữ liệu test backend** (tránh mất thời gian dò NullReference trong test):
- `MockDbSetFactory.CreateContext()` đã dựng sẵn `TimetableConfigurations` **rỗng**, tức trường "chưa cấu hình ca". Khi đó `LoadTimetableAsync` gọi `TimetableDefaults.ReadAsync`, hàm này đọc tiếp `Sessions` và `Classes`. Test nào chạy evaluator phải dựng hai DbSet này (ví dụ bằng `AcademicTestData.Prepare`). Test cần "đã cấu hình ca" thì tự đặt lại `TimetableConfigurations`.
- MockQueryable **không tự nạp navigation** (`Include` không có tác dụng với dữ liệu giả, comment trong `AcademicTestData` đã ghi). Phải tự gán navigation trong dữ liệu test, ví dụ `Conversation` cho tin nhắn, `Program` cho khóa học, `Course` cho lớp.
- `IDateTimeService.UtcNow` trả `DateTime` UTC. Gán sang thuộc tính `DateTimeOffset` thì dùng chuyển đổi ngầm định, hoặc `new DateTimeOffset(clock.UtcNow)`.

---

### Task 1: Bảng và hạ tầng lưu trữ

**Files:**
- Create: `backend/src/Helix.Domain/Entities/AssistantConversation.cs` (hai lớp `AssistantConversation`, `AssistantMessage`, gom chung một file như `AiPracticeSession.cs`)
- Create: `backend/src/Helix.Domain/Enums/AssistantConversationStatus.cs`, `AssistantMessageRole.cs`, `AssistantMessageKind.cs`
- Create: `backend/src/Helix.Infrastructure/Persistence/Configurations/AssistantConversationConfiguration.cs` (cả hai configuration)
- Modify: `backend/src/Helix.Application/Contracts/Persistence/IApplicationDbContext.cs`, `backend/src/Helix.Infrastructure/Persistence/ApplicationDbContext.cs`
- Create (sinh tự động): migration `AddClassAssistant` trong `backend/src/Helix.Infrastructure/Persistence/Migrations/`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantModelTests.cs`

**Interfaces — Produces:**
```csharp
public enum AssistantConversationStatus { Drafting, Completed }            // DB: drafting | completed
public enum AssistantMessageRole { User, Assistant, System }               // DB: user | assistant | system
public enum AssistantMessageKind { Text, DraftEdit, Error, ClassCreated }  // DB: text | draft_edit | error | class_created

public class AssistantConversation : BaseEntity        // Id → conversation_id; UpdatedAt là concurrency token
{
    public long UserId; public User User;
    public string? Title;                                // varchar(200)
    public AssistantConversationStatus Status;
    public string? CurrentDraftJson;                     // jsonb current_draft
    public long? CreatedClassId; public Class? CreatedClass;
    public int UserMessageCount, AssistantMessageCount, AiErrorCount, ThumbsUpCount, ThumbsDownCount;
    public long InputTokensTotal, OutputTokensTotal, LatencyMsTotal;
    public DateTimeOffset LastMessageAt; public DateTimeOffset? DeletedAt, ContentPurgedAt;
    public ICollection<AssistantMessage> Messages;
}
public class AssistantMessage                             // không kế thừa BaseEntity, giống AiPracticeTurn
{
    public long Id;                                       // message_id
    public long ConversationId; public AssistantConversation Conversation;
    public Guid? ClientMessageId;
    public AssistantMessageRole Role; public AssistantMessageKind Kind;
    public string Content; public string? PayloadJson;   // jsonb payload
    public string? Model, PromptVersion, ErrorCode;       // varchar(100)
    public int? InputTokens, OutputTokens, LatencyMs;
    public short? Feedback; public DateTimeOffset? FeedbackAt;   // check: feedback IN (-1, 1)
    public DateTimeOffset CreatedAt;                      // handler tự gán từ clock (SaveCoreAsync chỉ gán cho BaseEntity)
}

// IApplicationDbContext (cài trong ApplicationDbContext)
DbSet<AssistantConversation> AssistantConversations { get; }
DbSet<AssistantMessage> AssistantMessages { get; }
Task ExecuteClassCreationAsync(long programId, long? mentorId, Func<CancellationToken, Task> operation, CancellationToken cancellationToken = default);
```
Không có hàm xóa bằng SQL thô: việc xóa nội dung đi qua EF (Task 10), để dòng audit được lưu cùng lần.
(Khối trên mô tả thuộc tính; trong code là `{ get; set; }` như các entity khác.)

- [ ] **Step 1: Viết test mô hình (đang đỏ)** theo mẫu `CatalogFoundationTests` (dựng `ApplicationDbContext` với `UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused")`, không kết nối thật):

```csharp
[Fact] public void Model_MapsAssistantTablesColumnsAndKeys()
{
    var conversation = db.Model.FindEntityType(typeof(AssistantConversation))!;
    Assert.Equal("assistant_conversations", conversation.GetTableName());
    Assert.Equal("conversation_id", conversation.FindProperty("Id")!.GetColumnName());
    Assert.Equal("jsonb", conversation.FindProperty("CurrentDraftJson")!.GetColumnType());
    Assert.True(conversation.FindProperty("UpdatedAt")!.IsConcurrencyToken);
    Assert.Equal(DeleteBehavior.SetNull, conversation.GetForeignKeys()
        .Single(fk => fk.PrincipalEntityType.ClrType == typeof(Class)).DeleteBehavior);
    var message = db.Model.FindEntityType(typeof(AssistantMessage))!;
    Assert.Equal("assistant_messages", message.GetTableName());
    Assert.Equal("message_id", message.FindProperty("Id")!.GetColumnName());
    Assert.Contains(message.GetIndexes(), i => i.IsUnique && i.Properties.Single().Name == "ClientMessageId");
}
```

- [ ] **Step 2: Chạy** `ClassAssistantModelTests`. Kỳ vọng: **FAIL** (chưa có kiểu).

- [ ] **Step 3: Cài đặt.**
  - **Entity và enum.** Enum lưu chuỗi snake_case chữ thường. Dự án **không** có bộ chuyển dùng chung: làm theo mẫu `ClassConfiguration` (hàm private `ConvertToSnakeCase` và chiều đọc ngược lại, ngay trong file configuration). Có check constraint cho các giá trị `status`, `role`, `kind`, `feedback`.
  - **Index:**
    - `idx_assistant_conversations_user_last` trên (`user_id`, `last_message_at` DESC), lọc `deleted_at IS NULL AND content_purged_at IS NULL`;
    - `idx_assistant_conversations_last_message` trên (`last_message_at`), lọc `content_purged_at IS NULL`;
    - `idx_assistant_conversations_created_class`;
    - `idx_assistant_messages_conversation` trên (`conversation_id`, `message_id`);
    - `uq_assistant_messages_client_message_id`: unique trên `client_message_id`, lọc `IS NOT NULL`. Unique toàn bảng (đúng như mục 9.1 của bản thiết kế), để thử lại khi chưa biết `conversationId` vẫn tìm được tin cũ.
  - **Khóa ngoại:** `user_id` Restrict; `created_class_id` **SetNull**; tin nhắn Cascade.
  - **`ExecuteClassCreationAsync`:** cùng khóa với `ExecuteProgramConfigurationAsync` (advisory lock dùng chung `timetable-configuration`, dòng `programs` `FOR NO KEY UPDATE`). Khi có `mentorId` thì thêm `SELECT 1 FROM users WHERE user_id = {mentorId} FOR SHARE`. Đổi `DbUpdateConcurrencyException` thành `ConflictException` như `ExecuteClassScheduleAsync`.
  - **Map lỗi trùng tin:** trong khối bắt `DbUpdateException` đang map `uq_submission_idempotency`, thêm nhánh cho `uq_assistant_messages_client_message_id`: ném `ConflictException("This message was already sent. Reload the conversation.", exception, "ASSISTANT_DUPLICATE_MESSAGE")`.
  - **Mã cho lỗi trùng giờ:** ở nhánh `session_schedule_overlap` có sẵn, thêm mã `"SESSION_SCHEDULE_OVERLAP"` vào `ConflictException` (dùng constructor `(message, exception, code)`, giữ nguyên câu chữ) để Task 9 nhận ra lỗi này.
  - **Migration:** `dotnet ef migrations add AddClassAssistant -s backend/src/Helix.API -p backend/src/Helix.Infrastructure`. Đọc SQL sinh ra: hai bảng, các constraint, index có điều kiện, FK `ON DELETE SET NULL` tới `classes`. **Không áp lên database nào ở task này.**

- [ ] **Step 4: Chạy** `ClassAssistantModelTests` và `dotnet build backend/Helix.slnx`. Kỳ vọng: **PASS**, 0 lỗi.

- [ ] **Step 5: Checkpoint** (không commit): liệt kê file đã tạo và sửa.

---

### Task 2: Bản nháp, phép ghép, tên mẫu (hàm thuần)

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Drafts/ClassAssistantDraft.cs`, `AssistantInterpretation.cs`, `ClassAssistantDraftMerger.cs`, `ClassAssistantNaming.cs`, `AssistantText.cs`, `ClassAssistantSchedule.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantDraftTests.cs`

**Interfaces — Produces:**
```csharp
public enum PartOfDay { Morning, Afternoon, Evening }
public sealed record DraftSlot(DayOfWeek Day, TimeOnly? Start, TimeOnly? End, PartOfDay? PartOfDay);
public sealed record ClassAssistantDraft            // mọi thuộc tính init-only, mặc định null/false
{
    long? CourseId; string? CourseText; string? Name; bool NameIsTemplate; bool NameDeferred;
    DateOnly? StartDate; DateOnly? EndDate; IReadOnlyList<DraftSlot>? Slots;
    long? MentorId; string? MentorText; bool MentorDeferred; bool MentorAsked; int? Capacity;   // int, không phải short
    public static ClassAssistantDraft Empty { get; }
}
public enum AssistantIntent { ProvideInfo, Confirm, Cancel, OffTopic }
public sealed record AssistantInterpretation(AssistantIntent Intent, long? CourseId, string? CourseText, string? ClassName,
    bool NameDeferred, DateOnly? StartDate, DateOnly? EndDate, IReadOnlyList<DraftSlot>? Slots,
    string? MentorText, bool MentorDeferred, int? Capacity);

public static class ClassAssistantDraftMerger
{
    public static ClassAssistantDraft Merge(ClassAssistantDraft current, AssistantInterpretation interpretation);
    // Dùng chung cho Merge và cho lệnh sửa ✎ (Task 7)
    public static ClassAssistantDraft ResetMentorAskIfScheduleChanged(ClassAssistantDraft before, ClassAssistantDraft after);
}
public static class ClassAssistantNaming { public static string TemplateName(string courseName, IEnumerable<string> existingClassNames, string language); }
public static class AssistantText
{
    public static string Fold(string? value);                       // chữ thường, bỏ dấu, đ→d, gộp khoảng trắng, trim
    public static IReadOnlyList<string> NameTokens(string? value);  // Fold rồi tách từ, bỏ từ xưng hô
}
public static class ClassAssistantSchedule
{
    public static int CountSessions(DateOnly start, DateOnly end, IEnumerable<(DayOfWeek Day, TimeOnly Start)> slots);
    public static (DateOnly Date, TimeOnly Start)? FirstSession(DateOnly start, DateOnly end, IEnumerable<(DayOfWeek Day, TimeOnly Start)> slots);
    public static PartOfDay PartOf(TimeOnly start);
}
```

**Quy tắc ghép** (mỗi dòng một quy tắc):
- `Intent == Cancel` thì trả về `Empty`.
- Ô `null` thì giữ giá trị cũ.
- `Slots` khác `null` thì thay cả lịch.
- `CourseId` có giá trị thì đặt `CourseText = null`. Chỉ có `CourseText` thì đặt `CourseId = null`.
- `ClassName` có giá trị thì `Name = ClassName`, `NameIsTemplate = false`, `NameDeferred = false`.
- `NameDeferred` thì `Name = null`, `NameDeferred = true`.
- `MentorText` có giá trị thì `MentorId = null`, `MentorDeferred = false`.
- `MentorDeferred` thì `MentorId = null`, `MentorText = null`, `MentorDeferred = true`.
- Sau cùng gọi `ResetMentorAskIfScheduleChanged`: nếu `Slots`, `StartDate` hoặc `EndDate` khác trước, và `MentorId == null && !MentorDeferred`, thì đặt `MentorAsked = false` để trợ lý gợi ý lại mentor rảnh cho khung giờ mới.
- So `Slots` **theo nội dung** (sắp theo thứ rồi giờ bắt đầu, so từng phần tử), không so tham chiếu. Record của C# so thuộc tính kiểu danh sách theo tham chiếu, nên AI trả lại đúng lịch cũ dưới dạng danh sách mới sẽ bị coi là "đã đổi" nếu so kiểu thường.

**Từ xưng hô bị bỏ** trong `NameTokens`: `co, thay, anh, chi, ban, em, mentor, gv, giang, vien, teacher, mr, mrs, ms, miss`.

**Tên mẫu:** `NN` là số lớn nhất đang có cộng 1, tối thiểu 01, và bỏ qua mọi tên đã tồn tại. Kết quả luôn dài tối đa 200 ký tự: nếu cần thì cắt bớt phần tên khóa (cắt rồi trim), không bao giờ cắt phần `" - Lớp NN"`.

- [ ] **Step 1: Viết test (đang đỏ):**

```csharp
Merge_WhenFieldIsNull_KeepsPreviousValue          // {Name="A", StartDate=2026-12-01} + toàn null → "A", 2026-12-01
Merge_WhenSlotsProvided_ReplacesWholeSchedule     // [Mon 07:00-09:00] + [Tue 19:00-21:00] → đúng 1 slot Tue
Merge_WhenClassNameGiven_ClearsTemplateAndDeferredFlags
Merge_WhenNameDeferred_ClearsNameAndSetsDeferred
Merge_WhenMentorDeferred_ClearsMentorIdAndText
Merge_WhenMentorTextGiven_ClearsResolvedMentorId
Merge_WhenCourseIdGiven_ClearsCourseText
Merge_WhenIntentIsCancel_ReturnsEmptyDraft
Merge_WhenSameScheduleRepeated_KeepsMentorAsked
    // {MentorAsked=true, Slots=[Mon 19:00-21:00]} + một danh sách MỚI cũng [Mon 19:00-21:00] → MentorAsked vẫn true
Merge_WhenScheduleOrDatesChange_ResetsMentorAsked
    // {MentorAsked=true, Slots=[Mon 19:00-21:00]} + Slots [Tue 19:00-21:00] → MentorAsked false
    // {MentorAsked=true, MentorDeferred=true} + StartDate mới → MentorAsked vẫn true
TemplateName_WithNoClasses_Returns01             // ("IELTS B1", [], "vi") == "IELTS B1 - Lớp 01"
TemplateName_WithLongCourseName_StaysWithin200Chars
    // tên khóa 200 ký tự 'A' → Length == 200 và EndsWith(" - Lớp 01")
TemplateName_UsesNextAfterHighestNumber          // ["IELTS B1 - Lớp 01","IELTS B1 - Lớp 03"] → "IELTS B1 - Lớp 04"
TemplateName_InEnglish_UsesClassWord             // ("IELTS B1", [], "en") == "IELTS B1 - Class 01"
Fold_RemovesDiacriticsAndCase                    // "Lớp học AI Cơ Bản" → "lop hoc ai co ban"; "Đại" → "dai"
NameTokens_DropsHonorifics                       // "cô Lan" → ["lan"]; "thầy Minh Trần" → ["minh","tran"]
CountSessions_MonWedFriFromDecToFeb_Returns38    // 2026-12-01..2027-02-28, Mon/Wed/Fri → 38
PartOf_ClassifiesByStartTime                     // 11:59 Morning; 12:00, 16:59 Afternoon; 17:00 Evening
```

- [ ] **Step 2: Chạy** `ClassAssistantDraftTests`. Kỳ vọng: **FAIL** (chưa có kiểu).
- [ ] **Step 3: Cài đặt** các kiểu và hàm trên.
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 3: Phân giải và kiểm tra bản nháp (đọc database)

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Drafts/DraftEvaluation.cs`, `ClassAssistantContextLoader.cs`, `ClassAssistantDraftEvaluator.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantDraftEvaluatorTests.cs`

**Interfaces — Consumes:** Task 2; `MentorScheduleConflictChecker.FindReason(Class, IEnumerable<Class>, IEnumerable<Session>)`; `TimetableConfigurations` rồi `TimetableDefaults.ReadAsync` (đúng thứ tự của `GetTimetableConfigurationHandler`); `AcademicDeliveryPolicy.LocalTime`; `ScheduleFormatter.ValidateSlots`, `ScheduleFormatter.FormatSchedulePattern`; `IDateTimeService`.

**Interfaces — Produces:**
```csharp
public enum DraftField { Course, Schedule, Dates }
public sealed record DraftIssue(string Code, IReadOnlyDictionary<string, string> Args, bool Blocking);
public sealed record DraftChoice(string Field, string Value, string Label);   // Field: course | mentor | mentorLater | slot
public sealed record ResolvedDraftLabels(string? CourseName, string? ProgramName, DateOnly? ProgramStart,
    DateOnly? ProgramEnd, string? MentorName, AssistantTimetable Timetable);
public sealed record AssistantTimetable(IReadOnlyList<TimetableSlot> Slots, bool IsConfigured);
public sealed record DraftEvaluation(ClassAssistantDraft Draft, IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues, IReadOnlyList<DraftChoice> Choices, bool AskMentor, bool CanConfirm,
    int? SessionsPreviewCount, ResolvedDraftLabels Labels);
public static class DraftIssueCodes   // const string
{ course_not_found, course_ambiguous, program_dates_missing, dates_outside_program, end_before_start,
  sessions_in_past, no_sessions_in_period, slot_not_in_timetable, schedule_invalid, mentor_not_found,
  mentor_ambiguous, mentor_conflict, duplicate_class_name /* Blocking = false */, capacity_out_of_range, name_invalid }
public sealed record AssistantCourseOption(long Id, string CourseName, string ProgramName, DateOnly? ProgramStart, DateOnly? ProgramEnd);
public static class ClassAssistantContextLoader
{
    public static Task<IReadOnlyList<AssistantCourseOption>> LoadOpenCoursesAsync(IApplicationDbContext context, CancellationToken ct);
    public static Task<AssistantTimetable> LoadTimetableAsync(IApplicationDbContext context, CancellationToken ct);
}
// Handler tự tạo bằng `new ClassAssistantDraftEvaluator(context, clock)`; không đăng ký DI.
public sealed class ClassAssistantDraftEvaluator(IApplicationDbContext context, IDateTimeService clock)
{ public Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct); }
```

**Quy tắc** (bổ sung cho mục 7.1 của bản thiết kế):
- **Khóa đang mở:**
  - dùng cùng điều kiện với `AcademicDeliveryPolicy.RequireOpenCourse`, viết dạng bộ lọc chứ không ném lỗi;
  - sắp xếp theo tên chương trình rồi tên khóa;
  - tối đa 8 lựa chọn, nhãn dạng `"{khóa} · {chương trình}"`;
  - thiếu khóa học (cả `CourseId` lẫn `CourseText` đều trống) thì trả kèm tối đa 8 khóa đang mở làm nút chọn ngay trong câu hỏi đầu tiên.
- **Khớp `CourseText`:** tách cụm tìm kiếm và tên khóa thành từ (sau `Fold`). Mỗi từ của cụm phải bằng đúng một từ của tên khóa, hoặc dài từ 3 ký tự trở lên và là tiền tố của một từ ("ai" không được khớp bên trong "dai").
- **Ca học** (`LoadTimetableAsync`: `TimetableConfigurations.SingleOrDefaultAsync()` trước; nếu `null` thì `TimetableDefaults.ReadAsync` và `IsConfigured = false`):
  - **đã cấu hình:** giờ bắt đầu và kết thúc phải khớp đúng một ca. Không khớp thì báo `slot_not_in_timetable` và gợi ý ca có giờ bắt đầu gần nhất (bằng nhau thì lấy ca sớm hơn), ghi vào `Args["suggestion"]` dạng `"19:00–21:00"`, **kèm một nút chọn** `slot` có `Value` `"19:00-21:00"` để coordinator bấm nhận ca này (lệnh `ApplySlot` của Task 7). **Không tự sửa bản nháp;**
  - **chưa cấu hình:** nhận mọi cặp giờ hợp lệ (kết thúc sau bắt đầu), không báo `slot_not_in_timetable`;
  - chỉ có giờ bắt đầu: nhận khi có đúng một ca bắt đầu giờ đó (cả hai trường hợp);
  - chỉ có buổi: đưa các ca thuộc buổi đó, `Value` dạng `"19:00-21:00"`.
- **Các quy tắc của `CreateClassCommandValidator`** (lệnh xác nhận không đi qua validator này):
  - tên 1–200 ký tự, nếu sai thì `name_invalid`. Chỉ kiểm khi **đã có tên**, tức coordinator tự đặt, hoặc tên mẫu đã tính được (cần có khóa học). Chưa có khóa học và chưa có tên tự đặt thì chưa kiểm tên, để lượt đầu trợ lý không báo thêm lỗi tên trong khi chỉ cần hỏi khóa học;
  - sĩ số 1–200, nếu sai thì `capacity_out_of_range`;
  - đủ ngày, ngày kết thúc không trước ngày bắt đầu;
  - mỗi ca có giờ kết thúc sau giờ bắt đầu; `FormatSchedulePattern` của lịch ≤ 255 ký tự; tối đa 28 ca. Sai thì `schedule_invalid`. `Args["reason"]` là một **mã**: `end_not_after_start` (kèm `day`, `start`, `end`), `too_many_slots` (kèm `max`), `summary_too_long` (kèm `max`), `overlapping_slots` (kèm `day`; evaluator tự kiểm hai ca chồng nhau trong cùng thứ **trước** `ValidateSlots`), `invalid` (dự phòng). Câu gốc, nếu có, ở `Args["detail"]`, chỉ để ghi log: composer không bao giờ in `detail`, và tự viết câu theo `Language`.
- **Mentor:**
  - khi `MentorId` đã chọn mà bản nháp chưa đủ, chỉ tra **tên** (mentor `Mentor`, đang hoạt động) để `Labels.MentorName` có giá trị cho thẻ nháp; không thêm issue, không kiểm trùng lịch;
  - mọi bước về mentor (hỏi, gợi ý, kiểm trùng lịch cho `MentorId` đã chọn) **chỉ chạy khi đã có khóa học, ca và ngày hợp lệ**. Lớp ứng viên cần `Course.Program`, vì `AcademicDeliveryPolicy.HasReservationConfiguration` đọc thẳng `Course.Program.Status`; thiếu khóa học sẽ ném NullReference. Khi chưa đủ ba thứ đó, `MentorId` đã chọn được giữ nguyên, việc kiểm trùng lịch để tới lượt sau;
  - chỉ hỏi (`AskMentor = true`) khi điều kiện trên đúng, và `MentorId == null`, `!MentorDeferred`, `!MentorAsked`;
  - "rảnh" nghĩa là `MentorScheduleConflictChecker.FindReason(lớp ứng viên, lớp của mentor, buổi của mentor) == null`;
  - **lớp ứng viên** dựng theo mẫu `ReservationCandidate`: `Status = Upcoming`, ngày và lịch của bản nháp, `Course` mới có `Status` và `Program.Status` của khóa đã chọn, `Sessions` là các **buổi dự kiến** (mỗi ngày trong khoảng ngày × mỗi ca trùng thứ, `Upcoming`, không `ClassId`/`MentorId`/navigation; hàm thuần `ClassAssistantSchedule.PlannedSessions`), giống `ClassSessionGenerationCore`. Thiếu các buổi này thì khóa thuộc chương trình `Draft` không có lịch giữ chỗ và mọi mentor đều có vẻ rảnh. Đây là object riêng, không gắn vào context;
  - **lớp và buổi của mentor** lọc **đúng như `EnsureAsync`**: lớp `Upcoming`/`InProgress` thuộc khóa và chương trình `Active`, có ngày và lịch; buổi chưa hủy. Thêm điều kiện buổi nằm trong khoảng ngày của bản nháp, để không phải tải mọi buổi của mọi mentor. Tải một lần cho tất cả mentor đang hoạt động, rồi nhóm theo mentor trong bộ nhớ;
  - sắp theo số lớp đang dạy tăng dần rồi theo tên, lấy 5;
  - thêm lựa chọn `mentorLater`;
  - `mentor_conflict` ghi `Args["mentor"]` (họ tên) và `Args["detail"]` (câu tiếng Anh của `FindReason`, chỉ để ghi log). Composer chỉ hiển thị câu theo ngôn ngữ giao diện, không chèn `detail`.
- **Xem trước:** khi `CanConfirm`, `SessionsPreviewCount = ClassAssistantSchedule.CountSessions(StartDate, EndDate, slots)` (Task 2). **Không** dùng `ClassSessionPlan.Build`, vì hàm đó cần `MentorId` và sẽ ném lỗi khi bản nháp chưa có mentor.
- **Tên:** áp tên mẫu khi `Name == null` hoặc `NameIsTemplate`.
- **Sĩ số:** `null` thì 30.
- **`CanConfirm`:** `Missing` rỗng và không có vấn đề nào `Blocking`.

- [ ] **Step 1: Viết test (đang đỏ).** Dùng `MockDbSetFactory.CreateContext()`, `BuildMockDbSet()` và `AcademicTestData.Clock` (2026-01-01 UTC) trừ khi test ghi khác.

```csharp
EvaluateAsync_WithEmptyDraft_ListsCourseScheduleDatesAsMissing
    // Assert.Equal([DraftField.Course, DraftField.Schedule, DraftField.Dates], r.Missing); Assert.False(r.CanConfirm);
    // 10 khóa đang mở → đúng 8 choices có Field == "course"
EvaluateAsync_WhenCourseTextMatchesTwoPrograms_ReturnsChoicesWithProgramNames
    // "AI cơ bản" ở Hope 2026 và Hope 2027; CourseText "ai co ban" → course_ambiguous; 2 choices; nhãn chứa "Hope 2026", "Hope 2027"
EvaluateAsync_WhenCourseTextWithoutDiacriticsMatchesOneCourse_ResolvesCourseId
EvaluateAsync_WhenSlotTimeNotInTimetable_ReportsNearestSlotWithoutChangingDraft
    // TimetableConfigurations có ca 17:00-19:00, 19:00-21:00; slot Mon 19:00-20:30 → slot_not_in_timetable,
    // Args["suggestion"]=="19:00–21:00"; có choice Field "slot", Value "19:00-21:00";
    // r.Draft.Slots[0].End == 20:30; Missing chứa Schedule
EvaluateAsync_WithEmptyDraft_DoesNotReportNameInvalid           // chưa có khóa, chưa có tên → không có issue name_invalid
EvaluateAsync_WhenTimetableNotConfigured_AcceptsAnyValidTime
    // không có dòng TimetableConfigurations; slot Mon 19:00-20:30 → không có slot_not_in_timetable; Missing không chứa Schedule
EvaluateAsync_WhenTimetableConfigured_IgnoresDerivedDefaults
    // TimetableConfigurations chỉ có 18:00-20:00; Sessions có buổi 19:00-21:00 → slot Mon 19:00-21:00 báo slot_not_in_timetable, suggestion "18:00–20:00"
EvaluateAsync_WhenMoreThan28Slots_ReturnsScheduleInvalid         // 29 ca không chồng nhau → schedule_invalid, CanConfirm false
EvaluateAsync_WhenCapacityOutOfRange_ReturnsBlockingIssue        // Capacity 99999 → capacity_out_of_range, CanConfirm false
EvaluateAsync_WhenNameLongerThan200_ReturnsNameInvalid
EvaluateAsync_WhenOnlyEveningGiven_OffersEveningSlotChoices
    // ca 07-09, 17-19, 19-21; PartOfDay Evening → giá trị choices ["17:00-19:00","19:00-21:00"]
EvaluateAsync_WhenDatesOutsideProgram_ReturnsBlockingIssue
EvaluateAsync_WhenFirstSessionAlreadyStarted_ReturnsSessionsInPast
    // clock 2026-12-02 13:00 UTC (20:00 giờ VN), StartDate 2026-12-02, slot Wed 19:00-21:00 → sessions_in_past
EvaluateAsync_WhenProgramHasNoDates_ReturnsProgramDatesMissing
EvaluateAsync_WhenNameMissing_AppliesNextTemplateName
    // khóa "IELTS B1" đã có "IELTS B1 - Lớp 01" → Name "IELTS B1 - Lớp 02", NameIsTemplate true
EvaluateAsync_WhenNameDuplicatesExistingClass_WarnsWithoutBlocking
EvaluateAsync_WhenScheduleAndDatesKnown_SuggestsAtMostFiveFreeMentors
    // 7 mentor đang hoạt động, 1 người có buổi Mon 19:00 → AskMentor; 5 choices mentor + 1 mentorLater; không có người bận
EvaluateAsync_WithScheduleButNoCourse_DoesNotCheckMentors
    // lịch và ngày đủ, chưa có khóa học, MentorId = 7 → không ném lỗi; AskMentor false; không có mentor_conflict;
    // r.Draft.MentorId vẫn là 7
EvaluateAsync_UsesSameMentorFiltersAsEnsureAsync
    // mentor chỉ "trùng" với một lớp Completed và một lớp thuộc chương trình Archived → vẫn được gợi ý là rảnh,
    // vì EnsureAsync lúc xác nhận cũng bỏ qua hai lớp này
EvaluateAsync_WhenChosenMentorIsBusy_ReportsBlockingConflict     // issue mentor_conflict có Args["mentor"]; CanConfirm false
EvaluateAsync_WithoutMentor_PreviewsSessionsWithoutThrowing      // lịch và ngày đủ, MentorId null → SessionsPreviewCount 38, không ném lỗi
EvaluateAsync_WhenMentorDeferred_CanConfirmWithoutMentor
EvaluateAsync_WhenComplete_CanConfirmAndPreviewsSessionCount
    // Mon/Wed/Fri, 2026-12-01..2027-02-28, chương trình 2026-09-01..2027-12-31 → CanConfirm, SessionsPreviewCount 38
```

- [ ] **Step 2: Chạy** `ClassAssistantDraftEvaluatorTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt** evaluator và context loader (mọi truy vấn `AsNoTracking`, có `CancellationToken`).
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 4: Prompt và dịch vụ Gemini

**Files:**
- Create: `backend/src/Helix.Application/Contracts/Services/IClassAssistantInterpreter.cs`
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Prompts/ClassAssistantPrompt.cs`
- Create: `backend/src/Helix.Infrastructure/Options/AssistantOptions.cs`, `backend/src/Helix.Infrastructure/Services/GeminiClassAssistantInterpreter.cs`
- Modify: `backend/src/Helix.Infrastructure/Services/AiTextProviderRegistration.cs` (typed HttpClient, timeout = `Math.Clamp(TimeoutSeconds, 5, 60)`); `backend/src/Helix.Infrastructure/DependencyInjection.cs` (`services.Configure<AssistantOptions>(configuration.GetSection(AssistantOptions.SectionName))`)
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantPromptTests.cs`, `backend/tests/Helix.UnitTests/Services/GeminiClassAssistantInterpreterTests.cs`

**Interfaces — Produces:**
```csharp
public sealed record AssistantHistoryLine(AssistantMessageRole Role, string Text);
public sealed record AssistantInterpretationRequest(string Message, DateOnly Today, string Language,
    ClassAssistantDraft Draft, IReadOnlyList<AssistantHistoryLine> RecentMessages,
    IReadOnlyList<AssistantCourseOption> Courses, IReadOnlyList<TimetableSlot> Timetable, bool TimetableConfigured);
public sealed record AssistantInterpretationResult(AssistantInterpretation? Interpretation, string Model,
    int? InputTokens, int? OutputTokens, int LatencyMs, string? ErrorCode);
public interface IClassAssistantInterpreter
{
    bool IsConfigured { get; }
    Task<AssistantInterpretationResult> InterpretAsync(AssistantInterpretationRequest request, CancellationToken ct);
}
public static class AssistantErrorCodes
{ NotConfigured = "ASSISTANT_NOT_CONFIGURED", Failed = "ASSISTANT_AI_FAILED", InvalidResult = "ASSISTANT_AI_INVALID_RESULT" }
public static class ClassAssistantPrompt
{
    public const string Version = "class-assistant-v1";
    public static string Build(AssistantInterpretationRequest request);
    public static object ResponseSchema { get; }         // khuôn mục 6.1 của bản thiết kế (slots là mảng)
    public static AssistantInterpretation? Parse(string json, IReadOnlyCollection<long> allowedCourseIds);
}
public sealed class AssistantOptions
{
    public const string SectionName = "Assistant";
    public string? Model { get; set; }            // trống thì dùng GeminiOptions.Model; KHÔNG dùng FastModel (của luyện nói)
    public string? FallbackModels { get; set; }   // trống thì dùng GeminiOptions.FallbackModels (tách dấu phẩy)
    public int ThinkingBudget { get; set; } = 0;  // 0 = tắt, -1 = để nhà cung cấp tự quyết; chỉ gửi kèm cho model gemini-2.5-flash…
    public int RetentionDays { get; set; } = 365;
    public int TimeoutSeconds { get; set; } = 20;
}
public sealed class GeminiClassAssistantInterpreter(HttpClient client, IOptions<GeminiOptions> gemini, IOptions<AssistantOptions> assistant) : IClassAssistantInterpreter
```

**Prompt phải có:**
- vai trò: chỉ điền JSON, không viết câu trả lời;
- ngày hôm nay (ISO) và ngôn ngữ;
- danh sách khóa (id, khóa, chương trình, thời gian chương trình) và các ca `HH:mm–HH:mm`. Nếu `TimetableConfigured` thì nói rõ chỉ được dùng các ca này; nếu không thì nói đây là ca gợi ý, giờ khác vẫn hợp lệ;
- giờ phải được **chép nguyên văn** như coordinator gõ, kể cả khi không khớp ca nào (ví dụ `"19h-20h30"` là 19:00 đến 20:30). Không bao giờ làm tròn hay dời về ca gần nhất: server tự kiểm với danh sách ca và gợi ý (Review Focus #4);
- tóm tắt bản nháp dạng JSON, trong đó mentor chỉ là `"mentor": "none" | "selected" | "deferred"` (không có `MentorText`, không có `MentorId`);
- tối đa 6 tin gần nhất và tin mới;
- quy tắc thứ kiểu Việt Nam: "thứ 2" là Monday … "thứ 7" là Saturday, "CN"/"chủ nhật" là Sunday; dòng nguyên văn `"2 4 6" = Monday, Wednesday, Friday`, `"3 5 7" = Tuesday, Thursday, Saturday`;
- ngày tương đối tính theo hôm nay; ô không nhắc tới thì để `null`; không bịa id.

**`Parse`:**
- JSON hỏng, hoặc `intent` lạ, thì trả `null`;
- `courseId` ngoài danh sách thì thành `null` (giữ `courseText`);
- ngày, giờ, sĩ số sai định dạng thì ô đó thành `null`;
- đọc **từng ô** qua `JsonElement`, không deserialize thẳng vào record, để lỗi ở một ô không làm hỏng các ô khác;
- `capacity` đọc dạng `int`: một số rất lớn như 99999 vẫn được giữ, để evaluator báo `capacity_out_of_range`; không phải số thì `null`.

**Dịch vụ:**
- `ApiKey` rỗng thì `IsConfigured = false`, và không gửi request nào.
- Thứ tự thử: `AssistantOptions.Model` (trống thì `GeminiOptions.Model`), rồi từng mục trong `AssistantOptions.FallbackModels` (trống thì `GeminiOptions.FallbackModels`; tách dấu phẩy, trim, bỏ trùng, bỏ model chính). Chuyển model khi gặp 429, 5xx, `HttpRequestException` hoặc quá giờ.
- Mọi lần thử chung một `CancellationTokenSource` liên kết, hạn `TimeoutSeconds`.
- Body gồm `generationConfig { temperature = 0, responseMimeType = "application/json", responseSchema }`. Khi model bắt đầu bằng `gemini-2.5-flash` và `ThinkingBudget >= 0`, thêm `thinkingConfig = { thinkingBudget = Math.Min(ThinkingBudget, 24576) }`, đúng cách `ExerciseQuestionExtractors` đang làm; model khác thì không gửi `thinkingConfig`.
- Đọc `usageMetadata.promptTokenCount` và `candidatesTokenCount`.
- Bộ lọc exception giống `GeminiPlacementFeedbackGenerator`.

- [ ] **Step 1: Viết test (đang đỏ).** Test dịch vụ dùng một `StubHttpMessageHandler` nhỏ tự viết ngay trong file test, nhận `Func<HttpRequestMessage, HttpResponseMessage>` và ghi lại các request. Lớp `TestHttpMessageHandler` ở cuối `GeminiPersonalizationServiceTests.cs` là `private`, nên chỉ dùng làm mẫu, không gọi lại được.

```csharp
// ClassAssistantPromptTests
Build_IncludesTodayCoursesAndTimetable          // chứa "2026-11-25", "IELTS B1", "19:00–21:00"
Build_DescribesMentorOnlyAsState                // MentorId=42, MentorText="cô Lan", không có tin gần nhất →
                                                // phần tóm tắt bản nháp chứa "mentor" và "selected" (không ghim khoảng trắng hay
                                                // cách định dạng JSON); cả prompt không chứa "Lan" lẫn "42"
Build_ExplainsVietnameseWeekdays                // chứa "\"2 4 6\" = Monday, Wednesday, Friday"
Parse_WithValidJson_MapsIntentSlotsAndDates
Parse_WithCourseIdOutsideAllowedList_DropsCourseId
Parse_WithMalformedJson_ReturnsNull
Parse_WithUnknownIntent_ReturnsNull
Parse_WithCapacity99999_KeepsValueAndOtherFields      // Capacity == 99999; CourseId, Slots, StartDate vẫn đúng
Parse_WithNonNumericCapacity_DropsOnlyCapacity        // "capacity": "abc" → Capacity null; các ô khác vẫn đúng
Build_WhenTimetableNotConfigured_SaysSlotsAreSuggestions
// GeminiClassAssistantInterpreterTests
InterpretAsync_WithValidResponse_ReturnsInterpretationAndTokenCounts
InterpretAsync_SendsResponseSchemaAndZeroTemperature
InterpretAsync_WhenPrimaryModelReturns429_UsesFallbackModel
    // Assistant:Model "a", Assistant:FallbackModels "b" → 2 request, request 2 gọi models/b; Model == "b"
InterpretAsync_WithoutAssistantModel_UsesGeminiModelNotFastModel
    // Assistant:Model trống, Gemini:Model "m", Gemini:FastModel "f" → request gọi models/m
InterpretAsync_WithFlashModel_SendsZeroThinkingBudget       // model "gemini-2.5-flash" → body có thinkingConfig.thinkingBudget == 0
InterpretAsync_WithNonFlashModel_OmitsThinkingConfig        // model "gemini-2.0-flash" → body không có thinkingConfig
InterpretAsync_WhenAllModelsFail_ReturnsFailedCode         // ErrorCode == "ASSISTANT_AI_FAILED"
InterpretAsync_WhenApiKeyMissing_ReportsNotConfiguredWithoutRequest
```

- [ ] **Step 2: Chạy** `ClassAssistantPromptTests` và `GeminiClassAssistantInterpreterTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt** và đăng ký trong `AiTextProviderRegistration.Add`.
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 5: Câu trả lời theo mẫu

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Replies/ClassAssistantReplyComposer.cs`, `backend/src/Helix.Application/Features/ClassAssistant/DTOs/ClassAssistantDtos.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantReplyComposerTests.cs`

**Interfaces — Produces:**
```csharp
// Dùng cho lệnh sửa ✎ lịch tuần (Task 7): giờ bắt buộc.
public sealed record ClassAssistantSlotDto(DayOfWeek Day, TimeOnly Start, TimeOnly End);
// Dùng trong payload gửi về giao diện: giờ có thể trống, để thẻ nháp hiện được "T2, T4, T6 · chưa có giờ".
public sealed record ClassAssistantDraftSlotDto(DayOfWeek Day, TimeOnly? Start, TimeOnly? End);
public sealed record ClassAssistantDraftDto(long? CourseId, string? CourseName, string? ProgramName, string? Name,
    bool NameIsTemplate, DateOnly? StartDate, DateOnly? EndDate, IReadOnlyList<ClassAssistantDraftSlotDto> Slots,
    long? MentorId, string? MentorName, bool MentorDeferred, int Capacity, int? SessionsPreviewCount);
public sealed record ClassAssistantNoticeDto(string Text, bool Blocking);
public sealed record ClassAssistantPayloadDto(ClassAssistantDraftDto Draft, IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues, IReadOnlyList<DraftChoice> Choices, bool AskMentor, bool CanConfirm,
    IReadOnlyList<ClassAssistantNoticeDto>? Notices = null);
// Notices: mỗi DraftIssue một câu viết sẵn theo Language của request (IssueText), giữ thứ tự. Sửa nháp bằng ✎ hoặc nút
// lựa chọn không gọi AI nên không có câu trả lời nào giải thích vấn đề chặn; thẻ nháp hiện các câu này. Payload cũ đã
// lưu không có trường này nên đọc ra null.
public sealed record AssistantReply(string Text, ClassAssistantPayloadDto Payload);
public static class ClassAssistantReplyComposer
{
    public static AssistantReply Compose(DraftEvaluation evaluation, AssistantIntent intent, string language);
    public static ClassAssistantPayloadDto ToPayload(DraftEvaluation evaluation, string language);
    public static string IssueText(DraftIssue issue, string language);
    public static string OffTopic(string language);
    public static string AiUnavailable(string language);
    public static string NotConfigured(string language);
    public static string ClassCreated(string className, int sessionsCount, bool mentorDeferred, string language);
    // "Mentor hoặc lớp vừa có buổi học trùng giờ. Kiểm tra lại lịch rồi thử lại."
    // / "The mentor or class now has an overlapping session. Check the schedule and try again."
    public static string ScheduleOverlap(string language);
}
```

**Bố cục câu trả lời (vi; en tương ứng với "Got it:", "Still needed:", "Note:"):**
1. Dòng "Mình đã ghi nhận:" cùng các gạch đầu dòng cho những ô đã có.
2. Nếu còn thiếu hoặc cần hỏi mentor: "Còn thiếu:" và danh sách đánh số. Câu hỏi ngày học là "Học từ ngày nào đến ngày nào? (Chương trình: dd/MM/yyyy – dd/MM/yyyy)".
3. Các vấn đề, mỗi vấn đề một dòng "Lưu ý: …".
4. Khi `CanConfirm`: "Bản nháp đã đủ. Sẽ sinh {n} buổi học. Bấm nút Tạo lớp để xác nhận." Nếu mentor để sau thì thay câu giữa bằng "Mentor: để sau · chưa sinh buổi học".
5. `Intent == Confirm` khi chưa đủ: "Bản nháp chưa đủ để tạo lớp.", rồi tới danh sách còn thiếu.

- [ ] **Step 1: Viết test (đang đỏ):**

```csharp
Compose_WithMissingCourseAndDates_AsksBothInOneNumberedList  // chứa "Còn thiếu:", "1.", "2.", "Học từ ngày nào đến ngày nào?"
Compose_WhenComplete_ShowsSessionCountAndCreateHint          // chứa "Sẽ sinh 38 buổi học", "Bấm nút Tạo lớp để xác nhận."
Compose_WhenMentorDeferred_SaysNoSessionsYet                 // chứa "Mentor: để sau · chưa sinh buổi học"
Compose_WhenIntentConfirmButIncomplete_DoesNotClaimReady     // chứa "Bản nháp chưa đủ để tạo lớp."
Compose_InEnglish_UsesEnglishCopy                            // chứa "Still needed:"
ClassCreated_FormatsNameAndCount                             // ("IELTS B1 - Lớp 03", 38, false, "vi") == "Đã tạo lớp IELTS B1 - Lớp 03 với 38 buổi học."
ClassCreated_WithoutMentor_UsesNoSessionsCopy
IssueText_CoversEveryDraftIssueCode                          // mọi hằng trong DraftIssueCodes đều ra câu khác rỗng, cả vi lẫn en
IssueText_ForMentorConflict_UsesLocalizedTextNotEnglishDetail
    // Args {"mentor":"Lan Nguyễn","detail":"Mentor has an overlapping session on 02/12/2026."}, "vi"
    // → chứa "Lan Nguyễn", không chứa "Mentor has"
```

- [ ] **Step 2: Chạy** `ClassAssistantReplyComposerTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 6: Lệnh gửi tin (một lượt chat)

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Commands/SendMessage/SendClassAssistantMessageCommand.cs` (+ `…Handler.cs`, `…Validator.cs`)
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Common/ClassAssistantConversations.cs`, `ClassAssistantLimits.cs`, `ClassAssistantJson.cs`
- Modify: `…/DTOs/ClassAssistantDtos.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/SendClassAssistantMessageCommandHandlerTests.cs`, `SendClassAssistantMessageCommandValidatorTests.cs`, `ClassAssistantJsonTests.cs`

**Interfaces — Consumes:** Task 1–5; `CurrentActorResolver.GetRequiredAsync`; `ServiceUnavailableException(message, code)`.

**Interfaces — Produces:**
```csharp
public static class ClassAssistantLimits
{ MaxUserMessages = 20, MaxMessageLength = 1000, RecentMessagesForAi = 6, MaxMentorSuggestions = 5,
  MaxCourseChoices = 8, DefaultCapacity = 30, TitleLength = 80 }
public sealed record ClassCreatedPayloadDto(long? ClassId, string ClassName, int SessionsCount, bool MentorDeferred);
public sealed record ClassAssistantMessageDto(long Id, AssistantMessageRole Role, AssistantMessageKind Kind, string Content,
    ClassAssistantPayloadDto? Payload, ClassCreatedPayloadDto? ClassCreated, short? Feedback, DateTimeOffset CreatedAt,
    Guid? ClientMessageId);   // để giao diện thử lại được cả sau khi tải lại trang
public sealed record ClassAssistantTurnDto(long ConversationId, DateTimeOffset Version,
    ClassAssistantMessageDto UserMessage, ClassAssistantMessageDto AssistantMessage);
public sealed record SendClassAssistantMessageCommand(long? ConversationId, Guid ClientMessageId, string Text, string Language)
    : IRequest<ClassAssistantTurnDto>;
internal static class ClassAssistantConversations
{
    // NotFoundException nếu không có, khác chủ, đã xóa hoặc đã xóa nội dung
    public static Task<AssistantConversation> GetOwnedAsync(IApplicationDbContext context, long conversationId, long userId, CancellationToken ct);
    public static ClassAssistantDraft ReadDraft(AssistantConversation conversation);
    public static string WriteDraft(ClassAssistantDraft draft);
    public static ClassAssistantMessageDto ToDto(AssistantMessage message);
}
internal static class ClassAssistantJson
{
    // Một bộ cấu hình cho mọi lần ghi và đọc current_draft và payload:
    // JsonSerializerDefaults.Web + JsonStringEnumConverter (DateOnly, TimeOnly dạng ISO mặc định).
    public static JsonSerializerOptions Options { get; }
}
internal static class ClassAssistantAccess
{
    // CurrentActorResolver.GetRequiredAsync, rồi yêu cầu vai trò Admin hoặc Coordinator; sai thì ForbiddenAccessException.
    // Mọi handler của trợ lý (Task 6, 7, 9, 10, 11) gọi hàm này đầu tiên.
    public static Task<AuthenticatedActor> RequireActorAsync(IApplicationDbContext context, ICurrentUserService currentUser, CancellationToken ct);
}
```

**Thứ tự xử lý trong handler:**
1. Gọi `ClassAssistantAccess.RequireActorAsync`.
2. `!interpreter.IsConfigured` thì ném `ServiceUnavailableException(NotConfigured(lang), "ASSISTANT_NOT_CONFIGURED")` **trước mọi lần ghi**.
3. Tìm tin có `ClientMessageId` này trong các cuộc của người gọi. Nếu đã có:
   - nếu request gửi kèm `ConversationId` khác cuộc chứa tin đó thì ném `NotFoundException` (404);
   - server dùng **nội dung đã lưu** và bỏ qua nội dung gửi lên; cuộc chứa tin đó đã `Completed` thì trả 409 như ở bước 4;
   - xác định **"câu trả lời của tin đó (`M1`)"** là các tin vai trò `Assistant` nằm sau `M1` (theo `Id`) và **trước tin `User`/`Text` kế tiếp** (hoặc đến cuối cuộc nếu chưa có tin `User`/`Text` nào sau `M1`):
     - đã có câu trả lời không phải lỗi trong đoạn của `M1` thì trả lại đúng lượt đó (`M1` + câu trả lời đó), **không gọi AI**;
     - nếu sau `M1` đã có tin `User`/`Text` mới hơn mà `M1` chưa có câu trả lời thành công thì ném `ConflictException("The conversation changed elsewhere. Reload and try again.", "ASSISTANT_CONVERSATION_CHANGED")` (409), tránh chạy lại `M1` làm đè lên thông tin mới hơn của lượt sau;
     - nếu `M1` vẫn là tin `User`/`Text` cuối cùng và câu trả lời cuối của nó là lỗi, **hoặc** `M1` đã lưu nhưng **chưa có câu trả lời nào** (ví dụ server khởi động lại giữa lúc chờ Gemini), thì dùng lại `M1` để gọi AI, không lưu tin mới. Nếu một yêu cầu khác cho cùng tin đang chạy, khóa phiên bản ở bước 7 bảo đảm chỉ một câu trả lời được lưu, bên kia nhận 409;
   - hai yêu cầu **mới** trùng nhau gửi cùng lúc: lần chèn thứ hai vướng `uq_assistant_messages_client_message_id` và nhận 409 (đã map ở Task 1).
4. Trường hợp mới:
   - lấy cuộc trò chuyện của người gọi, hoặc tạo cuộc mới (`Title` = 80 ký tự đầu, `Status` = `Drafting`);
   - cuộc đã `Completed` thì `ConflictException("This conversation already created a class.", "ASSISTANT_CONVERSATION_COMPLETED")`;
   - `UserMessageCount >= 20` thì `ConflictException("This conversation reached 20 messages.", "ASSISTANT_CONVERSATION_FULL")`;
   - (câu trong exception chỉ là bản dự phòng; chữ hiển thị lấy từ `errorMessages.ts` theo mã, xem Task 13)
   - thêm tin `User`/`Text`, tăng `UserMessageCount`, cập nhật `LastMessageAt`, rồi `SaveChangesAsync` (giao dịch ngắn 1).
5. Dựng request: khóa đang mở (`LoadOpenCoursesAsync`), ca học (`LoadTimetableAsync`, truyền `Slots` vào `Timetable` và `IsConfigured` vào `TimetableConfigured`), tối đa 6 tin **`User`/`Text`** gần nhất (chỉ tin do coordinator gõ; **không** gồm câu trả lời của trợ lý vì câu trả lời có họ tên mentor; không gồm tin hiện tại), bản nháp. Gọi interpreter. **Không có giao dịch nào đang mở.**
6. Xử lý kết quả:
   - `Interpretation == null`: tin `Assistant`/`Error` với nội dung `AiUnavailable(lang)`, kèm `ErrorCode`, `Model`, `LatencyMs`; tăng `AiErrorCount`.
   - `OffTopic`: trả câu `OffTopic`; payload lấy từ việc đánh giá bản nháp hiện tại (không đổi bản nháp).
   - `Cancel`: bản nháp thành `Empty`.
   - `Confirm` / `ProvideInfo`: ghép rồi đánh giá. Nếu `AskMentor` thì lưu `MentorAsked = true`.
   - Lưu `evaluation.Draft` vào `CurrentDraftJson`. Payload của tin là `ToPayload`.
   - Mọi tin trợ lý (kể cả tin lỗi) ghi `Model`, `PromptVersion = ClassAssistantPrompt.Version`, `InputTokens`, `OutputTokens`, `LatencyMs`, và tăng `AssistantMessageCount`.
   - Bộ đếm của cuộc:
     - token luôn được cộng vào tổng, vì lượt lỗi vẫn tốn chi phí;
     - `LatencyMs` **chỉ cộng vào `LatencyMsTotal` khi lượt thành công**; lượt lỗi tăng `AiErrorCount`;
     - `AssistantMessageCount` chỉ đếm tin vai trò `Assistant`, không đếm tin `System` của Task 9.
7. `SaveChangesAsync` (giao dịch ngắn 2). `CreatedAt` của tin trả lời và `LastMessageAt` lấy mốc **sau** khi Gemini trả lời; tin của coordinator giữ mốc lúc bắt đầu. `DbUpdateConcurrencyException` thì `ConflictException("The conversation changed elsewhere. Reload and try again.", exception, "ASSISTANT_CONVERSATION_CHANGED")`.

**Validator:**
- `Text` không rỗng sau khi trim, tối đa 1.000 ký tự;
- `Language` là `"vi"` hoặc `"en"`;
- `ClientMessageId != Guid.Empty`;
- `ConversationId` là `null` hoặc lớn hơn 0.

- [ ] **Step 1: Viết test (đang đỏ).** Mock `IClassAssistantInterpreter`.

```csharp
Handle_FirstMessage_CreatesConversationWithTitleAndSavesBothMessages
    // CreatedAt của tin User và tin Assistant đều khác default và bằng giờ của clock giả lập
Handle_WhenClientMessageIdAlreadyAnswered_ReturnsSameTurnWithoutCallingInterpreter   // InterpretAsync Times.Never
Handle_WhenLastReplyWasError_RetriesWithoutAddingSecondUserMessage
Handle_WhenUserMessageSavedWithoutReply_RetriesWithoutAddingSecondUserMessage       // tin User có ClientMessageId, chưa có tin Assistant
                                                                                    // → InterpretAsync Times.Once; vẫn chỉ 1 tin User
Handle_WhenInterpreterFails_SavesErrorMessageAndCountsError                         // Kind Error, AiErrorCount 1;
                                                                                    // LatencyMsTotal không đổi, token vẫn được cộng
Handle_WhenAssistantNotConfigured_ThrowsServiceUnavailableAndWritesNothing          // SaveChangesAsync Times.Never
Handle_WhenConversationBelongsToAnotherUser_ThrowsNotFound
Handle_WhenTwentyMessagesAlreadySent_ThrowsConflict
Handle_WhenIntentIsConfirm_DoesNotCreateClass                                       // Classes.Add Times.Never
Handle_WhenIntentIsCancel_ResetsDraft
Handle_WhenEvaluationAsksMentor_StoresMentorAskedFlag
Handle_WhenConversationCompleted_ThrowsConflict                                     // InterpretAsync Times.Never; không thêm tin nào
Handle_SendsOnlyCoordinatorMessagesAsHistory
    // lịch sử: User "mentor cô Lan", Assistant "Mentor: Lan Nguyễn" → request.RecentMessages chỉ có tin User;
    // không phần tử nào chứa "Lan Nguyễn"
Handle_WhenRetryTextDiffers_UsesStoredText                                          // gửi lại cùng ClientMessageId với nội dung khác → request.Message là nội dung đã lưu
Handle_WhenSupersededMessageRetried_ThrowsConflict                                  // M1 lỗi → M2 có trả lời; gửi lại ClientMessageId của M1 → 409 ASSISTANT_CONVERSATION_CHANGED; InterpretAsync Times.Never
Handle_WhenRetryConversationIdMismatches_ThrowsNotFound                             // ClientMessageId thuộc cuộc #1, gửi kèm ConversationId #2 → NotFoundException; InterpretAsync Times.Never
Validate_WhenTextBlank_Fails / Validate_WhenTextOver1000Chars_Fails / Validate_WhenLanguageNotViOrEn_Fails / Validate_WhenClientMessageIdEmpty_Fails
// ClassAssistantJsonTests
DraftJson_RoundTripKeepsEnumsDatesAndSlots      // WriteDraft rồi ReadDraft giữ nguyên DayOfWeek, TimeOnly, DateOnly, cờ; JSON chứa "Monday" chứ không phải 1
PayloadJson_RoundTripKeepsIssuesAndChoices
```

- [ ] **Step 2: Chạy** `SendClassAssistantMessageCommand`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt** handler, validator và helper.
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 7: Sửa bản nháp (✎) và bấm nút lựa chọn

Nút lựa chọn (khóa, mentor, "Để sau", ca) cũng đi qua lệnh này, nên kết quả xác định và **không gọi AI**.

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Commands/UpdateDraft/UpdateClassAssistantDraftCommand.cs` (+ Handler, Validator)
- Modify: `…/DTOs/ClassAssistantDtos.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/UpdateClassAssistantDraftCommandHandlerTests.cs`

**Interfaces — Produces:**
```csharp
public sealed record ClassAssistantDraftEdit(long? CourseId, string? Name, DateOnly? StartDate, DateOnly? EndDate,
    IReadOnlyList<ClassAssistantSlotDto>? Slots, long? MentorId, bool? MentorDeferred, int? Capacity,
    bool ReaskCourse = false, bool ReaskMentor = false,
    string? ApplySlot = null);   // dạng "HH:mm-HH:mm", từ nút chọn ca
public sealed record UpdateClassAssistantDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language,
    ClassAssistantDraftEdit Edit) : IRequest<ClassAssistantDraftUpdatedDto>;
public sealed record ClassAssistantDraftUpdatedDto(long ConversationId, DateTimeOffset Version, ClassAssistantMessageDto? EditMessage);
```

**Quy tắc:**
- Gọi `ClassAssistantAccess.RequireActorAsync` trước tiên.
- Cuộc trò chuyện phải của người gọi (nếu không thì 404). Đã `Completed` thì 409 mã `ASSISTANT_CONVERSATION_COMPLETED`. `ExpectedVersion != UpdatedAt` thì 409 mã `ASSISTANT_CONVERSATION_CHANGED`.
- Áp thay đổi theo đúng ngữ nghĩa ghép:
  - `null` giữ nguyên;
  - `Name` có chữ thì `NameIsTemplate = false`; `Name` rỗng hoặc chỉ có khoảng trắng thì **quay về tên mẫu** (`Name = null`, `NameIsTemplate = true`);
  - `MentorId` thì `MentorDeferred = false`, `MentorText = null`;
  - `MentorDeferred == true` thì `MentorId = null`;
  - `ReaskCourse` (nút ✎ ở Khóa học) thì `CourseId = null`, `CourseText = null`, để evaluator trả lại tối đa 8 nút chọn khóa;
  - `ReaskMentor` (nút ✎ ở Mentor) thì `MentorId = null`, `MentorText = null`, `MentorDeferred = false`, `MentorAsked = false`, để evaluator trả lại tối đa 5 mentor rảnh và nút [Để sau];
  - `ApplySlot` (nút chọn ca, ví dụ `"19:00-21:00"`): **server** đặt giờ này cho mọi thứ trong lịch đang thiếu giờ bắt đầu hoặc kết thúc, và, khi trường đã cấu hình ca (biết qua `ClassAssistantContextLoader.LoadTimetableAsync` của Task 3), cho cả các thứ có giờ không khớp ca nào. Các thứ đã có giờ hợp lệ giữ nguyên. Giao diện không cần biết thứ nào đang thiếu giờ;
  - sau cùng gọi `ClassAssistantDraftMerger.ResetMentorAskIfScheduleChanged(before, after)` (Task 2).
- Lệnh này **không gọi AI**.
- **Khi không có gì thay đổi:** so sánh bản nháp trước và sau khi áp thay đổi (kể cả `Slots` theo nội dung, như Task 2) **trước khi** chạy evaluator: nếu giống hệt nhau thì **không** tạo tin nhắn, **không** đổi `LastMessageAt`/`UpdatedAt`, và trả `{ ConversationId, Version: conversation.UpdatedAt, EditMessage: null }` (vì với `ReaskCourse`/`ReaskMentor` khi thông tin đó đã trống sẵn từ lượt trước, payload cuối đã có sẵn các nút chọn).
- Khi có thay đổi:
  - đánh giá lại. Nếu `evaluation.AskMentor` thì lưu `MentorAsked = true` (giống Task 6), để lượt chat sau không hỏi mentor thêm lần nữa;
  - lưu **một** tin `User`/`DraftEdit`. Nội dung tóm tắt các ô thực sự đổi, **viết theo `Language` của request**, ví dụ `"Đã sửa: Tên lớp → X"` (vi) hoặc `"Updated: Class name → X"` (en). Payload là kết quả đánh giá;
  - **không** tăng `UserMessageCount`; có cập nhật `LastMessageAt`.

**Validator:** có ít nhất một ô, một cờ `Reask…` hoặc `ApplySlot`; `Name` (khi có chữ) ≤ 200; `Capacity` từ 1 đến 200; mỗi slot `End > Start`; `ApplySlot` (khi có) đúng dạng `HH:mm-HH:mm` và giờ kết thúc sau giờ bắt đầu.

- [ ] **Step 1: Viết test (đang đỏ):**

```csharp
Handle_WithStaleVersion_ThrowsConflict
Handle_WithNewName_SavesDraftEditMessageAndKeepsOtherFields
Handle_WhenNoFieldChanged_ReturnsNullMessageWithoutSaving            // gửi Name giống hệt đang lưu → EditMessage null, Version giữ nguyên, SaveChangesAsync Times.Never
Handle_InEnglish_FormatsEnglishDraftEditSummary                       // Language "en", Name "B1 Gold" → EditMessage.Content == "Updated: Class name → B1 Gold"
Handle_WhenChoosingMentorLater_ClearsMentorAndAllowsConfirm   // payload CanConfirm true khi các ô khác đã đủ
Handle_DoesNotCountTowardMessageLimit                         // UserMessageCount không đổi
Handle_WhenConversationCompleted_ThrowsConflict
Handle_WhenNameIsBlank_RevertsToTemplateName                  // Name "  " → payload Name "IELTS B1 - Lớp 02", NameIsTemplate true
Handle_WhenReaskCourse_ReturnsCourseChoicesWithoutCallingAi   // payload Missing chứa Course; có choices "course"
Handle_WhenReaskMentor_ReturnsFreeMentorChoicesWithoutCallingAi
                                                              // lịch và ngày đã đủ → AskMentor true; ≤ 5 choices "mentor" + 1 "mentorLater"
Handle_WhenScheduleEdited_ResetsMentorAsked
Handle_WhenEvaluationAsksMentor_StoresMentorAskedFlag          // sau lệnh sửa có hỏi mentor, CurrentDraftJson có MentorAsked = true
Handle_WhenApplySlot_FillsMissingAndMismatchedTimes
    // TimetableConfigurations có 19:00-21:00; lịch [Mon (chưa có giờ), Wed 19:00-20:30, Fri 19:00-21:00]
    // + ApplySlot "19:00-21:00" → cả ba thứ đều 19:00-21:00; Missing không chứa Schedule
Validate_WhenApplySlotMalformed_Fails                         // "19h-21h" hoặc "21:00-19:00" → lỗi
Validate_WhenNoFieldProvided_Fails
```

- [ ] **Step 2: Chạy** `UpdateClassAssistantDraftCommand`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 8: Tách phần lõi tạo lớp và sinh buổi học (không đổi hành vi)

**Files:**
- Create: `backend/src/Helix.Application/Features/Classes/Common/ClassCreationCore.cs`, `ClassSessionGenerationCore.cs`
- Modify: `backend/src/Helix.Application/Features/Classes/Commands/CreateClass/CreateClassCommandHandler.cs`, `backend/src/Helix.Application/Features/Classes/Commands/GenerateSessions/GenerateSessionsCommandHandler.cs`
- Test: tạo mới `backend/tests/Helix.UnitTests/Features/Classes/ClassCreationCoreTests.cs`. Mọi test có sẵn trong `Features/Classes/` phải giữ nguyên màu xanh.

**Interfaces — Produces:**
```csharp
internal sealed record NewClassInput(long CourseId, string Name, short Capacity, DateOnly? StartDate, DateOnly? EndDate,
    string? SchedulePattern, long? MentorId, IReadOnlyList<ClassScheduleSlot>? Slots);
// Course (kèm Program) và Mentor là dữ liệu đọc AsNoTracking, trả RIÊNG cạnh Entity.
// Không bao giờ gán chúng vào Entity.Course / Entity.Mentor: lớp vừa thêm đang được theo dõi, nên EF sẽ coi chúng là
// bản ghi mới và tìm cách INSERT lại (comment trong CreateClassCommandHandler đã cảnh báo đúng điều này).
internal sealed record CreatedClass(Class Entity, Course Course, User? Mentor);
internal static class ClassCreationCore
{
    // Kiểm tra đúng thứ tự CreateClassCommandHandler.CreateLockedAsync đang làm (kiểm mentor bằng bản sao "candidate"
    // không được theo dõi), thêm lớp và SaveChanges. Enqueue MentorAssigned qua publisher nhưng KHÔNG dispatch.
    public static Task<CreatedClass> CreateAsync(IApplicationDbContext context, IAppNotificationPublisher? publisher,
        NewClassInput input, CancellationToken ct);
}
internal static class ClassSessionGenerationCore
{
    // `item` là lớp đang được theo dõi (nhận AdvanceVersion, và Id dùng cho ClassId của buổi học).
    // `course` (kèm Program) và `mentor` chỉ được đọc qua một bản sao "policy view" không được theo dõi, dựng từ item:
    // RequireAvailable, TimetableSlotPolicy, ClassSessionPlan.Build, RequireFuture, xung đột mentor, chồng buổi
    // đều chạy trên bản sao này. Cuối cùng AddRange các buổi. Người gọi tự SaveChanges.
    // Các kiểm tra riêng của handler (RequireVersion, "A timetable already exists", RequireMatchingLegacyInput) ở lại handler.
    public static Task<IReadOnlyList<Session>> GenerateAsync(IApplicationDbContext context, IDateTimeService clock,
        Class item, Course course, User mentor, string? meetingLink, string? notes, CancellationToken ct);
}
```

- `CreateClassCommandHandler` giữ đúng hành vi cũ: gọi `CreateAsync`; nếu có thông báo đã enqueue thì `SaveChangesAsync` rồi `DispatchQueuedRealtimeAsync`, như hôm nay.
- `GenerateSessionsCommandHandler` đọc lớp kèm navigation đầy đủ (đang được theo dõi, như hôm nay), rồi gọi `GenerateAsync(context, clock, item, item.Course, item.Mentor!, request.MeetingLink, request.Notes, token)`.

- [ ] **Step 1: Lấy mốc.** Chạy `Helix.UnitTests.Features.Classes` và ghi lại số test PASS.
- [ ] **Step 2: Viết test (đang đỏ):**

```csharp
CreateAsync_WithMentor_ReturnsCourseAndMentorWithoutAttachingThem
    // result.Course.Program != null; result.Mentor != null; result.Entity.Course == null; result.Entity.Mentor == null;
    // publisher.Enqueue(MentorAssigned) Times.Once
CreateAsync_DoesNotDispatchRealtime        // publisher.DispatchQueuedRealtimeAsync Times.Never
GenerateAsync_ForNewClass_DoesNotAttachParentGraph
    // item vừa tạo (Course/Mentor null) + course, mentor riêng → buổi có ClassId == item.Id; item.Course vẫn null
```

- [ ] **Step 3: Chạy** `ClassCreationCoreTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 4: Cài đặt** hai lớp lõi và nối lại hai handler.
- [ ] **Step 5: Chạy** `Helix.UnitTests.Features.Classes`. Kỳ vọng: **PASS**, số test bằng mốc + 3.
- [ ] **Step 6: Checkpoint** (không commit).

---

### Task 9: Lệnh xác nhận tạo lớp

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Commands/ConfirmDraft/ConfirmClassAssistantDraftCommand.cs` (+ Handler)
- Modify: `…/DTOs/ClassAssistantDtos.cs`
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ConfirmClassAssistantDraftCommandHandlerTests.cs`

**Interfaces — Consumes:** `ExecuteClassCreationAsync` (Task 1), evaluator (Task 3), composer (Task 5), helper (Task 6), các lõi (Task 8).

**Interfaces — Produces:**
```csharp
public sealed record ConfirmClassAssistantDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language)
    : IRequest<ClassAssistantConfirmResultDto>, IAuditableCommand
{   // AuditAction "Class.Created"; AuditEntityType "Class"; AuditEntityId null;
    // AuditDetails $"Created via AI assistant, conversation #{ConversationId}."
}
public sealed record ClassAssistantConfirmResultDto(long ConversationId, DateTimeOffset Version, long ClassId,
    string ClassName, int SessionsCount, bool MentorDeferred, ClassAssistantMessageDto SystemMessage);
```

**Thứ tự xử lý trong handler:**
1. Gọi `ClassAssistantAccess.RequireActorAsync`, rồi kiểm tra quyền sở hữu:
   - `Completed` thì `ConflictException("This conversation already created a class.", "ASSISTANT_CONVERSATION_COMPLETED")`;
   - lệch phiên bản thì `ConflictException("The conversation changed elsewhere. Reload and try again.", "ASSISTANT_CONVERSATION_CHANGED")`.
2. Đánh giá bản nháp đang lưu. `!CanConfirm` thì `ConflictException(<câu theo Language>, "ASSISTANT_DRAFT_INVALID")`, với câu là `IssueText` của vấn đề chặn đầu tiên, hoặc danh sách còn thiếu nếu chỉ thiếu thông tin. Frontend **không** ánh xạ mã này, nên câu của server được hiển thị nguyên văn.
3. `ExecuteClassCreationAsync(programId, draft.MentorId, …)`. Trong callback:
   - **kiểm lại bên trong khóa:** đọc lại `Status` và `UpdatedAt` của cuộc trò chuyện bằng một truy vấn **`AsNoTracking`** chỉ lấy hai cột này (`.AsNoTracking().Where(c => c.Id == id).Select(c => new { c.Status, c.UpdatedAt })`). **Không** dùng truy vấn có theo dõi: cuộc trò chuyện đã được theo dõi từ bước 1, nên EF sẽ trả lại đúng object cũ trong bộ nhớ và không thấy giá trị mà request khác vừa ghi, khiến lần kiểm này không bắt được gì. Đã `Completed` hoặc lệch phiên bản thì ném lại đúng hai lỗi có mã ở bước 1. Nhờ vậy hai lần bấm gần như cùng lúc nhận lỗi rõ ràng, thay vì lỗi đồng thời chung chung;
   - nếu `NameIsTemplate`: tính lại tên mẫu từ danh sách tên lớp hiện có của khóa (đọc bên trong khóa), để hai lần xác nhận cùng lúc trong một khóa không ra hai lớp trùng tên;
   - `ClassCreationCore.CreateAsync` (slots của bản nháp đổi thành `ClassScheduleSlot`, `SchedulePattern = null`; sĩ số đã được evaluator kiểm trong 1–200 nên ép sang `short` an toàn);
   - có mentor thì `ClassSessionGenerationCore.GenerateAsync(context, clock, created.Entity, created.Course, created.Mentor!, null, null, token)`;
   - cập nhật cuộc trò chuyện: `Completed`, `CreatedClassId`, `Title` = tên lớp, `LastMessageAt`;
   - thêm tin `System`/`ClassCreated` (nội dung `ClassCreated(...)`, payload `ClassCreatedPayloadDto`);
   - `auditScope.Enrich(classId.ToString(), mentorDeferred ? $"{details} No sessions yet (mentor pending)." : $"{details} Generated {n} sessions.")` **ngay trước** lần lưu cuối, vì dòng audit do `AuditBehavior` thêm vào chỉ được ghi trong lần `SaveChangesAsync` đó (giữ tiếng Anh giống các chi tiết audit hiện có như `"Generated {n} sessions."`);
   - `SaveChangesAsync`.
4. Sau khi giao dịch xong: `publisher.DispatchQueuedRealtimeAsync`. Không gọi `Enrich` ở bước này.
5. Lấy `ProgramId` bằng `SingleOrDefaultAsync` (khóa học biến mất thì `ConflictException(DraftTargetMissing(lang), "ASSISTANT_DRAFT_INVALID")`). `GetOwnedAsync` ở bước 1 vẫn để ngoài khối try, để cuộc không tồn tại trả 404.
6. Bao lời gọi `ExecuteClassCreationAsync` bằng try/catch:
   - `NotFoundException` của khóa học hoặc mentor bên trong khóa → `ConflictException(ClassAssistantReplyComposer.DraftTargetMissing(language), exception, "ASSISTANT_DRAFT_INVALID")` (404 sẽ làm frontend bỏ cuộc đang soạn);
   - `ConflictException` có `InnerException` là `DbUpdateConcurrencyException` (do `ExecuteLockedAsync` bọc) → `ConflictException("The conversation changed elsewhere. Reload and try again.", exception, "ASSISTANT_CONVERSATION_CHANGED")`;
   - mã trùng giờ như dưới đây: `ConflictException` có `Code == "SESSION_SCHEDULE_OVERLAP"` (từ trigger, đã gắn mã ở Task 1) thì ném lại `ConflictException(ClassAssistantReplyComposer.ScheduleOverlap(language), "SESSION_SCHEDULE_OVERLAP")`.

- [ ] **Step 1: Viết test (đang đỏ).** Bản nháp chuẩn: Mon/Wed/Fri, 2026-12-01..2027-02-28, chương trình 2026-09-01..2027-12-31, `AcademicTestData.Clock`.

```csharp
Handle_WithMentor_CreatesClassSessionsAndCompletesConversation   // SessionsCount 38; Completed; CreatedClassId set; tin ClassCreated
Handle_WithoutMentor_CreatesClassWithScheduleButNoSessions       // Sessions.AddRange Times.Never; MentorDeferred true; Audit Details chứa "No sessions yet (mentor pending)."
Handle_RunsAllWritesInsideOneClassCreationLock                   // ExecuteClassCreationAsync(programId, mentorId) Times.Once; Classes.Add bên trong callback
Handle_WhenSessionGenerationConflicts_PropagatesAndKeepsConversationDrafting
                                                                 // mentor có buổi chồng giờ → ConflictException; Status Drafting; không dispatch realtime
Handle_WhenDraftNoLongerValid_ThrowsConflictWithReason           // clock 2026-12-03 → ConflictException, message nói buổi đã qua; Classes.Add Times.Never
Handle_EnrichesAuditInsideTransactionBeforeFinalSave             // auditScope.Current = new AuditLog(); lúc SaveChangesAsync cuối chạy:
                                                                 // Current.EntityId == classId, Details chứa "Created via AI assistant" và "Generated 38 sessions."
Handle_WhenDatabaseReportsScheduleOverlap_ReturnsAssistantCopy   // SaveChangesAsync cuối ném ConflictException(code SESSION_SCHEDULE_OVERLAP)
                                                                 // → ConflictException với câu ScheduleOverlap("vi")
Handle_WhenAlreadyCompleted_ThrowsConflict                       // Code == "ASSISTANT_CONVERSATION_COMPLETED"
Handle_WithStaleVersion_ThrowsConflict                           // Code == "ASSISTANT_CONVERSATION_CHANGED"
Handle_WhenCompletedByAnotherRequestBeforeLock_ThrowsConflict
    // bước 1 thấy Drafting; callback của ExecuteClassCreationAsync được mock để đổi cuộc sang Completed trước khi chạy
    // → Code "ASSISTANT_CONVERSATION_COMPLETED"; Classes.Add Times.Never
Handle_RecomputesTemplateNameInsideLock
    // bản nháp mang tên mẫu "IELTS B1 - Lớp 02"; trước khi callback chạy, mock thêm lớp "IELTS B1 - Lớp 02" vào khóa
    // → lớp được tạo tên "IELTS B1 - Lớp 03"
Handle_WhenMentorRemovedBeforeLock_ThrowsDraftInvalidConflict     // callback của core ném NotFound → ConflictException Code ASSISTANT_DRAFT_INVALID, không phải NotFoundException
Handle_WhenConversationChangedAtFinalSave_ThrowsChangedCode        // ExecuteClassCreationAsync ném ConflictException(msg, new DbUpdateConcurrencyException()) → Code ASSISTANT_CONVERSATION_CHANGED
Handle_WhenNotOwner_ThrowsNotFound
```

Unit test với mock không chứng minh được rollback thật. Phần đó kiểm tay ở Task 17.

- [ ] **Step 2: Chạy** `ConfirmClassAssistantDraftCommand`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy lại, và chạy cả `Helix.UnitTests.Features.Classes`.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 10: Lịch sử, xóa và job hết hạn

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Queries/GetConversations/GetClassAssistantConversationsQuery.cs` (+ Handler, Validator)
- Create: `…/Queries/GetConversation/GetClassAssistantConversationQuery.cs` (+ Handler)
- Create: `…/Commands/DeleteConversation/DeleteClassAssistantConversationCommand.cs` (+ Handler)
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Common/ClassAssistantContentPurge.cs`
- Create: `backend/src/Helix.Infrastructure/Services/AssistantConversationRetentionWorker.cs`
- Modify: `backend/src/Helix.Infrastructure/DependencyInjection.cs` (đăng ký worker trong khối `if (backgroundJobsEnabled)`), `backend/tests/Helix.UnitTests/API/DeploymentConfigurationTests.cs` (thêm worker vào `enabledWorkers`)
- Modify (nhãn audit cho hành động mới; thiếu là `AuditActionLabelCoverageTests` và `test:audit-labels` báo đỏ):
  - `backend/src/Helix.Application/Features/Audit/AuditActionLabels.cs` (cả từ điển `Labels` lẫn `EntityLabels`);
  - `frontend/src/features/admin/utils/auditDisplay.ts` (`AUDIT_ACTION_LABELS`, `AUDIT_ACTION_KEYS`, `AUDIT_ENTITY_LABELS`, `AUDIT_ENTITY_KEYS`);
  - `frontend/src/features/admin/types/index.ts` (union `AuditAction`, và **đúng một** nhóm trong `AUDIT_ACTION_GROUPS`: nhóm "Classes & enrollment");
  - `frontend/src/shared/i18n/locales/vi.json`, `en.json` (nhãn hành động và kiểu đối tượng, theo đúng cấu trúc các nhãn audit hiện có như `Class.Created`).
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantHistoryTests.cs`, `backend/tests/Helix.UnitTests/Services/AssistantConversationRetentionWorkerTests.cs`

**Interfaces — Produces:**
```csharp
public sealed record ClassAssistantConversationSummaryDto(long Id, string? Title, AssistantConversationStatus Status,
    long? CreatedClassId, bool CreatedClassRemoved, DateTimeOffset LastMessageAt);
public sealed record GetClassAssistantConversationsQuery(int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<ClassAssistantConversationSummaryDto>>;
public sealed record ClassAssistantConversationDto(long Id, string? Title, AssistantConversationStatus Status,
    DateTimeOffset Version, long? CreatedClassId, bool CreatedClassRemoved, IReadOnlyList<ClassAssistantMessageDto> Messages);
public sealed record GetClassAssistantConversationQuery(long Id) : IRequest<ClassAssistantConversationDto>;
public sealed record DeleteClassAssistantConversationCommand(long Id) : IRequest, IAuditableCommand
{   // AuditAction "ClassAssistant.ConversationDeleted"; AuditEntityType "AssistantConversation"; AuditEntityId Id; AuditDetails null
}
internal static class ClassAssistantContentPurge
{
    // Một hàm dùng chung cho nút xóa và job hết hạn. Chỉ đổi dữ liệu đang được theo dõi, người gọi tự SaveChangesAsync:
    // RemoveRange các tin; Title = null; CurrentDraftJson = null; ContentPurgedAt = now;
    // markDeleted và DeletedAt == null thì DeletedAt = now.
    public static void Apply(IApplicationDbContext context, AssistantConversation conversation,
        IReadOnlyCollection<AssistantMessage> messages, DateTimeOffset now, bool markDeleted);
}
public sealed class AssistantConversationRetentionWorker(IServiceScopeFactory scopes, IOptions<AssistantOptions> options,
    ILogger<AssistantConversationRetentionWorker> logger) : BackgroundService
{ internal Task<int> PurgeAsync(CancellationToken ct); }   // BatchSize 100; Interval 1 giờ;
                                                           // cutoff = IDateTimeService.UtcNow (lấy từ scope) − RetentionDays
```

**Nhãn audit:**
- `ClassAssistant.ConversationDeleted`: vi "Xóa cuộc trò chuyện với trợ lý AI" (nhãn backend phải **trùng từng chữ** với vi.json), en "Delete AI assistant conversation".
- Kiểu đối tượng `AssistantConversation`: vi "Cuộc trò chuyện với trợ lý AI", en "AI assistant conversation".

**Quy tắc:**
- `CreatedClassRemoved = Status == Completed && CreatedClassId == null`.
- Danh sách chỉ lấy cuộc của người gọi có `DeletedAt == null && ContentPurgedAt == null`.
- Tin nhắn sắp theo `Id` tăng dần.
- Mọi handler gọi `ClassAssistantAccess.RequireActorAsync` trước tiên.
- **Xóa:** cuộc phải của người gọi (nếu không thì 404). Tải cuộc (được theo dõi) và các tin của nó, gọi `ClassAssistantContentPurge.Apply(..., markDeleted: true)`, rồi gọi **một** lần `SaveChangesAsync`. Lần lưu này ghi luôn dòng audit mà `AuditBehavior` đã thêm, nên việc xóa và nhật ký cùng thành công hoặc cùng thất bại.
- **Job hết hạn:** mỗi lô tải tối đa 100 cuộc có `ContentPurgedAt == null && LastMessageAt < cutoff` (sắp theo `Id`), tải tin của chúng bằng **một truy vấn riêng** (`ConversationId` thuộc danh sách id), gọi `Apply(..., markDeleted: false)`, rồi `SaveChangesAsync`. Lặp khi lô còn đầy.

- [ ] **Step 1: Viết test (đang đỏ):**

```csharp
GetConversations_ReturnsOnlyCallersVisibleConversationsNewestFirst   // loại cuộc của người khác, đã xóa, đã xóa nội dung
GetConversations_PaginatesWithTotalCount
Validate_WhenPageSizeAbove100_Fails / Validate_WhenPageNumberZero_Fails
GetConversation_WhenCreatedClassWasDeleted_FlagsCreatedClassRemoved
GetConversation_WhenContentPurged_ThrowsNotFound
Delete_WhenOwner_RemovesContentAndSavesOnce                          // RemoveRange đúng các tin của cuộc; Title, CurrentDraftJson null;
                                                                     // DeletedAt, ContentPurgedAt == now; SaveChangesAsync Times.Once
Delete_WhenNotOwner_ThrowsNotFoundAndPurgesNothing                   // RemoveRange Times.Never; SaveChangesAsync Times.Never
PurgeAsync_PurgesOnlyExpiredConversations                            // 3 cuộc quá 365 ngày + 1 cuộc mới → trả 3; cuộc mới giữ nguyên;
                                                                     // DeletedAt của cuộc quá hạn vẫn null
```

- [ ] **Step 2: Chạy** `ClassAssistantHistoryTests` và `AssistantConversationRetentionWorkerTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt,** đăng ký worker, thêm nhãn audit ở cả 5 file. Cập nhật `DeploymentConfigurationTests`.
- [ ] **Step 4: Chạy lại** cùng `DeploymentConfigurationTests` và `AuditActionLabelCoverageTests`; rồi chạy `cd frontend; npm run test:audit-labels`. Kỳ vọng: **PASS** tất cả.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 11: Đánh giá 👍/👎 và thống kê

**Files:**
- Create: `backend/src/Helix.Application/Features/ClassAssistant/Commands/SetFeedback/SetClassAssistantFeedbackCommand.cs` (+ Handler, Validator)
- Create: `…/Queries/GetStats/GetClassAssistantStatsQuery.cs` (+ Handler, Validator)
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantFeedbackTests.cs`, `ClassAssistantStatsTests.cs`

**Interfaces — Produces:**
```csharp
// Bấm đánh giá đổi bộ đếm trên cuộc trò chuyện nên đổi luôn `UpdatedAt` (phiên bản): kết quả phải trả phiên bản mới.
public sealed record ClassAssistantFeedbackResultDto(ClassAssistantMessageDto Message, DateTimeOffset Version);
public sealed record SetClassAssistantFeedbackCommand(long MessageId, short? Rating) : IRequest<ClassAssistantFeedbackResultDto>;  // 1, -1 hoặc null
public sealed record ClassAssistantStatsDto(int Days, int Conversations, int ClassesCreated, double CompletionRate,
    double? AverageResponseSeconds, int AiErrors, long InputTokens, long OutputTokens, int ThumbsUp, int ThumbsDown, double? PositiveRate);
public sealed record GetClassAssistantStatsQuery(int Days = 30) : IRequest<ClassAssistantStatsDto>;
```

**Quy tắc đánh giá:**
- Gọi `ClassAssistantAccess.RequireActorAsync` trước tiên.
- Chỉ chủ cuộc trò chuyện (nếu không thì 404).
- Tin phải là `Assistant`/`Text` (nếu không thì 409), và cuộc chưa bị xóa nội dung.
- Bắt `DbUpdateConcurrencyException` ở `SaveChangesAsync` rồi ném `ConflictException(..., "ASSISTANT_CONVERSATION_CHANGED")` (Delete ở Task 10 cũng vậy).
- Bỏ phiếu cũ, cộng phiếu mới vào bộ đếm. `FeedbackAt = now` (đặt `null` khi bỏ chọn). Chỉ một lần `SaveChangesAsync`.

**Quy tắc thống kê:**
- Gọi `ClassAssistantAccess.RequireActorAsync`, rồi người gọi phải là Admin (nếu không thì `ForbiddenAccessException`).
- Tính trên các cuộc có `CreatedAt ≥ now − Days`, **kể cả cuộc đã xóa hay đã xóa nội dung**.
- Công thức:
  - `CompletionRate` = số cuộc `Completed` / tổng số cuộc (0 khi không có cuộc nào);
  - `AverageResponseSeconds` = Σ`LatencyMsTotal` / Σ(`AssistantMessageCount` − `AiErrorCount`) / 1000, tức **chỉ tính lượt thành công** (`null` khi mẫu số bằng 0). Lượt lỗi hiện riêng ở `AiErrors`;
  - `PositiveRate` = 👍 / (👍 + 👎) (`null` khi bằng 0).

**Validator:** `Days` từ 1 đến 365; `Rating` thuộc {1, −1, null}.

- [ ] **Step 1: Viết test (đang đỏ):**

```csharp
SetFeedback_SwitchingUpToDown_MovesCounters          // ThumbsUp 1→0, ThumbsDown 0→1
SetFeedback_Clearing_RemovesVoteAndTimestamp
SetFeedback_OnErrorMessage_ThrowsConflict
SetFeedback_WhenNotOwner_ThrowsNotFound
GetStats_WhenCallerIsCoordinator_ThrowsForbidden
GetStats_CountsPurgedConversationsAndComputesRates   // 4 cuộc (1 đã xóa nội dung), 2 Completed → 0.5;
                                                     // LatencyMsTotal 6000 cho 3 lượt thành công (AssistantMessageCount 4,
                                                     // AiErrorCount 1) → 2.0; 👍3 👎1 → 0.75
```

- [ ] **Step 2: Chạy** `ClassAssistantFeedbackTests` và `ClassAssistantStatsTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy lại.** Kỳ vọng: **PASS**.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 12: Controller, giới hạn tần suất và cấu hình

**Files:**
- Create: `backend/src/Helix.API/Controllers/ClassAssistantController.cs`
- Modify: `backend/src/Helix.Shared/Constants/RateLimitingPolicies.cs`, `backend/src/Helix.API/Extensions/RateLimitingExtensions.cs`
- Modify: `backend/src/Helix.API/appsettings.json` (thêm `"Assistant": { "Model": "", "FallbackModels": "", "ThinkingBudget": 0, "RetentionDays": 365, "TimeoutSeconds": 20 }` và giá trị mặc định `RateLimiting:AiAssistant` nếu file đang liệt kê các nhóm tương tự)
- Test: `backend/tests/Helix.UnitTests/Features/ClassAssistant/ClassAssistantControllerTests.cs`

**Interfaces — Produces:** controller mỏng theo mẫu `GoogleCalendarController` (kế thừa `BaseApiController`, khai báo riêng `[Route("api/class-assistant")]`), `[Authorize(Roles = $"{Roles.Admin},{Roles.Coordinator}")]`, chỉ gọi `mediator.Send`.

| Verb | Route | Body → Response |
|---|---|---|
| POST | `messages` + `[EnableRateLimiting(RateLimitingPolicies.AiAssistant)]` | `{conversationId?, clientMessageId, text, language}` → `ClassAssistantTurnDto` |
| PUT | `conversations/{id:long}/draft` | `{expectedVersion, language, edit}` → `ClassAssistantDraftUpdatedDto` |
| POST | `conversations/{id:long}/confirm` | `{expectedVersion, language}` → `ClassAssistantConfirmResultDto` |
| GET | `conversations?pageNumber=&pageSize=` | → `PagedResponse<ClassAssistantConversationSummaryDto>` |
| GET | `conversations/{id:long}` | → `ClassAssistantConversationDto` |
| DELETE | `conversations/{id:long}` | → 204 |
| PUT | `messages/{id:long}/feedback` | `{rating}` → `ClassAssistantFeedbackResultDto` |
| GET | `stats?days=30` + `[Authorize(Policy = Policies.AdminOnly)]` | → `ClassAssistantStatsDto` |

**Giới hạn tần suất:**
- `RateLimitingPolicies.AiAssistant = "AiAssistantRateLimit"`.
- Đọc `RateLimiting:AiAssistant:PermitLimit` (mặc định 10) và `RateLimiting:AiAssistant:DailyLimit` (mặc định 200).
- Khóa phân vùng `ai_assistant_user:{userId}`: sliding mỗi phút nối với fixed mỗi ngày, cùng hình dạng `CreateAiSpeakingPartition`.
- `HandleOnRejected` cho chính sách này trả câu: "Bạn đã gửi quá nhiều yêu cầu cho trợ lý. Nghỉ một chút rồi thử lại nhé."

- [ ] **Step 1: Viết test (đang đỏ)** theo mẫu kiểm attribute bằng reflection trong `HopeSchoolAuthorizationTests`, `ImportHardeningTests` và `AuthRateLimitPolicyTests`:

```csharp
Controller_UsesClassAssistantRouteAndRequiresAdminOrCoordinator  // Route "api/class-assistant"; Roles == $"{Roles.Admin},{Roles.Coordinator}"
    // đọc attribute với GetCustomAttributes(inherit: false): lớp cha BaseApiController góp thêm route "api/[controller]"
SendMessage_IsRateLimitedByAiAssistantPolicy
GetStats_RequiresAdminOnlyPolicy
```

- [ ] **Step 2: Chạy** `ClassAssistantControllerTests`. Kỳ vọng: **FAIL**.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4: Chạy toàn bộ backend:** `dotnet test backend/Helix.slnx`. Kỳ vọng: **PASS** tất cả.
- [ ] **Step 5: Checkpoint** (không commit).

---

### Task 13: Frontend — hợp đồng API, khóa query, namespace i18n

**Files:**
- Create: `frontend/src/features/class-assistant/types/index.ts`, `frontend/src/features/class-assistant/api/classAssistantApi.ts`, `frontend/src/features/class-assistant/api/classAssistantKeys.ts`
- Modify: `frontend/src/shared/i18n/config.ts` (thêm `"classAssistant"` vào `namespaces`), `frontend/src/shared/i18n/locales/vi.json`, `en.json` (object cấp cao `classAssistant`, và các key lỗi mới trong namespace `errors`)
- Modify: `frontend/src/shared/i18n/errorMessages.ts`: ánh xạ mã sang key, theo đúng cách các mã như `ASSESSMENT_CHANGED` đang làm:
  - `ASSISTANT_NOT_CONFIGURED`, `ASSISTANT_CONVERSATION_FULL`, `ASSISTANT_CONVERSATION_COMPLETED`, `ASSISTANT_CONVERSATION_CHANGED`, `ASSISTANT_DUPLICATE_MESSAGE` → các key `errors:assistant…` (vi/en);
  - **không** ánh xạ `ASSISTANT_DRAFT_INVALID` và `SESSION_SCHEDULE_OVERLAP`: câu của hai mã này do server viết theo ngôn ngữ của request, nên được hiển thị nguyên văn.

**Interfaces — Produces** (tên trường camelCase, giống JSON của backend; enum là chuỗi PascalCase):
```ts
export type AssistantMessageRole = "User" | "Assistant" | "System";
export type AssistantMessageKind = "Text" | "DraftEdit" | "Error" | "ClassCreated";
export type AssistantConversationStatus = "Drafting" | "Completed";
export type DraftField = "Course" | "Schedule" | "Dates";
export type DayOfWeekName = "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
export type AssistantLanguage = "vi" | "en";
export interface ClassAssistantSlot { day: DayOfWeekName; start: string; end: string }        // "HH:mm:ss"; dùng khi gửi lệnh sửa ✎
export interface ClassAssistantDraftSlot { day: DayOfWeekName; start: string | null; end: string | null } // trong payload; giờ có thể trống
export interface DraftIssue { code: string; args: Record<string, string>; blocking: boolean }
export interface DraftChoice { field: "course" | "mentor" | "mentorLater" | "slot"; value: string; label: string }
// ClassAssistantDraft, ClassAssistantNotice { text, blocking } (payload có `notices: ClassAssistantNotice[] | null`), ClassAssistantPayload, ClassCreatedPayload, ClassAssistantMessage, ClassAssistantTurn,
// ClassAssistantDraftEdit, ClassAssistantDraftUpdated, ClassAssistantConversationSummary, ClassAssistantConversation,
// ClassAssistantConfirmResult, ClassAssistantStats: đúng từng trường của các DTO cùng tên ở Task 5–11.
export interface ClassAssistantFeedbackResult { message: ClassAssistantMessage; version: string }   // version mới của cuộc trò chuyện
export const classAssistantApi: {
  sendMessage(input: { conversationId: number | null; clientMessageId: string; text: string; language: AssistantLanguage }, config?: ApiRequestConfig): Promise<ClassAssistantTurn>;
  updateDraft(conversationId: number, input: { expectedVersion: string; language: AssistantLanguage; edit: ClassAssistantDraftEdit }, config?: ApiRequestConfig): Promise<ClassAssistantDraftUpdated>;
  confirmDraft(conversationId: number, input: { expectedVersion: string; language: AssistantLanguage }, config?: ApiRequestConfig): Promise<ClassAssistantConfirmResult>;   // không đặt tên "confirm"
  listConversations(params: { pageNumber: number; pageSize: number }, config?: ApiRequestConfig): Promise<PagedResponse<ClassAssistantConversationSummary>>;
  getConversation(id: number, config?: ApiRequestConfig): Promise<ClassAssistantConversation>;
  deleteConversation(id: number, config?: ApiRequestConfig): Promise<void>;
  setFeedback(messageId: number, rating: 1 | -1 | null, config?: ApiRequestConfig): Promise<ClassAssistantFeedbackResult>;
  getStats(days?: number, config?: ApiRequestConfig): Promise<ClassAssistantStats>;
};
export const classAssistantKeys = {
  all: ["class-assistant"] as const,
  conversations: (page: number, size: number) => ["class-assistant", "conversations", page, size] as const,
  conversation: (id: number) => ["class-assistant", "conversation", id] as const,
  stats: (days: number) => ["class-assistant", "stats", days] as const,
};
```
Đường dẫn gọi qua `client` dùng chung: `/class-assistant/...`, giống `classesApi.ts`. Trong đó `ClassAssistantDraftEdit` có thêm `reaskCourse?: boolean`, `reaskMentor?: boolean` và `applySlot?: string` (dạng `"HH:mm-HH:mm"`); `ClassAssistantDraft.slots` có kiểu `ClassAssistantDraftSlot[]`; `capacity` là `number`; `ClassAssistantMessage` có `clientMessageId: string | null`; `ClassAssistantDraftUpdated.editMessage` có kiểu `ClassAssistantMessage | null`.

- [ ] **Step 1: Viết types, api, keys và namespace i18n.** Locale lúc này chỉ cần object `classAssistant` (có thể rỗng); key thật được thêm ở Task 14–16.
- [ ] **Step 2: Kiểm tra.** Chạy `cd frontend; npm run typecheck; npm run lint; npm run test:quality; npm run test:i18n`. Kỳ vọng: 0 lỗi. Frontend không có framework unit test, nên đây là phép kiểm của task.
- [ ] **Step 3: Checkpoint** (không commit). Xác nhận file locale vẫn là LF.

---

### Task 14: Frontend — khung chat, bản nháp, xác nhận

**Files:**
- Create: `frontend/src/features/class-assistant/state/ClassAssistantStateProvider.tsx`
- Create: `frontend/src/features/class-assistant/hooks/useClassAssistant.ts`
- Create: `frontend/src/features/class-assistant/components/ClassAssistantDock.tsx`, `AssistantMessageList.tsx`, `AssistantDraftCard.tsx`, `AssistantComposer.tsx`
- Modify: `frontend/src/app/App.tsx` (bọc `<AppRoutes />` bằng `ClassAssistantStateProvider`, bên trong `AuthProvider`), `frontend/src/layouts/AppShell.tsx`, `frontend/src/layouts/AdminLayout.tsx`, `locales/vi.json`, `locales/en.json`

**Interfaces — Produces:**
```ts
// Trạng thái giao diện của khung chat, đặt MỘT lần ở gốc ứng dụng. Mỗi route tự dựng layout của nó, nên layout
// (và component nằm trong nó) có thể bị tạo lại khi đổi trang; provider này thì không.
export function ClassAssistantStateProvider(props: { children: ReactNode }): JSX.Element;
export function useClassAssistantState(): {
  open: boolean; setOpen(open: boolean): void;
  view: "chat" | "history"; setView(view: "chat" | "history"): void;
  conversationId: number | null; setConversationId(id: number | null): void;
};   // tự trở về mặc định (đóng, "chat", null) khi user?.id đổi: đăng xuất hoặc đổi tài khoản;
     // không gọi removeQueries ở đây vì AuthContext.tsx đã gọi queryClient.clear() khi đăng xuất/đổi phiên

export function useClassAssistant(language: AssistantLanguage): {
  conversationId: number | null; version: string | null; status: AssistantConversationStatus | null;
  messages: ClassAssistantMessage[]; latestPayload: ClassAssistantPayload | null;
  sending: boolean; confirming: boolean; error: ApiError | null;
  send(text: string): Promise<void>; retry(message: ClassAssistantMessage): Promise<void>;
  applyChoice(choice: DraftChoice): Promise<void>; editDraft(edit: ClassAssistantDraftEdit): Promise<void>;
  confirmDraft(): Promise<ClassAssistantConfirmResult | null>; startNew(): void; open(conversationId: number): Promise<void>;
};
export default function ClassAssistantDock(props: {
  classLink: (classId: number) => string; onClassCreated?: (classId: number) => void;
}): JSX.Element;
```

**Gắn vào layout:**
- `AppShell`: ngay sau khối chứa `<main>`, thêm `{role === "coordinator" ? <ClassAssistantDock classLink={(id) => `/coordinator/classes/${id}`} onClassCreated={() => invalidateAcademicOperations(queryClient)} /> : null}`.
- `AdminLayout`: tương tự, với điều kiện `accountRole === "Admin"`. Biến này lấy từ `useAuth()` trong chính file đó; **không** dùng `role`, vì đó là biến `PortalKey` của `AppShell`. Truyền `classLink={(id) => `/admin/academic/classes/${id}`}` (route `/admin/academic/classes/:classId` có sẵn trong `App.tsx`).

**Hành vi:**
- **Nút nổi:** `fixed bottom-6 right-6 z-50`, có `aria-label`, ẩn khi khung mở. (Toast của ứng dụng nằm ở góc trên bên phải nên không bị đè.)
- **Không gọi API khi khung còn đóng:** query cuộc trò chuyện chỉ chạy khi có `conversationId`, query lịch sử chỉ chạy khi đang xem lịch sử. Nhờ vậy `npm run test:e2e` không gặp request lạ trên các trang Coordinator/Admin.
- **Khung chat:** rộng 420px, toàn màn hình trên điện thoại. Đầu khung có tiêu đề, [Lịch sử], [+ Mới], [✕].
- **Giữ trạng thái khi đổi trang:**
  - trạng thái mở, chế độ xem và id cuộc hiện tại lấy từ `useClassAssistantState()`, không dùng `useState` trong dock;
  - tin nhắn của cuộc hiện tại nằm trong cache TanStack Query theo `classAssistantKeys.conversation(id)`. Sau mỗi lượt gửi, sửa ✎ (khi `editMessage !== null`) hay xác nhận, cập nhật cache bằng `setQueryData`;
  - với cuộc mới (`conversationId == null`), tin đang gửi chỉ hiện tạm cho tới khi lượt đầu trả về; khi đó gọi `setConversationId` và ghi tin vào cache.
- **An toàn khi render phía server:** không đụng `window`, `document`, `crypto` trong lúc render (ví dụ `crypto.randomUUID()` chỉ gọi trong handler gửi tin).
- **Tin nhắn:** chữ thường, `whitespace-pre-wrap`. Có trạng thái "Đang trả lời…" khi đang gửi.
- **Nút lựa chọn** hiện dưới tin trợ lý mang chúng. Bấm vào gọi `applyChoice`, tức `editDraft`:
  - `course` → `{courseId}`;
  - `mentor` → `{mentorId}`;
  - `mentorLater` → `{mentorDeferred: true}`;
  - `slot` `"HH:mm-HH:mm"` → `{applySlot: value}`. Server tự điền giờ cho các thứ đang thiếu giờ hoặc lệch ca (Task 7); giao diện không tự tính.
- **Thử lại:** hiện khi cuộc còn `Drafting`, `!sending`, và tin cuối cùng là `Error`, **hoặc** là tin `User`/`Text` có `clientMessageId` mà chưa có câu trả lời (kèm dòng báo bị gián đoạn theo câu chữ cố định; ví dụ server chết giữa hai giao dịch rồi người dùng tải lại trang). Các lỗi cũ đã được xử lý thì không hiện nút. Bấm thì gửi lại `clientMessageId` và nội dung của tin `User`/`Text` đó (chính tin cuối nếu cuối là `User`/`Text`, hoặc tin `User`/`Text` ngay trước tin `Error`; lấy từ chính DTO, nên vẫn chạy sau khi tải lại trang). `clientMessageId` của tin mới sinh bằng `crypto.randomUUID()`.
- **Thẻ bản nháp** (lấy từ payload mới nhất), các dòng:
  - Tên lớp (✎ ô nhập);
  - Khóa học;
  - Thời gian (✎ hai ô ngày);
  - Lịch tuần (✎ chọn các thứ + chọn ca lấy từ `timetableApi` của `features/sessions`). Thứ chưa có giờ (`start`/`end` là `null`) hiện là "chưa có giờ", ví dụ "T2, T4, T6 · chưa có giờ";
  - Mentor (tên, hoặc câu "Mentor: để sau · chưa sinh buổi học");
  - Sĩ số (✎ số 1–200);
  - "→ Sẽ sinh N buổi học".

  ✎ của Khóa học gọi `editDraft({ reaskCourse: true })`, ✎ của Mentor gọi `editDraft({ reaskMentor: true })`: server trả ngay các nút lựa chọn, không gọi AI, không tính vào giới hạn 20 tin. Thẻ bản nháp không gửi `editDraft` khi người dùng bấm Lưu ở ✎ mà giá trị chưa đổi. Xóa trắng ô Tên lớp rồi lưu thì gửi `name: ""` để quay về tên mẫu. Nút [Tạo lớp] chỉ bật khi `canConfirm` và không đang xác nhận. Giữa các dòng và chân thẻ có danh sách `payload.notices` (mỗi câu một dòng; chặn thì đỏ, cảnh báo thì hổ phách). Dòng chữ ở chân thẻ: `willGenerate`, rồi `noSessionsYet` khi `canConfirm`, rồi `incomplete` khi còn `missing`, rồi `draft.blocked` khi có notice chặn, còn lại `incomplete`.
- **Xác nhận** (nút [Tạo lớp] gọi `confirmDraft()`): thành công thì thêm tin hệ thống có nút [Mở lớp] (`classLink(id)`), gọi `onClassCreated(id)`, thẻ nháp biến mất.
- **Lỗi:**
  - 409/429 hiện `getErrorMessage(error)` ngay dưới đầu khung;
  - 503 mã `ASSISTANT_NOT_CONFIGURED` hiện câu cố định và khóa ô nhập;
  - 409 `ASSISTANT_CONVERSATION_CHANGED`: ngoài việc hiện câu lỗi, tải lại cuộc đang mở (`invalidateQueries` với `classAssistantKeys.conversation(id)`) để lần ✎ hoặc Tạo lớp kế tiếp dùng phiên bản mới;
  - 404 khi gửi, sửa, xác nhận hay mở **cuộc đang mở** (cuộc đã bị xóa ở tab khác, hoặc đã hết hạn lưu): xóa cache của cuộc đó (`removeQueries` với `classAssistantKeys.conversation(id)`), gọi `startNew()`, **rồi mới đặt `error`** từ `getErrorMessage(error)` để thông báo không bị xóa mất.
- **Ô nhập:** textarea, bộ đếm `{n}/1000`, Enter để gửi, Shift+Enter xuống dòng. Khóa khi đang gửi; chặn khi quá 1.000 ký tự. Chỉ xóa chữ trong ô nhập sau khi gửi thành công; khi gửi thất bại (404, 409, 429…) thì giữ nguyên chữ đang gõ.
- **Không import** component riêng của `features/coordinator`. Hàm `invalidateAcademicOperations` chỉ được dùng ở layout.

- [ ] **Step 1: Cài đặt** hook, các component, phần gắn vào layout và key i18n.
- [ ] **Step 2: Kiểm tra.** Chạy `cd frontend; npm run typecheck; npm run lint; npm run build; npm run test:quality; npm run test:routes; npm run test:e2e`. Kỳ vọng: tất cả PASS. `test:quality` báo đỏ nếu còn ký tự tiếng Việt trong file nguồn, kể cả trong comment. `test:e2e` đi qua `/coordinator` và `/admin`, nên sẽ báo nếu khung chat gọi API khi còn đóng.
- [ ] **Step 3: Kiểm tay trên trình duyệt** (backend + frontend chạy local):
  - đăng nhập Coordinator, thực hiện kịch bản demo ở Task 17 bước 4, phần 1–5;
  - mở khung chat giữa chừng một cuộc, rồi chuyển qua lại giữa vài trang. Khung chat phải còn mở đúng cuộc đó;
  - đăng nhập Admin, mở khung chat, rồi chuyển giữa `/admin` và `/admin/academic/programs` (hai kiểu trang có lớp bọc khác nhau). Khung chat vẫn phải giữ cuộc đang mở;
  - đăng xuất rồi đăng nhập tài khoản khác: khung chat phải trống.
- [ ] **Step 4: Checkpoint** (không commit). Xác nhận file `.tsx` và locale là LF.

---

### Task 15: Frontend — lịch sử, xóa, 👍/👎

**Files:**
- Create: `frontend/src/features/class-assistant/components/AssistantHistoryList.tsx`
- Modify: `ClassAssistantDock.tsx` (chế độ xem lịch sử), `AssistantMessageList.tsx` (nút đánh giá), các file locale

**Hành vi:**
- **Danh sách:**
  - `useQuery` với `classAssistantKeys.conversations(page, 10)` và `Pagination` của `components/common`;
  - về trang 1 mỗi lần mở chế độ xem lịch sử;
  - mỗi dòng gồm chấm trạng thái (● Đã tạo lớp / ○ Đang soạn), tiêu đề (hoặc "(không có tiêu đề)"), thời gian, nút 🗑.
- **Xóa:**
  - 🗑 mở `ConfirmDialog` với câu cố định;
  - đồng ý thì `deleteConversation`, invalidate `classAssistantKeys.all`, lùi trang nếu trang hiện tại trống;
  - nếu xóa đúng cuộc đang mở thì xóa cache của cuộc đó (`removeQueries`) rồi gọi `startNew()`.
- **Mở một dòng:** gọi `open(id)` rồi về chế độ chat.
  - Cuộc `Completed` chỉ để xem: khóa ô nhập, hiện gợi ý "Cuộc trò chuyện đã tạo lớp; bấm + Mới để tạo lớp khác."
  - `createdClassRemoved` thì hiện "Lớp đã bị xóa" thay cho [Mở lớp].
- **Đánh giá:**
  - dưới mỗi tin `Assistant`/`Text` có 👍 và 👎 dạng nút bật/tắt (`aria-pressed`);
  - bấm thì `setFeedback` (bấm lại cùng nút là bỏ chọn, tức `null`), rồi cập nhật trong cache `classAssistantKeys.conversation(id)` bằng `setQueryData` **cả tin nhắn lẫn `version`** của cuộc (kết quả trả `{ message, version }`): bấm đánh giá đổi phiên bản, nếu không lấy phiên bản mới thì ✎ hoặc Tạo lớp tiếp theo sẽ bị 409 `ASSISTANT_CONVERSATION_CHANGED`. Khóa nút 👍/👎 khi đang gửi tin hoặc đang xác nhận; ngược lại, khi đang gửi đánh giá thì ✎, nút lựa chọn, Tạo lớp và Thử lại cũng chờ (trạng thái `rating` của hook nằm trong `busy`), vì đánh giá đổi phiên bản giữa chừng làm hỏng lượt đó. Không giữ thêm bản sao tin nhắn trong state của component, vì hai bản sẽ lệch nhau (xem Task 14, phần "Giữ trạng thái khi đổi trang").

- [ ] **Step 1: Cài đặt.**
- [ ] **Step 2: Kiểm tra.** Chạy `npm run typecheck; npm run lint; npm run build`. Kỳ vọng: PASS.
- [ ] **Step 3: Kiểm tay:**
  - mở lại một cuộc "Đang soạn" và gửi tiếp được;
  - xóa một cuộc thì cuộc đó biến khỏi danh sách;
  - xóa lớp vừa tạo (thao tác Admin) thì mở lại cuộc thấy "Lớp đã bị xóa";
  - 👍/👎 bật/tắt đúng.
- [ ] **Step 4: Checkpoint** (không commit).

---

### Task 16: Frontend — thẻ thống kê cho Admin

**Files:**
- Create: `frontend/src/features/admin/components/ClassAssistantStatsCard.tsx`
- Modify: `frontend/src/features/admin/pages/AdminDashboardPage.tsx`, các file locale
- Modify: `frontend/scripts/browser-audit.mjs`: trong `mockApi`, **trước** nhánh trả 404 mặc định, thêm nhánh cho `/api/class-assistant/stats` trả một `ClassAssistantStatsDto` mẫu. `npm run test:e2e` mở `/admin` với API giả; thiếu nhánh này thì request trả 404 và trình duyệt ghi lỗi console, bị tính là lỗi.

**Hành vi:**
- Lấy dữ liệu bằng `classAssistantApi.getStats(30)` với `classAssistantKeys.stats(30)`.
- Tiêu đề: "Trợ lý AI tạo lớp · 30 ngày gần nhất".
- Các ô:
  - Cuộc trò chuyện;
  - Lớp tạo qua trợ lý;
  - Tỷ lệ tạo lớp thành công (%);
  - Thời gian phản hồi trung bình (giây, 1 chữ số thập phân);
  - Lượt AI lỗi;
  - Token vào / ra;
  - Tỷ lệ 👍 (%).
- Giá trị `null` thì hiện "—". Trạng thái đang tải và lỗi dùng component sẵn có.

- [ ] **Step 1: Cài đặt,** đặt thẻ vào lưới của trang tổng quan Admin, và thêm nhánh giả lập trong `browser-audit.mjs`.
- [ ] **Step 2: Kiểm tra.** Chạy `npm run typecheck; npm run lint; npm run build; npm run test:quality; npm run test:e2e`. Kỳ vọng: PASS; `test:e2e` không có lỗi console ở `/admin`.
- [ ] **Step 3: Checkpoint** (không commit).

---

### Task 17: Tài liệu, cấu hình deploy và kiểm tra toàn bộ

**Files:**
- Modify: `AGENTS.md`
  - mục 6: thêm "trợ lý AI tạo lớp (chat)" vào danh sách đã có;
  - mục 7: thêm ngoại lệ quyết định thứ tư, theo nguyên văn mục 9.5 của bản thiết kế.
- Modify: `docs/architecture/current-state.md` (một mục ngắn).
- Modify: `docs/deployment/azure-app-service.md`
  - bảng mục 3 thêm `Gemini__ApiKey` (tham chiếu Key Vault), `Gemini__Model`, `Gemini__FallbackModels`, `Assistant__Model`, `Assistant__FallbackModels`, `Assistant__ThinkingBudget`, `Assistant__RetentionDays`, `Assistant__TimeoutSeconds`, `RateLimiting__AiAssistant__PermitLimit`, `RateLimiting__AiAssistant__DailyLimit`;
  - mục 4: migration `AddClassAssistant` phải được áp trước khi deploy bản có trợ lý.

- [ ] **Step 1:** Chạy `dotnet test backend/Helix.slnx`. Kỳ vọng: PASS tất cả.
- [ ] **Step 2:** Chạy `cd frontend; npm run typecheck; npm run lint; npm run build; npm run test:quality; npm run test:routes; npm run test:audit-labels; npm run test:i18n; npm run test:e2e`. Kỳ vọng: PASS tất cả. (Script deploy cũng chạy bộ kiểm i18n.)
- [ ] **Step 3: Database.** **Hỏi người dùng** nên áp `AddClassAssistant` lên database nào; không bao giờ tự áp lên DB dùng chung. Sau khi họ đồng ý: `dotnet ef database update -s backend/src/Helix.API -p backend/src/Helix.Infrastructure` trên đúng DB đó.
- [ ] **Step 4: Kịch bản demo,** dùng key Gemini thật trong `backend/.env` (chỉ kiểm tên key, không in giá trị). Đăng nhập Coordinator:
  1. Gõ "tạo lớp mới có tên là lớp học ai cơ bản và 2 4 6 19h-21h". Trợ lý phải hỏi khóa học và ngày học trong **một** tin.
  2. Bấm chọn một khóa.
  3. Gõ khoảng ngày. Trợ lý hỏi mentor, kèm tối đa 5 người rảnh và nút [Để sau].
  4. Chọn một mentor. Thẻ nháp đủ thông tin và hiện "Sẽ sinh N buổi học".
  5. Bấm Tạo lớp. Phải có tin "Đã tạo lớp … với N buổi học", và lớp xuất hiện trong danh sách lớp.
  6. Kiểm **một giao dịch**: tạo một bản nháp mới, trước khi bấm Tạo lớp thì xếp mentor đó vào một buổi trùng giờ ở tab khác. Bấm Tạo lớp phải trả 409, và **không có lớp nào mới** trong database.
  7. Mở Lịch sử, bấm 👍, xóa một cuộc trò chuyện.
  8. Đăng nhập Admin. Thẻ thống kê hiện đúng số.
- [ ] **Step 5: Báo cáo cho người dùng:**
  - phần đã làm, các test và kết quả;
  - giới hạn còn lại: ngày lễ chưa được bỏ qua; giới hạn tần suất đếm trong bộ nhớ; điều khoản dữ liệu của key Gemini miễn phí;
  - **ảnh chụp mốc** của `npm run test:visual` và `npm run test:header` cho các trang Coordinator/Admin sẽ khác vì có nút chat nổi. Chỉ chụp lại mốc (`npm run test:visual:capture` và lệnh chụp mốc của `header-regression.mjs`) **sau khi** người dùng duyệt giao diện;
  - trạng thái **chưa commit**.
