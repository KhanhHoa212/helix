using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Application.Features.SelfStudy.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>An in-memory self-study world: a bank of approved questions, the student's sessions and the evidence they leave.</summary>
internal sealed class SelfStudyFixture
{
    public const long StudentId = 10;
    public const long OtherStudentId = 11;
    public static readonly DateTime NowUtc = new(2026, 11, 27, 5, 0, 0, DateTimeKind.Utc);
    public static DateTimeOffset Now => new(NowUtc, TimeSpan.Zero);

    public List<User> Users { get; } =
    [
        new() { Id = StudentId, FullName = "Student", Email = "s@helix.local", Role = UserRole.Student, Status = UserStatus.Active },
        new() { Id = OtherStudentId, FullName = "Other", Email = "o@helix.local", Role = UserRole.Student, Status = UserStatus.Active },
    ];

    public List<SkillArea> Areas { get; } =
        [new() { Id = 1, Name = "Grammar" }, new() { Id = 2, Name = "Vocabulary" }, new() { Id = 3, Name = "Reading" }];

    public List<QuestionSetVersion> Sets { get; } = [];
    public List<QuestionContentVersion> Versions { get; } = [];
    public List<QuestionDetailLabel> Labels { get; } = [];
    public List<ContentStimulusVersion> Stimuli { get; } = [];
    public List<StudentAiMemory> Memories { get; } = [];
    public List<SelfStudySession> Sessions { get; } = [];
    public List<SelfStudyItem> Items { get; } = [];
    public List<SelfStudyQuestionReport> Reports { get; } = [];
    public List<StudentLearningEvidence> Ledger { get; } = [];
    public Mock<IApplicationDbContext> Context { get; } = new();
    public int Saves { get; private set; }
    public long SignedIn { get; set; } = StudentId;
    private long _nextId = 100;

    public SelfStudyFixture(bool schema = true)
    {
        Context.Setup(c => c.Users).Returns(MockDbSetFactory.Create(Users).Object);
        Context.Setup(c => c.SkillAreas).Returns(MockDbSetFactory.Create(Areas).Object);
        Context.Setup(c => c.QuestionSetVersions).Returns(MockDbSetFactory.Create(Sets).Object);
        Context.Setup(c => c.QuestionContentVersions).Returns(MockDbSetFactory.Create(Versions).Object);
        Context.Setup(c => c.QuestionDetailLabels).Returns(MockDbSetFactory.Create(Labels).Object);
        Context.Setup(c => c.ContentStimulusVersions).Returns(MockDbSetFactory.Create(Stimuli).Object);
        Context.Setup(c => c.CatalogBanks).Returns(MockDbSetFactory.Create(new List<CatalogBank>
            { new() { BankId = 5, Status = "Active", Bank = new QuestionBank { Type = BankType.Practice } } }).Object);
        Context.Setup(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(Memories).Object);

        var sessions = MockDbSetFactory.Create(Sessions);
        sessions.Setup(s => s.Add(It.IsAny<SelfStudySession>())).Callback<SelfStudySession>(Store);
        Context.Setup(c => c.SelfStudySessions).Returns(sessions.Object);
        Context.Setup(c => c.SelfStudyItems).Returns(MockDbSetFactory.Create(Items).Object);
        Context.Setup(c => c.SelfStudyQuestionReports).Returns(MockDbSetFactory.Create(Reports).Object);
        Context.Setup(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);

        Context.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
        Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        Context.Setup(c => c.ExecuteSelfStudyAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => { Saves++; return 1; });
    }

    private ICurrentUserService CurrentUser()
    {
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(() => SignedIn.ToString());
        return user.Object;
    }

    private static IDateTimeService Clock()
    {
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(NowUtc);
        return clock.Object;
    }

    public StartSelfStudySessionCommandHandler Start => new(Context.Object, CurrentUser(), Clock());

    /// <summary>A start handler that reads the bank through this cache, as the API does.</summary>
    public StartSelfStudySessionCommandHandler StartWith(SelfStudyBankCache cache) =>
        new(Context.Object, CurrentUser(), Clock(), bankCache: cache);

    /// <summary>Makes the set items readable on their own (the cache's freshness check reads them), linked to their sets.</summary>
    public void ExposeSetItems()
    {
        foreach (var set in Sets)
            foreach (var item in set.Items) item.SetVersion = set;
        Context.Setup(c => c.QuestionSetItems).Returns(() => MockDbSetFactory.Create(Sets.SelectMany(s => s.Items).ToList()).Object);
    }
    public AnswerSelfStudyItemCommandHandler Answer => new(Context.Object, CurrentUser(), Clock());
    public EndSelfStudySessionCommandHandler End => new(Context.Object, CurrentUser(), Clock());
    public ReportSelfStudyQuestionCommandHandler Report => new(Context.Object, CurrentUser(), Clock());
    public SelfStudyQueryHandler Queries => new(Context.Object, CurrentUser());

