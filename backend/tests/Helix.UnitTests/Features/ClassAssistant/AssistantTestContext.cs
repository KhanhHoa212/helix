using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Features.Classes;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

/// <summary>
/// Shared in-memory fixture for the class assistant handlers. The mocked EF sets read from the public lists, so a test
/// seeds data by adding to them. MockQueryable does not hydrate navigations: tests assign them by hand.
/// </summary>
internal sealed class AssistantTestContext
{
    public const long ActorId = 5;

    public Mock<IApplicationDbContext> Context = MockDbSetFactory.CreateContext();
    public List<AssistantConversation> Conversations = [];
    public List<AssistantMessage> Messages = [];
    public List<AssistantTurnMetric> Metrics = [];
    public List<User> Users = [];
    public List<Helix.Domain.Entities.Program> Programs = [];
    public List<Course> Courses = [];
    public List<Class> Classes = [];
    public List<Session> Sessions = [];
    public List<AuditLog> AuditLogs = [];
    /// <summary>The value of <see cref="InsideLock"/> when each audit row was added.</summary>
    public readonly List<bool> AuditAddedInsideLock = [];
    public Mock<DbSet<Class>> ClassSet;
    public Mock<DbSet<Session>> SessionSet;
    public Mock<DbSet<AssistantMessage>> MessageSet;
    public ICurrentUserService CurrentUser;
    public IDateTimeService Clock = AcademicTestData.Clock;
    public Helix.Domain.Entities.Program Program;
    /// <summary>True while a callback passed to ExecuteClassCreationAsync is running.</summary>
    public bool InsideLock;
    public bool? ClassAddedInsideLock;
    public readonly List<(long ProgramId, long? MentorId)> Locks = [];
    /// <summary>Runs just before the locked callback, to simulate another request winning the race.</summary>
    public Action? BeforeLockedWork;
    /// <summary>True while a callback passed to ExecuteInTransactionAsync is running.</summary>
    public bool InsideTransaction;
    public bool? ProgramAddedInsideTransaction;
    public bool? CourseAddedInsideTransaction;
    /// <summary>Runs just before the transactional callback, to simulate another request changing data first.</summary>
    public Action? BeforeTransactionalWork;

    public IApplicationDbContext Db => Context.Object;
    public DateTimeOffset Now => new(Clock.UtcNow);

