using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmDraft;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ConfirmClassAssistantDraftCommandHandlerTests
{
    private sealed class Fixture
    {
        public AssistantTestContext T = new();
        public Mock<IAppNotificationPublisher> Publisher = new();
        public AuditScope Audit = new() { Current = new AuditLog { ActorUserId = AssistantTestContext.ActorId, IpAddress = "10.0.0.1", UserAgent = "test-agent" } };

        public ConfirmClassAssistantDraftCommandHandler Handler() => new(T.Db, T.CurrentUser, T.Clock, Publisher.Object, Audit);

        public ConfirmClassAssistantDraftCommand Command(AssistantConversation conversation, string language = "vi") =>
            new(conversation.Id, conversation.UpdatedAt, language);

        public User Mentor() => T.AddMentor(21, "Lan Nguyễn");

        public AssistantConversation WithMentorDraft() =>
            T.Conversation(draft: AssistantTestContext.CompleteDraft() with { MentorDeferred = false, MentorId = 21 });
    }

    [Fact]
    public async Task Handle_WithMentor_CreatesClassSessionsAndCompletesConversation()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal(38, result.SessionsCount);
        Assert.False(result.MentorDeferred);
        Assert.Equal("IELTS B1 - Lớp 01", result.ClassName);
        Assert.Equal(AssistantConversationStatus.Completed, conversation.Status);
        Assert.Equal(result.ClassId, conversation.CreatedClassId);
        Assert.Equal("IELTS B1 - Lớp 01", conversation.Title);
        Assert.Equal(38, f.T.Sessions.Count);
        Assert.All(f.T.Sessions, s => Assert.Equal(result.ClassId, s.ClassId));
        var created = Assert.Single(f.T.Classes);
        Assert.Equal(21, created.MentorId);
        Assert.Equal(30, created.Capacity);
        Assert.Equal(3, created.ScheduleSlots!.Count);
        var message = Assert.Single(f.T.Messages);
        Assert.Equal(AssistantMessageRole.System, message.Role);
        Assert.Equal(AssistantMessageKind.ClassCreated, message.Kind);
        Assert.Equal(f.T.Now, message.CreatedAt);
        Assert.Equal("Đã tạo lớp IELTS B1 - Lớp 01 với 38 buổi học.", message.Content);
        Assert.Equal(message.Content, result.SystemMessage.Content);
        Assert.Equal(result.ClassId, result.SystemMessage.ClassCreated!.ClassId);
        Assert.Equal(0, conversation.AssistantMessageCount);
        f.Publisher.Verify(p => p.Enqueue(21, NotificationType.MentorAssigned, It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Once);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithoutMentor_CreatesClassWithScheduleButNoSessions()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.True(result.MentorDeferred);
        Assert.Equal(0, result.SessionsCount);
        Assert.Empty(f.T.Sessions);
        f.T.SessionSet.Verify(s => s.AddRange(It.IsAny<IEnumerable<Session>>()), Times.Never);
        Assert.Equal(3, Assert.Single(f.T.Classes).ScheduleSlots!.Count);
        Assert.Contains("No sessions yet (mentor pending).", f.Audit.Current!.Details);
        Assert.Equal("Đã tạo lớp IELTS B1 - Lớp 01. Chưa sinh buổi học vì chưa có mentor.", result.SystemMessage.Content);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenFirstSessionStartsWhileWaitingForLock_RejectsWithoutWriting()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();
        var now = f.T.Clock.UtcNow;
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(() => now);
        f.T.Clock = clock.Object;
        f.T.BeforeLockedWork = () => now = new DateTime(2026, 12, 8, 0, 0, 0, DateTimeKind.Utc);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Single(f.T.Locks);
        Assert.Empty(f.T.Classes);
        Assert.Empty(f.T.Messages);
        f.T.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_RunsAllWritesInsideOneClassCreationLock()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();

        await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal((1L, (long?)21L), Assert.Single(f.T.Locks));
        Assert.True(f.T.ClassAddedInsideLock);
    }

    [Fact]
    public async Task Handle_WhenSessionGenerationConflicts_PropagatesAndKeepsConversationDrafting()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();
        // Another request books the mentor after the draft was checked and before the lock was taken.
        f.T.BeforeLockedWork = () => f.T.Sessions.Add(new Session
        {
            Id = 900, ClassId = 77, MentorId = 21, Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 12, 2), StartTime = new TimeOnly(19, 0), EndTime = new TimeOnly(21, 0)
        });

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
        Assert.Null(conversation.CreatedClassId);
        Assert.Empty(f.T.Messages);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("en", "Review the draft")]
    [InlineData("vi", "Kiểm tra lại bản nháp")]
    public async Task Handle_WhenCoreRejectsAfterLock_ReturnsLocalizedConflict(string language, string expected)
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        f.T.BeforeLockedWork = () => throw new ConflictException("Core conflict");

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation, language), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Contains(expected, error.Message);
        Assert.Empty(f.T.Messages);
    }

    [Fact]
    public async Task Handle_WhenDraftNoLongerValid_ThrowsConflictWithReason()
    {
        var f = new Fixture();
        f.T.Clock = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 12, 3, 0, 0, 0, DateTimeKind.Utc));
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Contains("đã qua", error.Message);
        f.T.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
    }

    [Fact]
    public async Task Handle_WhenDraftIsMissingInformation_ThrowsConflictListingIt()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: ClassAssistantDraft.Empty);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Contains("Khóa học", error.Message);
        Assert.Contains("Lịch tuần", error.Message);
        Assert.Contains("Ngày học", error.Message);
        f.T.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
    }

    [Fact]
    public async Task Handle_EnrichesAuditInsideTransactionBeforeFinalSave()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();
        var seen = new List<(bool InsideLock, string? EntityId, string? Details)>();
        f.T.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => seen.Add((f.T.InsideLock, f.Audit.Current!.EntityId, f.Audit.Current.Details)))
            .ReturnsAsync(1);

        var result = await f.Handler().Handle(f.Command(conversation), default);

        var last = seen[^1];
        Assert.True(last.InsideLock);
        Assert.Equal(result.ClassId.ToString(), last.EntityId);
        Assert.Contains("Created via AI assistant", last.Details);
        Assert.Contains("Generated 38 sessions.", last.Details);
        Assert.All(seen, save => Assert.True(save.InsideLock));
    }

    [Fact]
    public async Task Handle_WhenDatabaseReportsScheduleOverlap_ReturnsAssistantCopy()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();
        var saves = 0;
        f.T.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => ++saves == 1
                ? Task.FromResult(1)
                : throw new ConflictException("The class or assigned mentor already has an overlapping session.", new Exception(), "SESSION_SCHEDULE_OVERLAP"));

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("SESSION_SCHEDULE_OVERLAP", error.Code);
        Assert.Equal("Mentor hoặc lớp vừa có buổi học trùng giờ. Kiểm tra lại lịch rồi thử lại.", error.Message);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenConversationChangedAtFinalSave_ThrowsChangedCode()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        // ExecuteLockedAsync wraps a failed concurrency check like this, without a code.
        f.T.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns(() => throw new ConflictException("The class or sessions changed concurrently.",
                new Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException()));

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorRemovedBeforeLock_ThrowsDraftInvalidConflict()
    {
        var f = new Fixture();
        var mentor = f.Mentor();
        var conversation = f.WithMentorDraft();
        // The evaluation still sees the mentor; the account is gone by the time the class is created.
        f.T.BeforeLockedWork = () => f.T.Users.Remove(mentor);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Khóa học hoặc mentor trong bản nháp không còn nữa. Kiểm tra lại bản nháp rồi thử lại.", error.Message);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
    }

    [Fact]
    public async Task Handle_WhenConversationDoesNotExist_StillThrowsNotFound()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        var missing = new ConfirmClassAssistantDraftCommand(999, conversation.UpdatedAt, "vi");

        await Assert.ThrowsAsync<NotFoundException>(() => f.Handler().Handle(missing, default));
    }

    [Fact]
    public async Task Handle_WhenClassCreated_SetsClassCreatedAt()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());

        await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal(f.T.Now, conversation.ClassCreatedAt);
        Assert.Null(conversation.ProgramCreatedAt);
        Assert.Null(conversation.CourseCreatedAt);
    }

    [Theory]
    [InlineData(DraftTarget.Course)]
    [InlineData(DraftTarget.Program)]
    public async Task Handle_WhenTargetIsNotClass_ThrowsDraftInvalid(DraftTarget target)
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with { Target = target });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Empty(f.T.Classes);
        f.T.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenDraftIsAwaitingAnswer_ThrowsDraftInvalidAndSavesNothing()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with { Awaiting = DraftTarget.Class });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Empty(f.T.Classes);
        f.T.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenAlreadyCompleted_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(status: AssistantConversationStatus.Completed, draft: AssistantTestContext.CompleteDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        Assert.Empty(f.T.Classes);
    }

    [Fact]
    public async Task Handle_WithStaleVersion_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        var stale = new ConfirmClassAssistantDraftCommand(conversation.Id, conversation.UpdatedAt.AddSeconds(-5), "vi");

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(stale, default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        Assert.Empty(f.T.Classes);
    }

    [Fact]
    public async Task Handle_WhenCompletedByAnotherRequestBeforeLock_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        f.T.BeforeLockedWork = () => conversation.Status = AssistantConversationStatus.Completed;

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        f.T.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAnotherRequestChangedTheVersionBeforeLock_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        f.T.BeforeLockedWork = () => conversation.UpdatedAt = conversation.UpdatedAt.AddSeconds(1);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        f.T.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCourseRenamedBeforeLock_UsesCurrentName()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());
        f.T.BeforeLockedWork = () => f.T.Courses.Single().Name = "QA English";

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal("QA English - Lớp 01", result.ClassName);
    }

    [Fact]
    public async Task Handle_RecomputesTemplateNameInsideLock()
    {
        var f = new Fixture();
        f.T.Classes.Add(new Class { Id = 1, CourseId = 1, Name = "IELTS B1 - Lớp 01" });
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with { Name = "IELTS B1 - Lớp 02" });
        f.T.BeforeLockedWork = () => f.T.Classes.Add(new Class { Id = 2, CourseId = 1, Name = "IELTS B1 - Lớp 02" });

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal("IELTS B1 - Lớp 03", result.ClassName);
        Assert.Contains(f.T.Classes, c => c.Name == "IELTS B1 - Lớp 03");
    }

    [Fact]
    public async Task Handle_WithCustomName_KeepsTheNameTheCoordinatorTyped()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            Name = "B1 Gold", NameIsTemplate = false, Capacity = 25
        });

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal("B1 Gold", result.ClassName);
        Assert.Equal(25, Assert.Single(f.T.Classes).Capacity);
    }

    [Fact]
    public async Task Handle_WhenNotOwner_ThrowsNotFound()
    {
        var f = new Fixture();
        var other = f.T.Conversation(userId: 99, draft: AssistantTestContext.CompleteDraft());

        await Assert.ThrowsAsync<NotFoundException>(() => f.Handler().Handle(f.Command(other), default));
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var f = new Fixture();
        f.T.Users[0].Role = UserRole.Student;
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft());

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler().Handle(f.Command(conversation), default));
    }

    [Fact]
    public void Command_DeclaresAuditFields()
    {
        IAuditableCommand command = new ConfirmClassAssistantDraftCommand(42, DateTimeOffset.UtcNow, "vi");

        Assert.Equal("Class.Created", command.AuditAction);
        Assert.Equal("Class", command.AuditEntityType);
        Assert.Null(command.AuditEntityId);
        Assert.Equal("Created via AI assistant, conversation #42.", command.AuditDetails);
    }

    [Fact]
    public async Task Handle_WhenBundleCreatesProgramCourseAndClass_CreatesAllAtomicallyInOneLock()
    {
        var f = new Fixture();
        var mentor = f.Mentor();
        var draft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Class,
            BundleToClass = true,
            CreatingProgram = true,
            CreatingCourse = true,
            NewProgramName = "AI Camp 2027",
            ProgramStartDate = new DateOnly(2027, 1, 1),
            ProgramEndDate = new DateOnly(2027, 6, 30),
            NewCourseName = "AI cơ bản",
            CourseLevel = CourseLevel.Beginner,
            Name = "AI cơ bản",
            NameIsTemplate = false,
            StartDate = new DateOnly(2027, 1, 4),
            EndDate = new DateOnly(2027, 3, 31),
            Slots =
            [
                new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
                new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
                new DraftSlot(DayOfWeek.Friday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
            ],
            MentorId = mentor.Id,
            Capacity = 28
        };
        var conversation = f.T.Conversation(draft: draft);

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Single(f.T.Locks, l => l == (0L, mentor.Id));
        Assert.Equal(2, f.T.Programs.Count);
        Assert.Equal(2, f.T.Courses.Count);
        Assert.Single(f.T.Classes);
        Assert.True(result.SessionsCount > 0);
        Assert.NotNull(result.CreatedProgramId);
        Assert.Equal("AI Camp 2027", result.CreatedProgramName);
        Assert.NotNull(result.CreatedCourseId);
        Assert.Equal("AI cơ bản", result.CreatedCourseName);
        Assert.Equal(ProgramStatus.Active, f.T.Programs.Single(p => p.Id == result.CreatedProgramId).Status);
        Assert.Equal(result.CreatedProgramId, conversation.CreatedProgramId);
        Assert.Equal(result.CreatedCourseId, conversation.CreatedCourseId);
        Assert.Equal(result.ClassId, conversation.CreatedClassId);
        Assert.Equal(AssistantConversationStatus.Completed, conversation.Status);
        Assert.Contains("AI Camp 2027", result.SystemMessage.Content);
        Assert.Contains("AI cơ bản", result.SystemMessage.Content);
        Assert.Equal(result.CreatedProgramId, result.SystemMessage.ClassCreated!.CreatedProgramId);
        Assert.Equal(result.CreatedCourseId, result.SystemMessage.ClassCreated.CreatedCourseId);
    }

    [Fact]
    public async Task Handle_WhenBundleCreatesCourseAndClassInExistingProgram_LocksExistingProgramAndTemplatesName()
    {
        var f = new Fixture();
        var draft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Class,
            BundleToClass = true,
            CreatingProgram = false,
            CreatingCourse = true,
            ProgramId = 1,
            NewCourseName = "AI Starter",
            CourseLevel = CourseLevel.Elementary,
            Name = null,
            NameIsTemplate = true,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 2, 28),
            Slots =
            [
                new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
                new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
            ],
            MentorDeferred = true
        };
        var conversation = f.T.Conversation(draft: draft);

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Contains((1L, (long?)null), f.T.Locks);
        Assert.Null(result.CreatedProgramId);
        Assert.NotNull(result.CreatedCourseId);
        Assert.Equal("AI Starter", result.CreatedCourseName);
        Assert.Equal("AI Starter - Lớp 01", result.ClassName);
        Assert.Null(conversation.CreatedProgramId);
        Assert.Equal(result.CreatedCourseId, conversation.CreatedCourseId);
    }

    private static ClassAssistantDraft BundleDraft(long mentorId, bool creatingProgram, bool creatingCourse) => ClassAssistantDraft.Empty with
    {
        Target = DraftTarget.Class,
        BundleToClass = true,
        CreatingProgram = creatingProgram,
        CreatingCourse = creatingCourse,
        ProgramId = creatingProgram ? null : 1,
        NewProgramName = creatingProgram ? "AI Camp 2027" : null,
        ProgramStartDate = creatingProgram ? new DateOnly(2027, 1, 1) : null,
        ProgramEndDate = creatingProgram ? new DateOnly(2027, 6, 30) : null,
        NewCourseName = "AI cơ bản",
        CourseLevel = CourseLevel.Beginner,
        Name = "AI cơ bản",
        NameIsTemplate = false,
        StartDate = new DateOnly(2027, 1, 4),
        EndDate = new DateOnly(2027, 3, 31),
        Slots =
        [
            new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
            new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
        ],
        MentorId = mentorId,
        Capacity = 28
    };

    [Fact]
    public async Task Handle_WhenBundleCreatesProgramAndCourse_WritesThreeAuditRowsInsideTheLock()
    {
        var f = new Fixture();
        var mentor = f.Mentor();
        var conversation = f.T.Conversation(draft: BundleDraft(mentor.Id, creatingProgram: true, creatingCourse: true));
        // The class row is the one the pipeline already added to the context before the handler ran.
        f.T.AuditLogs.Add(f.Audit.Current!);

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal(3, f.T.AuditLogs.Count);
        var classRow = f.Audit.Current!;
        Assert.Equal(result.ClassId.ToString(), classRow.EntityId);
        var program = Assert.Single(f.T.AuditLogs, l => l.Action == "Program.Created");
        var course = Assert.Single(f.T.AuditLogs, l => l.Action == "Course.Created");
        Assert.Equal("Program", program.EntityType);
        Assert.Equal(result.CreatedProgramId!.Value.ToString(), program.EntityId);
        Assert.Equal("Course", course.EntityType);
        Assert.Equal(result.CreatedCourseId!.Value.ToString(), course.EntityId);
        Assert.All(new[] { program, course }, row =>
        {
            Assert.Equal(AssistantTestContext.ActorId, row.ActorUserId);
            Assert.Equal("10.0.0.1", row.IpAddress);
            Assert.Equal("test-agent", row.UserAgent);
            Assert.Contains("Created via AI assistant, conversation #", row.Details);
            Assert.Contains("together with class \"AI cơ bản\"", row.Details);
        });
        // Added by the handler while the lock was held, so they belong to the same transaction as the class.
        Assert.Equal([true, true], f.T.AuditAddedInsideLock);
    }

    [Fact]
    public async Task Handle_WhenBundleCreatesOnlyACourse_WritesClassAndCourseRowsButNoProgramRow()
    {
        var f = new Fixture();
        var mentor = f.Mentor();
        var conversation = f.T.Conversation(draft: BundleDraft(mentor.Id, creatingProgram: false, creatingCourse: true));
        f.T.AuditLogs.Add(f.Audit.Current!);

        var result = await f.Handler().Handle(f.Command(conversation), default);

        Assert.Equal(2, f.T.AuditLogs.Count);
        Assert.DoesNotContain(f.T.AuditLogs, l => l.Action == "Program.Created");
        Assert.Equal(result.CreatedCourseId!.Value.ToString(), Assert.Single(f.T.AuditLogs, l => l.Action == "Course.Created").EntityId);
    }

    [Fact]
    public async Task Handle_WhenClassUsesAnExistingCourse_WritesOnlyTheClassRow()
    {
        var f = new Fixture();
        f.Mentor();
        var conversation = f.WithMentorDraft();
        f.T.AuditLogs.Add(f.Audit.Current!);

        await f.Handler().Handle(f.Command(conversation), default);

        Assert.Single(f.T.AuditLogs);
        Assert.Empty(f.T.AuditAddedInsideLock);
    }

    [Fact]
    public async Task Handle_WhenTheLockedWorkFails_WritesNoExtraAuditRows()
    {
        var f = new Fixture();
        var mentor = f.Mentor();
        var conversation = f.T.Conversation(draft: BundleDraft(mentor.Id, creatingProgram: true, creatingCourse: true));
        f.T.AuditLogs.Add(f.Audit.Current!);
        f.T.BeforeLockedWork = () => throw new ConflictException("Core conflict");

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(f.Command(conversation), default));

        Assert.Single(f.T.AuditLogs);
        Assert.Empty(f.T.AuditAddedInsideLock);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
    }
}