    /// <summary>What the database does when a session is saved: ids, and the links back from each item.</summary>
    private void Store(SelfStudySession session)
    {
        session.Id = ++_nextId;
        foreach (var item in session.Items)
        {
            item.Id = ++_nextId;
            item.SessionId = session.Id;
            item.Session = session;
            Items.Add(item);
        }
        Sessions.Add(session);
    }

    /// <summary>An approved question in its own set. Option A is the right one.</summary>
    public QuestionContentVersion AddQuestion(long id, int area = 1, string cefr = "A1", string? label = null, string type = "SingleChoice",
        string correct = "A")
    {
        var version = Version(id, area, cefr, type, correct, label);
        Sets.Add(Set(id, stimulus: null, version));
        return version;
    }

    /// <summary>A reading passage with its questions.</summary>
    public void AddPassage(long setId, long stimulusId, string cefr, params long[] questionIds)
    {
        Stimuli.Add(new ContentStimulusVersion { Id = stimulusId, Kind = "Reading", Title = $"Passage {stimulusId}", Text = "A short text." });
        Sets.Add(Set(setId, stimulusId, questionIds.Select(id => Version(id, 3, cefr, "SingleChoice", "A", null)).ToArray()));
    }

    private QuestionContentVersion Version(long id, int area, string cefr, string type, string correct, string? label)
    {
        var version = new QuestionContentVersion
        {
            Id = id, QuestionId = id + 1000, FamilyId = id + 2000, SkillAreaId = area, TargetCefr = cefr, Type = type,
            Prompt = $"Question {id}?", Instructions = "Choose.", ExplanationJson = "{\"rationale\":\"Because.\"}",
            ReviewStatus = "Approved", EligibilityStatus = "Eligible", SealedAt = Now, GradingPolicyVersion = "objective-v1",
            Family = new QuestionFamily { Id = id + 2000, ProtectedPurpose = "None" },
        };
        version.Options = "ABCD".Select((key, index) => new QuestionVersionOption
        {
            QuestionVersionId = id, OptionKey = key.ToString(), Content = $"Option {key}", DisplayOrder = index + 1,
            IsCorrect = correct.Contains(key),
        }).ToList();
        Versions.Add(version);
        if (label is not null)
            Labels.Add(new QuestionDetailLabel { QuestionId = id + 1000, Label = label, LabelKey = label.Replace(" ", "").ToLowerInvariant() });
        return version;
    }

    private static QuestionSetVersion Set(long id, long? stimulus, params QuestionContentVersion[] versions) => new()
    {
        Id = id, BankId = 5, StimulusVersionId = stimulus, ReviewStatus = "Approved", EligibilityStatus = "Eligible",
        IsCurrentForSelection = true, SealedAt = Now,
        Items = versions.Select((v, index) => new QuestionSetItem
        {
            SetVersionId = id, BankId = 5, QuestionVersionId = v.Id, QuestionVersion = v, DisplayOrder = index + 1,
        }).ToList(),
    };

    /// <summary>A session already in the database.</summary>
    public SelfStudySession AddSession(string skill = "Grammar", string status = SelfStudyStatuses.InProgress, string level = "A1",
        long student = StudentId, int daysAgo = 0, params bool?[] answers)
    {
        var session = new SelfStudySession
        {
            StudentId = student, Skill = skill, PracticeLevel = level, Status = status, ReasonCode = SelfStudyReasons.StudentChoice,
            QuestionCount = answers.Length, CorrectCount = answers.Count(a => a == true), CreatedAt = Now.AddDays(-daysAgo),
            EndedAt = status == SelfStudyStatuses.InProgress ? null : Now.AddDays(-daysAgo),
            Items = answers.Select((answer, index) => new SelfStudyItem
            {
                Position = index + 1, QuestionVersionId = 500 + index + _nextId, FamilyId = 900 + index + _nextId,
                Source = SelfStudySources.Approved,
                SnapshotJson = SelfStudySnapshots.Write(new QuestionSnapshot($"Old {index}?", "", "SingleChoice", level,
                    [new("A", "a"), new("B", "b")], ["A"], new SnapshotExplanation("Why.", null, null))),
                SelectedKeysJson = answer is null ? null : answer == true ? "[\"A\"]" : "[\"B\"]",
                IsCorrect = answer,
                AnsweredAt = answer is null ? null : Now.AddDays(-daysAgo),
            }).ToList(),
        };
        Store(session);
        return session;
    }
}