    public AssistantTestContext(UserRole role = UserRole.Coordinator)
    {
        CurrentUser = ClassReadTestActor.Configure(Context, role, ActorId);
        Users.Add(new User { Id = ActorId, FullName = "Coordinator", Role = role, Status = UserStatus.Active });
        Program = new Helix.Domain.Entities.Program
        {
            Id = 1, Name = "Hope 2026", Status = ProgramStatus.Active,
            StartDate = new DateOnly(2026, 9, 1), EndDate = new DateOnly(2027, 12, 31)
        };
        Programs.Add(Program);
        Courses.Add(new Course { Id = 1, Name = "IELTS B1", ProgramId = 1, Program = Program, Status = CourseStatus.Active });

        var conversationSet = Conversations.BuildMockDbSet();
        conversationSet.Setup(s => s.Add(It.IsAny<AssistantConversation>())).Callback<AssistantConversation>(Conversations.Add);
        MessageSet = Messages.BuildMockDbSet();
        MessageSet.Setup(s => s.Add(It.IsAny<AssistantMessage>())).Callback<AssistantMessage>(Messages.Add);
        MessageSet.Setup(s => s.RemoveRange(It.IsAny<IEnumerable<AssistantMessage>>()))
            .Callback<IEnumerable<AssistantMessage>>(items => { foreach (var item in items.ToList()) Messages.Remove(item); });
        var metricSet = Metrics.BuildMockDbSet();
        metricSet.Setup(s => s.Add(It.IsAny<AssistantTurnMetric>())).Callback<AssistantTurnMetric>(Metrics.Add);
        Context.SetupGet(c => c.AssistantTurnMetrics).Returns(metricSet.Object);
        ClassSet = Classes.BuildMockDbSet();
        ClassSet.Setup(s => s.Add(It.IsAny<Class>())).Callback<Class>(item =>
        {
            ClassAddedInsideLock = InsideLock;
            item.Id = item.Id == 0 ? 100 + Classes.Count : item.Id;
            Classes.Add(item);
        });
        SessionSet = Sessions.BuildMockDbSet();
        SessionSet.Setup(s => s.AddRange(It.IsAny<IEnumerable<Session>>())).Callback<IEnumerable<Session>>(Sessions.AddRange);

        var auditSet = AuditLogs.BuildMockDbSet();
        auditSet.Setup(s => s.Add(It.IsAny<AuditLog>())).Callback<AuditLog>(item =>
        {
            AuditAddedInsideLock.Add(InsideLock);
            AuditLogs.Add(item);
        });
        Context.SetupGet(c => c.AuditLogs).Returns(auditSet.Object);
        Context.SetupGet(c => c.AssistantConversations).Returns(conversationSet.Object);
        Context.SetupGet(c => c.AssistantMessages).Returns(MessageSet.Object);
        Context.SetupGet(c => c.Users).Returns(Users.BuildMockDbSet().Object);
        var programSet = Programs.BuildMockDbSet();
        programSet.Setup(s => s.Add(It.IsAny<Helix.Domain.Entities.Program>())).Callback<Helix.Domain.Entities.Program>(item =>
        {
            ProgramAddedInsideTransaction = InsideTransaction;
            item.Id = item.Id == 0 ? 200 + Programs.Count : item.Id;
            Programs.Add(item);
        });
        var courseSet = Courses.BuildMockDbSet();
        courseSet.Setup(s => s.Add(It.IsAny<Course>())).Callback<Course>(item =>
        {
            CourseAddedInsideTransaction = InsideTransaction;
            item.Id = item.Id == 0 ? 300 + Courses.Count : item.Id;
            item.Program ??= Programs.FirstOrDefault(p => p.Id == item.ProgramId)!;
            Courses.Add(item);
        });
        Context.SetupGet(c => c.Programs).Returns(programSet.Object);
        Context.SetupGet(c => c.Courses).Returns(courseSet.Object);
        Context.Setup(c => c.ExecuteInTransactionAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>(async (operation, token) =>
            {
                BeforeTransactionalWork?.Invoke();
                InsideTransaction = true;
                try { await operation(token); }
                finally { InsideTransaction = false; }
            });
        Context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => Context.Object.ExecuteInTransactionAsync(operation, token));
        Context.SetupGet(c => c.Classes).Returns(ClassSet.Object);
        Context.SetupGet(c => c.Sessions).Returns(SessionSet.Object);
        Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        Context.Setup(c => c.ExecuteClassCreationAsync(It.IsAny<long>(), It.IsAny<long?>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, long?, Func<CancellationToken, Task>, CancellationToken>(async (programId, mentorId, operation, token) =>
            {
                Locks.Add((programId, mentorId));
                BeforeLockedWork?.Invoke();
                InsideLock = true;
                try { await operation(token); }
                finally { InsideLock = false; }
            });
        Context.Setup(c => c.ExecuteClassBundleCreationAsync(It.IsAny<long?>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long?, Func<CancellationToken, Task>, CancellationToken>(async (mentorId, operation, token) =>
            {
                Locks.Add((0, mentorId));
                BeforeLockedWork?.Invoke();
                InsideLock = true;
                try { await operation(token); }
                finally { InsideLock = false; }
            });
    }

    public User AddMentor(long id, string name)
    {
        var mentor = new User { Id = id, FullName = name, Role = UserRole.Mentor, Status = UserStatus.Active };
        Users.Add(mentor);
        return mentor;
    }

    public void SetTimetable(params (string Start, string End)[] slots) =>
        Context.SetupGet(c => c.TimetableConfigurations).Returns(new List<TimetableConfiguration>
        {
            new() { Slots = slots.Select((s, i) => new TimetableSlot(i + 1, TimeOnly.Parse(s.Start), TimeOnly.Parse(s.End))).ToList() }
        }.BuildMockDbSet().Object);

    public AssistantConversation Conversation(long id = 1, long userId = ActorId,
        AssistantConversationStatus status = AssistantConversationStatus.Drafting, ClassAssistantDraft? draft = null,
        int userMessages = 0)
    {
        var conversation = new AssistantConversation
        {
            Id = id, UserId = userId, Status = status, UserMessageCount = userMessages, Title = "title",
            LastMessageAt = DateTimeOffset.UnixEpoch, UpdatedAt = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero),
            CurrentDraftJson = draft is null ? null : ClassAssistantConversations.WriteDraft(draft)
        };
        Conversations.Add(conversation);
        return conversation;
    }

    public AssistantMessage Message(AssistantConversation conversation, long id, AssistantMessageRole role,
        AssistantMessageKind kind, string content, Guid? clientId = null)
    {
        var message = new AssistantMessage
        {
            Id = id, ConversationId = conversation.Id, Conversation = conversation, ClientMessageId = clientId,
            Role = role, Kind = kind, Content = content
        };
        Messages.Add(message);
        return message;
    }

    /// <summary>A draft that can be confirmed: Mon/Wed/Fri 19:00-21:00, 2026-12-01 to 2027-02-28, mentor deferred.</summary>
    public static ClassAssistantDraft CompleteDraft() => ClassAssistantDraft.Empty with
    {
        CourseId = 1,
        Name = "IELTS B1 - Lớp 01",
        NameIsTemplate = true,
        StartDate = new DateOnly(2026, 12, 1),
        EndDate = new DateOnly(2027, 2, 28),
        Slots =
        [
            new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
            new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
            new DraftSlot(DayOfWeek.Friday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
        ],
        MentorDeferred = true
    };

    public void VerifySaves(Times times) => Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), times);
}
