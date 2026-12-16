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

    // What the recommendations read besides self-study: placement tests and the student's profile.
    public List<AssessmentAttempt> Attempts { get; } = [];
    public List<ResultEstimate> Estimates { get; } = [];
    public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
    public List<LearningProfile> Profiles { get; } = [];
    public List<DailyStudyPlan> Plans { get; } = [];
    public List<AiPracticeSession> SpeakingSessions { get; } = [];
    public List<ListeningQuizAttempt> ListeningAttempts { get; } = [];
    public List<ListeningDictationAttempt> Dictations { get; } = [];

    /// <summary>Whether the listening dictation table exists (AddListeningDictationAttempts). Off by default, as before dictations.</summary>
    public bool DictationSchema { get; set; }
    public Mock<IApplicationDbContext> Context { get; } = new();
    public int Saves { get; private set; }

    /// <summary>How many answers went through the one-statement write, and whether it succeeds (false: another writer was first).</summary>
    public int FastAnswers { get; private set; }

    /// <summary>How many starts went through the one-statement session write, and whether it succeeds (false: the session was opened already).</summary>
    public int FastStarts { get; private set; }
    public bool StartWriteWins { get; set; } = true;
    public bool AnswerWriteWins { get; set; } = true;
    public long SignedIn { get; set; } = StudentId;
    private long _nextId = 100;

    public SelfStudyFixture(bool schema = true, bool planSchema = true)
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
        // Nothing is usable until a test exposes the sets (ExposeSetItems): the start reads usability together with the question text.
        Context.Setup(c => c.QuestionSetItems).Returns(MockDbSetFactory.Create(new List<QuestionSetItem>()).Object);
        Context.Setup(c => c.SelfStudyQuestionReports).Returns(MockDbSetFactory.Create(Reports).Object);
        Context.Setup(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
        Context.Setup(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
        Context.Setup(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
        Context.Setup(c => c.AttemptDeliverySnapshots).Returns(MockDbSetFactory.Create(Snapshots).Object);
        Context.Setup(c => c.LearningProfiles).Returns(MockDbSetFactory.Create(Profiles).Object);
        var plans = MockDbSetFactory.Create(Plans);
        plans.Setup(p => p.Add(It.IsAny<DailyStudyPlan>())).Callback<DailyStudyPlan>(plan => { plan.Id = ++_nextId; Plans.Add(plan); });
        Context.Setup(c => c.DailyStudyPlans).Returns(plans.Object);
        Context.Setup(c => c.AiPracticeSessions).Returns(MockDbSetFactory.Create(SpeakingSessions).Object);
        Context.Setup(c => c.ListeningQuizAttempts).Returns(MockDbSetFactory.Create(ListeningAttempts).Object);
        Context.Setup(c => c.ListeningDictationAttempts).Returns(MockDbSetFactory.Create(Dictations).Object);
        Context.Setup(c => c.HasListeningDictationSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => DictationSchema);
        Context.Setup(c => c.HasDailyPlanSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(planSchema);

        Context.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
        Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        Context.Setup(c => c.ExecuteSelfStudyAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => { Saves++; return 1; });
        // The one-statement session write: what Add and SaveChanges did, in one call. A test sets StartWriteWins to false to play a
        // second tap that opened the session first.
        Context.Setup(c => c.InsertSelfStudySessionAsync(It.IsAny<SelfStudySession>(), It.IsAny<CancellationToken>()))
            .Returns((SelfStudySession session, CancellationToken _) =>
            {
                FastStarts++;
                if (!StartWriteWins) return Task.FromResult(false);
                Store(session);
                return Task.FromResult(true);
            });
        // The one-statement answer write: the handler has already changed the entities, so only the save is counted. A test sets
        // AnswerWriteWins to false to play a second tab that got there first.
        Context.Setup(c => c.RecordSelfStudyAnswerAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(), It.IsAny<string>(),
                It.IsAny<bool>(), It.IsAny<DateTimeOffset>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .Returns((long _, long sessionId, long itemId, string _, bool correct, DateTimeOffset previous, DateTimeOffset _,
                CancellationToken _) =>
            {
                FastAnswers++;
                if (!AnswerWriteWins)
                {
                    // Nothing was written, as in the database: the rows stay as the other writer left them (here: unanswered).
                    var item = Items.Single(i => i.Id == itemId);
                    item.SelectedKeysJson = null;
                    item.IsCorrect = null;
                    item.AnsweredAt = null;
                    var session = Sessions.Single(x => x.Id == sessionId);
                    if (correct) session.CorrectCount--;
                    session.UpdatedAt = previous;
                }
                return Task.FromResult(AnswerWriteWins);
            });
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

    /// <summary>Today's plan and the daily goal, as the API serves them.</summary>
    public Helix.Application.Features.LearningCompanion.DailyPlan.DailyPlanHandler DailyPlan =>
        new(Context.Object, CurrentUser(), Clock());

    /// <summary>The learning snapshot the Hub, the overview and the profile read.</summary>
    public Helix.Application.Features.LearningCompanion.Snapshot.GetLearningSnapshotQueryHandler Snapshot =>
        new(Context.Object, CurrentUser(), Clock());

    /// <summary>The learning snapshot as the API runs it: its independent reads at once, each on a context handed out by <paramref name="contexts"/>.</summary>
    public Helix.Application.Features.LearningCompanion.Snapshot.GetLearningSnapshotQueryHandler SnapshotWith(
        Helix.Application.Features.LearningCompanion.Snapshot.LearningSnapshotContexts contexts) =>
        new(Context.Object, CurrentUser(), Clock(), contexts: contexts);

    /// <summary>The recommendations endpoint, with the default retake wait.</summary>
    public Helix.Application.Features.LearningCompanion.Recommendations.GetStudentRecommendationsQueryHandler Recommendations =>
        new(Context.Object, CurrentUser(), Clock());

    /// <summary>The placement availability endpoint.</summary>
    public Helix.Application.Features.AdaptivePlacement.GetAdaptivePlacementAvailabilityHandler Availability =>
        new(Context.Object, CurrentUser());

    /// <summary>
    /// Makes the placement tables readable: the catalog and completion schemas exist, but no live placement bank is published, so a test
    /// cannot be started (the result rows still count).
    /// </summary>
    public void PlacementTablesExist()
    {
        Context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        Context.Setup(c => c.HasPlacementCompletionSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        Context.Setup(c => c.PlacementBlueprintVersions).Returns(MockDbSetFactory.Create(new List<PlacementBlueprintVersion>()).Object);
        Context.Setup(c => c.AssessmentDeliveryConfigs).Returns(MockDbSetFactory.Create(new List<AssessmentDeliveryConfig>()).Object);
        Context.Setup(c => c.Assessments).Returns(MockDbSetFactory.Create(new List<Assessment>()).Object);
        // A graded test's labelled answers are read for the topics (WeakTopicReader): none here.
        Context.Setup(c => c.DeliveryBlocks).Returns(MockDbSetFactory.Create(new List<DeliveryBlock>()).Object);
        Context.Setup(c => c.DeliveryItems).Returns(MockDbSetFactory.Create(new List<DeliveryItem>()).Object);
        Context.Setup(c => c.DeliveryResponses).Returns(MockDbSetFactory.Create(new List<DeliveryResponse>()).Object);
        Context.Setup(c => c.ResponseEvaluations).Returns(MockDbSetFactory.Create(new List<ResponseEvaluation>()).Object);
    }

    /// <summary>A start handler with the placement retake wait the API was configured with.</summary>
    public StartSelfStudySessionCommandHandler StartWithRetakeWait(TimeSpan wait) =>
        new(Context.Object, CurrentUser(), Clock(), retakeCooldown: new Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.RuntimeCooldown(wait));

    /// <summary>The Learning Hub's query, with the placement retake wait the API was configured with.</summary>
    public Helix.Application.Features.LearningCompanion.Recommendations.GetStudentRecommendationsQueryHandler Hub(TimeSpan wait) =>
        new(Context.Object, CurrentUser(), Clock(), retakeCooldown: new Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.RuntimeCooldown(wait));

    /// <summary>Three approved questions for each of Grammar, Vocabulary and Reading (enough sets for each to be offered), except the skills in <paramref name="without"/>.</summary>
    public void FillBank(params int[] without)
    {
        foreach (var area in new[] { 1, 2, 3 }.Except(without))
            for (var n = 0; n < 3; n++) AddQuestion(area * 100 + n, area);
    }

    /// <summary>A saved placement test result, and what the skill state holds as measured: one level per skill, in Grammar, Vocabulary, Reading order.</summary>
    public void PlacedAt(DateTimeOffset savedAt, string grammar, string vocabulary, string reading)
    {
        Attempts.Add(new AssessmentAttempt { Id = 1, StudentId = StudentId, Status = AttemptStatus.Graded });
        Estimates.Add(new ResultEstimate
        {
            Id = 1, AttemptId = 1, IsCurrent = true, CreatedAt = savedAt,
            MethodVersion = Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.AlgorithmV3,
        });
        var rows = new[]
        {
            new LearningEvidence("Placement", "1", "Grammar", null, 0.9m, EvidenceFinality.Final, 1.0m, grammar, savedAt),
            new LearningEvidence("Placement", "1", "Vocabulary", null, 0.9m, EvidenceFinality.Final, 1.0m, vocabulary, savedAt),
            new LearningEvidence("Placement", "1", "Reading", null, 0.9m, EvidenceFinality.Final, 1.0m, reading, savedAt),
        };
        var state = SkillMasteryProjector.Project(rows, Now);
        Memories.Clear();
        Memories.Add(new StudentAiMemory
        {
            StudentId = StudentId,
            SkillMasteryJson = System.Text.Json.JsonSerializer.Serialize(
                LearningStateWriter.Document.From(state, rows.Length, Now, new Dictionary<string, long>()),
                LearningStateWriter.Json),
        });
    }

    /// <summary>A placement test that is open and can be continued.</summary>
    public void OpenPlacement()
    {
        Attempts.Add(new AssessmentAttempt { Id = 2, StudentId = StudentId, Status = AttemptStatus.InProgress });
        Snapshots.Add(new AttemptDeliverySnapshot
        {
            AttemptId = 2, AlgorithmVersion = Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy.AlgorithmV3,
        });
    }

    /// <summary>
    /// Two finished sessions of a skill at <paramref name="level"/>, ten new answers each and nine of them right: enough to meet the
    /// level-up bar (16 right of the last 20, from two sessions) at that level.
    /// </summary>
    public void PassedBarAt(string skill, string level)
    {
        var bank = 9000L;
        foreach (var daysAgo in new[] { 1, 2 })
        {
            var answers = Enumerable.Range(0, 10).Select(i => (bool?)(i != 0)).ToArray();
            var session = AddSession(skill, SelfStudyStatuses.Completed, level, daysAgo: daysAgo, answers: answers);
            foreach (var item in session.Items)
            {
                // The rule counts an answer when the question's own level is the session's level.
                item.QuestionVersionId = ++bank;
                Versions.Add(new QuestionContentVersion { Id = item.QuestionVersionId, TargetCefr = level });
            }
        }
    }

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

    /// <summary>An end handler with self-study AI on, handing its work to this queue.</summary>
    public EndSelfStudySessionCommandHandler EndWith(ISelfStudyAiQueue queue) =>
        new(Context.Object, CurrentUser(), Clock(), ai: new Helix.Application.Features.SelfStudy.Ai.SelfStudyAiPolicy { Enabled = true },
            aiQueue: queue);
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

    /// <summary>An AI Speaking practice session in the database.</summary>
    public AiPracticeSession AddSpeakingSession(string status = "Completed", int daysAgo = 0, long student = StudentId)
    {
        var at = Now.AddDays(-daysAgo);
        var session = new AiPracticeSession
        {
            Id = ++_nextId,
            StudentId = student,
            ScenarioId = "daily-chat",
            ScenarioTitle = "Daily Chat",
            AiRole = "Partner",
            Status = status,
            CreatedAt = at,
            UpdatedAt = at,
            CompletedAt = status == "Completed" ? at : null,
        };
        SpeakingSessions.Add(session);
        return session;
    }

    /// <summary>A finished listening video quiz attempt in the database.</summary>
    public ListeningQuizAttempt AddListeningAttempt(int totalQuestions = 4, int daysAgo = 0, long student = StudentId)
    {
        var attempt = new ListeningQuizAttempt
        {
            Id = ++_nextId,
            StudentId = student,
            VideoId = "dQw4w9WgXcQ",
            TotalQuestions = totalQuestions,
            FirstTryCorrect = totalQuestions,
            FinalCorrect = totalQuestions,
            CreatedAt = Now.AddDays(-daysAgo),
        };
        ListeningAttempts.Add(attempt);
        return attempt;
    }

    /// <summary>A finished listening dictation of a library video in the database.</summary>
    public ListeningDictationAttempt AddDictation(int totalSentences = 5, int daysAgo = 0, long student = StudentId)
    {
        var attempt = new ListeningDictationAttempt
        {
            Id = ++_nextId,
            StudentId = student,
            VideoId = "dQw4w9WgXcQ",
            DictationId = $"dictation-{_nextId}",
            CefrLevel = "A2",
            TotalSentences = totalSentences,
            CorrectSentences = totalSentences,
            TotalWords = totalSentences * 6,
            CorrectWords = totalSentences * 6,
            CreatedAt = Now.AddDays(-daysAgo),
        };
        Dictations.Add(attempt);
        return attempt;
    }
}
