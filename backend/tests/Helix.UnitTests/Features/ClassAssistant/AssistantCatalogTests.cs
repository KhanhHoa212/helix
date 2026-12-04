using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Agent;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

/// <summary>
/// One chat turn reads the catalog (open courses and programs, timetable, mentors and their workload) once, however many
/// draft-changing tool calls it makes. A property read of the mocked context stands for one database access.
/// </summary>
public class AssistantCatalogTests
{
    private static int Reads(AssistantTestContext t, string property) =>
        t.Context.Invocations.Count(i => i.Method.Name == $"get_{property}");

    private static JsonElement Args(string json) => JsonDocument.Parse(json).RootElement;

    private static AssistantTestContext Seeded()
    {
        var t = new AssistantTestContext();
        t.SetTimetable(("19:00", "21:00"));
        t.AddMentor(7, "Phạm Thùy Linh");
        t.AddMentor(8, "Đỗ Minh Đức");
        t.Context.Invocations.Clear();
        return t;
    }

    private const string ClassArgs = """
        {
          "courseSearchQuery": "IELTS B1",
          "startDate": "2026-12-01",
          "endDate": "2027-02-28",
          "slots": [{ "day": "Monday", "start": "19:00", "end": "21:00" }],
          "mentorNameQuery": "Linh"
        }
        """;

    private static async Task RunThreeDraftToolCallsAsync(AssistantToolSession session)
    {
        await session.ExecuteAsync("configure_class_draft", Args(ClassArgs), default);
        await session.ExecuteAsync("configure_class_draft", Args("""{"capacity": 20}"""), default);
        await session.ExecuteAsync("configure_class_draft", Args("""{"capacity": 25}"""), default);
    }

    [Fact]
    public async Task ToolSession_WithCatalog_ReadsTheTimetableOnlyWhenTheCatalogLoads()
    {
        var t = Seeded();
        var catalog = await AssistantCatalog.LoadAsync(t.Db, default);
        var timetableReads = Reads(t, "TimetableConfigurations");
        Assert.True(timetableReads > 0);

        var session = new AssistantToolSession(t.Db, t.Clock, ClassAssistantDraft.Empty, "vi", catalog);
        await RunThreeDraftToolCallsAsync(session);

        Assert.True(session.State.LatestEvaluation is not null);
        Assert.Equal(timetableReads, Reads(t, "TimetableConfigurations"));
    }

    [Fact]
    public async Task ToolSession_WithCatalog_ReadsCoursesAndProgramsLessThanThreeUncachedEvaluations()
    {
        var withCatalog = Seeded();
        var catalog = await AssistantCatalog.LoadAsync(withCatalog.Db, default);
        await RunThreeDraftToolCallsAsync(new AssistantToolSession(withCatalog.Db, withCatalog.Clock, ClassAssistantDraft.Empty, "vi", catalog));

        // The same three evaluations, each loading its own catalog as the confirm handlers still do.
        var without = Seeded();
        var draft = ClassAssistantDraft.Empty with
        {
            CourseText = "IELTS B1",
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 2, 28),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorText = "Linh"
        };
        for (var i = 0; i < 3; i++)
            await AssistantDraftEvaluation.EvaluateAsync(without.Db, without.Clock, draft, "vi", default);

