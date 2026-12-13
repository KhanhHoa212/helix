using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Agent;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using DomainProgram = Helix.Domain.Entities.Program;

namespace Helix.UnitTests.Features.ClassAssistant;

public sealed class AssistantClassLookupTests
{
    private sealed class FixedClock : IDateTimeService
    {
        // 09:00 on Thursday 2026-12-03 in Vietnam.
        public DateTime UtcNow => new(2026, 12, 3, 2, 0, 0, DateTimeKind.Utc);
    }

    private static JsonElement Args(string json) => JsonDocument.Parse(json).RootElement;

    private static AssistantToolSession NewSession(AssistantTestContext t, ClassAssistantDraft? draft = null) =>
        new(t.Db, new FixedClock(), draft ?? ClassAssistantDraft.Empty, "vi",
            new AssistantCatalog(t.Db, [], [],
                new AssistantTimetable([new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))], true)));

    private static Session NewSession(Class cls, string date, SessionStatus status, User mentor)
    {
        var session = new Session
        {
            Id = cls.Sessions.Count + 1,
            ClassId = cls.Id,
            Class = cls,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = DateOnly.Parse(date),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(21, 0),
            Status = status,
            Title = "Unit secret",
            Notes = "note secret",
            MeetingLink = "https://meet.example/x",
            RecordingLink = "https://rec.example/x"
        };
        cls.Sessions.Add(session);
        return session;
    }

    private static AssistantTestContext Seed()
    {
        var t = new AssistantTestContext();
        var program = new DomainProgram { Id = 20, Name = "Hope 2027", Status = ProgramStatus.Active };
        t.Programs.Add(program);
        var course = new Course { Id = 10, Name = "IELTS Foundation", ProgramId = 20, Program = program, Status = CourseStatus.Active };
        t.Courses.Add(course);

        var lan = t.AddMentor(7, "Nguyễn Thị Lan");
        lan.Email = "lan@helix.edu";
        lan.Phone = "0901234567";
        var minh = t.AddMentor(8, "Trần Văn Minh");

        var evening = new Class
        {
            Id = 100, Name = "IELTS Tối 01", CourseId = 10, Course = course, Status = ClassStatus.InProgress,
            StartDate = new DateOnly(2026, 11, 2), EndDate = new DateOnly(2027, 1, 29), Capacity = 20,
            MentorId = 7, Mentor = lan,
            ScheduleSlots =
            [
                new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0)),
                new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))
            ]
        };
        for (var i = 0; i < 3; i++)
            evening.Enrollments.Add(new Enrollment { Status = EnrollmentStatus.Active, Student = new User { FullName = "Student Secret" } });
        evening.Enrollments.Add(new Enrollment { Status = EnrollmentStatus.Dropped, Student = new User { FullName = "Student Secret" } });
        NewSession(evening, "2026-11-30", SessionStatus.Done, lan);
        NewSession(evening, "2026-12-01", SessionStatus.Cancelled, lan);
        NewSession(evening, "2026-12-07", SessionStatus.Upcoming, lan);
        NewSession(evening, "2026-12-08", SessionStatus.Upcoming, minh);
        NewSession(evening, "2026-12-14", SessionStatus.Upcoming, lan);
        NewSession(evening, "2026-12-15", SessionStatus.Upcoming, lan);

        var plus = new Class
        {
            Id = 101, Name = "IELTS Tối 01 Plus", CourseId = 10, Course = course, Status = ClassStatus.Upcoming,
            ScheduleSlots = null
        };
        var toeic = new Class
        {
            Id = 102, Name = "TOEIC Sáng", CourseId = 10, Course = course, Status = ClassStatus.Archived
        };
        t.Classes.AddRange([evening, plus, toeic]);
        t.Sessions.AddRange(evening.Sessions);
        return t;
    }

    private static async Task<JsonElement> RunAsync(AssistantTestContext t, string json, AssistantToolSession? session = null) =>
        await (session ?? NewSession(t)).ExecuteAsync("get_class_details", Args(json), default);

    [Fact]
    public async Task GetClassDetails_ById_ReturnsTheClassDetails()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"classId":100}""");

        Assert.True(result.GetProperty("found").GetBoolean());
        var cls = result.GetProperty("class");
        Assert.Equal(100, cls.GetProperty("classId").GetInt64());
        Assert.Equal("IELTS Tối 01", cls.GetProperty("name").GetString());
        Assert.Equal("InProgress", cls.GetProperty("status").GetString());
        Assert.Equal("IELTS Foundation", cls.GetProperty("courseName").GetString());
        Assert.Equal("Hope 2027", cls.GetProperty("programName").GetString());
        Assert.Equal("2026-11-02", cls.GetProperty("startDate").GetString());
        Assert.Equal("2027-01-29", cls.GetProperty("endDate").GetString());
        Assert.Equal(20, cls.GetProperty("capacity").GetInt32());
        Assert.Equal(3, cls.GetProperty("activeStudents").GetInt32());
        var sessions = cls.GetProperty("sessions");
        Assert.Equal(6, sessions.GetProperty("total").GetInt32());
        Assert.Equal(1, sessions.GetProperty("done").GetInt32());
        Assert.Equal(4, sessions.GetProperty("upcoming").GetInt32());
        Assert.Equal(1, sessions.GetProperty("cancelled").GetInt32());
        var slots = cls.GetProperty("weeklySlots");
        Assert.Equal("Monday", slots[0].GetProperty("day").GetString());
        Assert.Equal("Tuesday", slots[1].GetProperty("day").GetString());
        Assert.Equal("19:00", slots[0].GetProperty("start").GetString());
        Assert.Equal("21:00", slots[0].GetProperty("end").GetString());
        Assert.Equal("Nguyễn Thị Lan", cls.GetProperty("mentorName").GetString());
        Assert.True(cls.GetProperty("mentorActive").GetBoolean());
        Assert.Equal("WithinPeriod", cls.GetProperty("periodProgress").GetString());
    }

    [Fact]
    public async Task GetClassDetails_ByNameWithoutDiacritics_PrefersTheExactName()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"nameQuery":"lop ielts toi 01"}""");

        Assert.True(result.GetProperty("found").GetBoolean());
        Assert.Equal(100, result.GetProperty("class").GetProperty("classId").GetInt64());
    }

    [Fact]
    public async Task GetClassDetails_WhenSeveralMatch_ReturnsAtMostEightChoices()
    {
        var t = Seed();
        var course = t.Courses.Single(c => c.Id == 10);
        for (var i = 0; i < 10; i++)
            t.Classes.Add(new Class
            {
                Id = 200 + i, Name = $"IELTS Tối 1{i}", CourseId = 10, Course = course, Status = ClassStatus.Upcoming,
                StartDate = new DateOnly(2026, 12, 10 + i)
            });

        var result = await RunAsync(t, """{"nameQuery":"ielts toi"}""");

        Assert.True(result.GetProperty("found").GetBoolean());
        Assert.True(result.GetProperty("needsChoice").GetBoolean());
        Assert.Equal(12, result.GetProperty("totalMatches").GetInt32());
        var matches = result.GetProperty("matches");
        Assert.Equal(8, matches.GetArrayLength());
        Assert.Equal(100, matches[0].GetProperty("classId").GetInt64());
        Assert.False(result.TryGetProperty("class", out _));
    }

    [Theory]
    [InlineData("python")]
    [InlineData("lớp")]
    [InlineData("class")]
    public async Task GetClassDetails_WhenNothingMatches_ReturnsNotFound(string query)
    {
        var t = Seed();

        var result = await RunAsync(t, JsonSerializer.Serialize(new { nameQuery = query }));

        Assert.False(result.GetProperty("found").GetBoolean());
    }

    [Fact]
    public async Task GetClassDetails_ByUnknownId_ReturnsNotFound()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"classId":999}""");

        Assert.False(result.GetProperty("found").GetBoolean());
    }

    [Fact]
    public async Task GetClassDetails_WithoutArguments_ReturnsError()
    {
        var t = Seed();

        var result = await RunAsync(t, "{}");

        Assert.True(result.TryGetProperty("error", out _));
    }

    [Fact]
    public async Task GetClassDetails_ListsTheNextThreeSessionsAndNamesTheSubstitute()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"classId":100}""");

        var next = result.GetProperty("class").GetProperty("nextSessions");
        Assert.Equal(3, next.GetArrayLength());
        Assert.Equal("2026-12-07", next[0].GetProperty("date").GetString());
        Assert.Equal("2026-12-08", next[1].GetProperty("date").GetString());
        Assert.Equal("2026-12-14", next[2].GetProperty("date").GetString());
        Assert.Equal(JsonValueKind.Null, next[0].GetProperty("substituteMentorName").ValueKind);
        Assert.Equal("Trần Văn Minh", next[1].GetProperty("substituteMentorName").GetString());
    }

    [Fact]
    public async Task GetClassDetails_ClassWithoutMentorDatesOrSlots_ReturnsEmptyFields()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"classId":101}""");

        var cls = result.GetProperty("class");
        Assert.Equal(JsonValueKind.Null, cls.GetProperty("mentorName").ValueKind);
        Assert.False(cls.GetProperty("mentorActive").GetBoolean());
        Assert.Equal(0, cls.GetProperty("weeklySlots").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, cls.GetProperty("startDate").ValueKind);
        Assert.Equal(0, cls.GetProperty("nextSessions").GetArrayLength());
        Assert.Equal("NotScheduled", cls.GetProperty("periodProgress").GetString());
    }

    [Fact]
    public async Task GetClassDetails_NeverSendsContactStudentOrSessionPrivateData()
    {
        var t = Seed();

        var raw = (await RunAsync(t, """{"classId":100}""")).GetRawText();

        foreach (var secret in new[]
                 {
                     "lan@helix.edu", "0901234567", "Student Secret", "Unit secret", "note secret", "meet.example", "rec.example"
                 })
            Assert.DoesNotContain(secret, raw);
    }

    [Fact]
    public async Task GetClassDetails_LeavesTheDraftUntouched()
    {
        var t = Seed();
        var draft = ClassAssistantDraft.Empty with { CourseId = 10, Name = "Lớp mới" };
        var session = NewSession(t, draft);

        await RunAsync(t, """{"classId":100}""", session);

        Assert.Same(draft, session.State.CurrentDraft);
        Assert.Null(session.State.LatestEvaluation);
    }
}