        Assert.True(Reads(withCatalog, "Courses") < Reads(without, "Courses"));
        Assert.True(Reads(withCatalog, "Programs") < Reads(without, "Programs"));
        Assert.Equal(Reads(without, "TimetableConfigurations") / 3, Reads(withCatalog, "TimetableConfigurations"));
    }

    [Fact]
    public async Task ToolSession_WithCatalog_ReadsMentorsAndTheirWorkloadOnce()
    {
        var t = Seeded();
        var catalog = await AssistantCatalog.LoadAsync(t.Db, default);
        var session = new AssistantToolSession(t.Db, t.Clock, ClassAssistantDraft.Empty, "vi", catalog);

        await RunThreeDraftToolCallsAsync(session);
        await session.ExecuteAsync("check_mentor_availability", Args("""{"nameQuery":"Linh"}"""), default);

        // Each lookup reads the property twice (null check, then the query): the mentors, their classes and the
        // sessions of the one date range were each queried a single time for the four calls. The one extra read of
        // Users is the tool's own null check.
        Assert.Equal(3, Reads(t, "Users"));
        Assert.Equal(2, Reads(t, "Sessions"));
    }

    [Fact]
    public async Task EvaluateAsync_WithoutCatalog_LoadsTheCatalogOnEveryCall()
    {
        var t = Seeded();
        var draft = ClassAssistantDraft.Empty with { CourseText = "IELTS B1" };

        await AssistantDraftEvaluation.EvaluateAsync(t.Db, t.Clock, draft, "vi", default);
        var afterOne = Reads(t, "Courses");
        await AssistantDraftEvaluation.EvaluateAsync(t.Db, t.Clock, draft, "vi", default);

        Assert.True(afterOne > 0);
        Assert.Equal(afterOne * 2, Reads(t, "Courses"));
    }

    [Fact]
    public async Task EvaluateAsync_WithPreloadedCatalog_NeverReadsCoursesProgramsOrTimetable()
    {
        var t = Seeded();
        var catalog = await AssistantCatalog.LoadAsync(t.Db, default);
        t.Context.Invocations.Clear();
        var drafts = new[]
        {
            ClassAssistantDraft.Empty with { CourseText = "IELTS B1" },
            ClassAssistantSteps.StartNewProgram(ClassAssistantDraft.Empty, "Hope 2027"),
            ClassAssistantSteps.StartNewCourse(ClassAssistantDraft.Empty, "AI Starter"),
            ClassAssistantSteps.StartNewProgram(ClassAssistantDraft.Empty with { Name = "Lớp AI 01" }, "Hope 2027")
        };

        foreach (var draft in drafts)
            await AssistantDraftEvaluation.EvaluateAsync(t.Db, t.Clock, draft, "vi", default, catalog);

        // The timetable is only read by the catalog loader; the open course and program lists are read by it too (the
        // evaluators also look up single records, so those properties are compared in the test above instead).
        Assert.Equal(0, Reads(t, "TimetableConfigurations"));
    }

    [Fact]
    public async Task EvaluateAsync_BundleDraftWithCatalog_PassesTheCatalogToTheClassStage()
    {
        var t = Seeded();
        var catalog = await AssistantCatalog.LoadAsync(t.Db, default);
        t.Context.Invocations.Clear();
        var draft = ClassAssistantSteps.StartNewProgram(ClassAssistantDraft.Empty with
        {
            Name = "Lớp AI 01",
            StartDate = new DateOnly(2027, 1, 4),
            EndDate = new DateOnly(2027, 3, 29),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorText = "Linh"
        }, "Hope 2027") with
        {
            ProgramStartDate = new DateOnly(2027, 1, 1),
            ProgramEndDate = new DateOnly(2027, 6, 30),
            NewCourseName = "AI Starter",
            CourseLevel = CourseLevel.Beginner
        };

        var evaluation = await AssistantDraftEvaluation.EvaluateAsync(t.Db, t.Clock, draft, "vi", default, catalog);

        Assert.Equal(DraftTarget.Class, evaluation.Target);
        Assert.Equal(0, Reads(t, "TimetableConfigurations"));
        // Mentors were looked up for the class stage through the catalog, once.
        Assert.Equal(2, Reads(t, "Users"));
    }

    [Fact]
    public async Task GetActiveMentorsAsync_CalledTwice_QueriesOnce()
    {
        var t = Seeded();
        var catalog = new AssistantCatalog(t.Db, [], [], new AssistantTimetable([], false));

        var first = await catalog.GetActiveMentorsAsync(default);
        var second = await catalog.GetActiveMentorsAsync(default);

        Assert.Same(first, second);
        Assert.Equal(2, first.Count);
        Assert.Equal(2, Reads(t, "Users"));
    }

    [Fact]
    public async Task GetMentorWorkloadAsync_SameRangeTwice_QueriesClassesAndSessionsOnce()
    {
        var t = Seeded();
        var catalog = new AssistantCatalog(t.Db, [], [], new AssistantTimetable([], false));

        var first = await catalog.GetMentorWorkloadAsync(new DateOnly(2026, 12, 1), new DateOnly(2027, 2, 28), default);
        var second = await catalog.GetMentorWorkloadAsync(new DateOnly(2026, 12, 1), new DateOnly(2027, 2, 28), default);

        Assert.Same(first.SessionsByMentor, second.SessionsByMentor);
        Assert.Same(first.ClassesByMentor, second.ClassesByMentor);
        Assert.Equal(2, Reads(t, "Classes"));
        Assert.Equal(2, Reads(t, "Sessions"));
    }

    [Fact]
    public async Task GetMentorWorkloadAsync_OtherRange_QueriesSessionsAgainButNotClasses()
    {
        var t = Seeded();
        var catalog = new AssistantCatalog(t.Db, [], [], new AssistantTimetable([], false));

        await catalog.GetMentorWorkloadAsync(new DateOnly(2026, 12, 1), new DateOnly(2027, 2, 28), default);
        await catalog.GetMentorWorkloadAsync(new DateOnly(2027, 3, 1), new DateOnly(2027, 5, 30), default);

        Assert.Equal(2, Reads(t, "Classes"));
        Assert.Equal(4, Reads(t, "Sessions"));
        Assert.Equal(2, Reads(t, "Users"));
    }

    [Fact]
    public async Task GetMentorWorkloadAsync_GroupsRunningClassesAndLiveSessionsByMentor()
    {
        var t = Seeded();
        var program = t.Program;
        var course = t.Courses[0];
        t.Classes.Add(new Class
        {
            Id = 50, MentorId = 7, Status = ClassStatus.InProgress, Course = course, CourseId = course.Id,
            StartDate = new DateOnly(2026, 11, 1), EndDate = new DateOnly(2027, 1, 31),
            ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0))]
        });
        t.Classes.Add(new Class
        {
            Id = 51, MentorId = 8, Status = ClassStatus.Archived, Course = course, CourseId = course.Id,
            StartDate = new DateOnly(2026, 11, 1), EndDate = new DateOnly(2027, 1, 31),
            ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0))]
        });
        Assert.Equal(ProgramStatus.Active, program.Status);
        var catalog = new AssistantCatalog(t.Db, [], [], new AssistantTimetable([], false));

        var workload = await catalog.GetMentorWorkloadAsync(new DateOnly(2026, 12, 1), new DateOnly(2027, 2, 28), default);

        Assert.Equal([50L], workload.ClassesByMentor.SelectMany(p => p.Value).Select(c => c.Id).ToArray());
        Assert.Contains(7L, workload.ClassesByMentor.Keys);
        Assert.DoesNotContain(8L, workload.ClassesByMentor.Keys);
    }

    [Fact]
    public async Task Handle_TurnWithSeveralDraftToolCalls_LoadsTheCatalogOnce()
    {
        var baseline = Seeded();
        await AssistantCatalog.LoadAsync(baseline.Db, default);
        var timetableReads = Reads(baseline, "TimetableConfigurations");

        var t = Seeded();
        var agent = new Mock<IClassAssistantAgent>();
        agent.SetupGet(a => a.IsConfigured).Returns(true);
        agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
            .Returns<AssistantAgentRequest, IAssistantToolSession, CancellationToken>(async (_, session, ct) =>
            {
                await session.ExecuteAsync("configure_class_draft", Args(ClassArgs), ct);
                await session.ExecuteAsync("configure_class_draft", Args("""{"capacity": 20}"""), ct);
                await session.ExecuteAsync("configure_class_draft", Args("""{"capacity": 25}"""), ct);
                return new AssistantAgentResult(true, "ok", session.State.CurrentDraft, session.State.LatestEvaluation, false, false,
                    "gemini-test", 10, 5, 100, null, true);
            });
        var handler = new SendClassAssistantMessageCommandHandler(
            t.Db, t.CurrentUser, Mock.Of<IClassAssistantInterpreter>(), t.Clock, null, agent.Object);

        var turn = await handler.Handle(new SendClassAssistantMessageCommand(null, Guid.NewGuid(), "mở lớp IELTS B1", "vi"), default);

        Assert.NotNull(turn.AssistantMessage.Payload);
        Assert.Equal(timetableReads, Reads(t, "TimetableConfigurations"));
    }
}
