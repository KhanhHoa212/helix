using System.Globalization;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Agent;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using DomainProgram = Helix.Domain.Entities.Program;

namespace Helix.UnitTests.Features.ClassAssistant;

public sealed class AssistantMentorScheduleTests
{
    private sealed class FixedClock : IDateTimeService
    {
        // 09:00 on Thursday 2026-12-03 in Vietnam.
        public DateTime UtcNow => new(2026, 12, 3, 2, 0, 0, DateTimeKind.Utc);
    }

    private static readonly TimetableSlot[] Slots =
    [
        new(1, new TimeOnly(7, 30), new TimeOnly(9, 30)),
        new(2, new TimeOnly(13, 30), new TimeOnly(15, 30)),
        new(3, new TimeOnly(19, 0), new TimeOnly(21, 0))
    ];

    private static JsonElement Args(string json) => JsonDocument.Parse(json).RootElement;

    private static AssistantToolSession NewSession(
        AssistantTestContext t, ClassAssistantDraft? draft = null, bool configured = true) =>
        new(t.Db, new FixedClock(), draft ?? ClassAssistantDraft.Empty, "vi",
            new AssistantCatalog(t.Db, [], [], new AssistantTimetable(Slots, configured)));

    private static Class NewClass(
        long id, string name, long? mentorId, User? mentor, ClassStatus status, Course course,
        DateOnly? start, DateOnly? end, params ClassScheduleSlot[]? slots) => new()
    {
        Id = id, Name = name, CourseId = course.Id, Course = course, Status = status,
        MentorId = mentorId, Mentor = mentor, StartDate = start, EndDate = end,
        ScheduleSlots = slots is { Length: > 0 } ? slots.ToList() : null
    };

    private static Session NewSessionRow(
        long id, Class cls, long mentorId, string date, string start, string end, SessionStatus status)
    {
        var session = new Session
        {
            Id = id, ClassId = cls.Id, Class = cls, MentorId = mentorId,
            SessionDate = DateOnly.Parse(date), StartTime = TimeOnly.Parse(start), EndTime = TimeOnly.Parse(end),
            Status = status
        };
        cls.Sessions.Add(session);
        return session;
    }

    private static ClassScheduleSlot Weekly(DayOfWeek day, string start, string end) =>
        new(day, TimeOnly.Parse(start), TimeOnly.Parse(end));

    private static AssistantTestContext Seed()
    {
        var t = new AssistantTestContext();
        var hope = new DomainProgram { Id = 20, Name = "Hope 2027", Status = ProgramStatus.Active };
        var draftProgram = new DomainProgram { Id = 21, Name = "Hope Draft", Status = ProgramStatus.Draft };
        t.Programs.AddRange([hope, draftProgram]);
        var c = new Course { Id = 10, Name = "IELTS Foundation", ProgramId = 20, Program = hope, Status = CourseStatus.Active };
        var cd = new Course { Id = 11, Name = "Giao tiếp", ProgramId = 21, Program = draftProgram, Status = CourseStatus.Active };
        t.Courses.AddRange([c, cd]);

        var lan = t.AddMentor(7, "Nguyễn Thị Lan");
        lan.Email = "lan@helix.edu";
        lan.Phone = "0901234567";
        var minh = t.AddMentor(8, "Trần Văn Minh");
        var khoa = t.AddMentor(10, "Phạm Văn Khoa");
        khoa.Status = UserStatus.Inactive;

        var a = NewClass(100, "IELTS Tối 01", 7, lan, ClassStatus.InProgress, c,
            new DateOnly(2026, 11, 2), new DateOnly(2027, 1, 29),
            Weekly(DayOfWeek.Wednesday, "19:00", "21:00"), Weekly(DayOfWeek.Monday, "19:00", "21:00"));
        var b = NewClass(101, "IELTS Chiều 03", 7, lan, ClassStatus.InProgress, c,
            new DateOnly(2026, 11, 1), new DateOnly(2026, 12, 20), Weekly(DayOfWeek.Thursday, "13:30", "15:30"));
        var d = NewClass(102, "Giao tiếp Draft", 7, lan, ClassStatus.Upcoming, cd,
            new DateOnly(2026, 12, 1), new DateOnly(2027, 2, 28), Weekly(DayOfWeek.Friday, "19:00", "21:00"));
        var e = NewClass(103, "Lớp Chủ nhật", 7, lan, ClassStatus.Upcoming, c,
            new DateOnly(2027, 1, 25), new DateOnly(2027, 1, 30), Weekly(DayOfWeek.Sunday, "07:30", "09:30"));
        var n = NewClass(104, "Lớp chưa xếp lịch", 7, lan, ClassStatus.Upcoming, c, null, null);
        var m = NewClass(105, "TOEIC 02", 8, minh, ClassStatus.InProgress, c,
            new DateOnly(2026, 11, 1), new DateOnly(2027, 1, 31), Weekly(DayOfWeek.Friday, "13:30", "15:30"));
        t.Classes.AddRange([a, b, d, e, n, m]);

        t.Sessions.Add(NewSessionRow(1, m, 7, "2026-12-04", "13:30", "15:30", SessionStatus.Upcoming));
        t.Sessions.Add(NewSessionRow(2, d, 7, "2026-12-05", "13:30", "15:30", SessionStatus.Upcoming));
        t.Sessions.Add(NewSessionRow(3, a, 7, "2026-12-06", "19:00", "21:00", SessionStatus.Cancelled));
        t.Sessions.Add(NewSessionRow(4, a, 7, "2026-12-08", "18:15", "19:45", SessionStatus.Upcoming));
        return t;
    }

    private static async Task<JsonElement> RunAsync(
        AssistantTestContext t, string json, AssistantToolSession? session = null) =>
        await (session ?? NewSession(t)).ExecuteAsync("get_mentor_schedule", Args(json), default);

    private static string Json(object value) => JsonSerializer.Serialize(value);

    private static JsonElement Cell(JsonElement byDateRow, string list, string start)
    {
        foreach (var slot in byDateRow.GetProperty(list).EnumerateArray())
            if (slot.GetProperty("start").GetString() == start) return slot;
        return default;
    }

    private static List<string> Names(JsonElement cell, string property = "classNames") =>
        cell.GetProperty(property).EnumerateArray().Select(x => x.GetString()!).ToList();

    private static JsonElement DateRow(JsonElement result, string date) =>
        result.GetProperty("free").GetProperty("byDate").EnumerateArray()
            .Single(r => r.GetProperty("date").GetString() == date);

    private static JsonElement WeekdayCell(JsonElement result, string day, string start) =>
        result.GetProperty("free").GetProperty("byWeekday").EnumerateArray()
            .Single(r => r.GetProperty("day").GetString() == day)
            .GetProperty("slots").EnumerateArray()
            .Single(s => s.GetProperty("start").GetString() == start);

    [Fact]
    public async Task GetMentorSchedule_FindsTheMentorByNameWithFormOfAddress()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"nameQuery":"cô Lan"}""");

        Assert.True(result.GetProperty("found").GetBoolean());
        var mentor = result.GetProperty("mentor");
        Assert.Equal(7, mentor.GetProperty("mentorId").GetInt64());
        Assert.Equal("Nguyễn Thị Lan", mentor.GetProperty("fullName").GetString());
    }

    [Fact]
    public async Task GetMentorSchedule_WhenTheNameIsAmbiguous_ReturnsChoices()
    {
        var t = Seed();
        t.AddMentor(9, "Lê Thị Lan");

        var result = await RunAsync(t, """{"nameQuery":"Lan"}""");

        Assert.True(result.GetProperty("found").GetBoolean());
        Assert.True(result.GetProperty("needsChoice").GetBoolean());
        Assert.Equal(2, result.GetProperty("totalMatches").GetInt32());
        var matches = result.GetProperty("matches");
        Assert.Equal(2, matches.GetArrayLength());
        Assert.Equal("Lê Thị Lan", matches[0].GetProperty("fullName").GetString());
        Assert.Equal(9, matches[0].GetProperty("mentorId").GetInt64());
        Assert.Equal(0, matches[0].GetProperty("activeClassCount").GetInt32());
        Assert.Equal(3, matches[1].GetProperty("activeClassCount").GetInt32());
        Assert.False(result.TryGetProperty("free", out _));
    }

    [Fact]
    public async Task GetMentorSchedule_WhenTheFullNameIsTyped_PicksThatMentor()
    {
        var t = Seed();
        t.AddMentor(11, "Nguyễn Thị Lan Phương");

        var result = await RunAsync(t, """{"nameQuery":"cô Nguyễn Thị Lan"}""");

        Assert.Equal(7, result.GetProperty("mentor").GetProperty("mentorId").GetInt64());
        Assert.False(result.TryGetProperty("needsChoice", out _));
    }

    [Theory]
    [InlineData("""{"nameQuery":"Khoa"}""")]
    [InlineData("""{"mentorId":10}""")]
    public async Task GetMentorSchedule_InactiveMentor_IsNotFound(string json)
    {
        var t = Seed();

        var result = await RunAsync(t, json);

        Assert.False(result.GetProperty("found").GetBoolean());
    }

    [Fact]
    public async Task GetMentorSchedule_WithoutDates_CoversTodayAndTheNextSixDays()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""");

        var period = result.GetProperty("period");
        Assert.Equal("2026-12-03", period.GetProperty("startDate").GetString());
        Assert.Equal("2026-12-09", period.GetProperty("endDate").GetString());
        Assert.False(period.GetProperty("rangeClamped").GetBoolean());
        Assert.Equal(7, result.GetProperty("free").GetProperty("byDate").GetArrayLength());
    }

    [Fact]
    public async Task GetMentorSchedule_StartInThePast_StartsToday()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-11-20","endDate":"2026-12-05"}""");

        var period = result.GetProperty("period");
        Assert.Equal("2026-12-03", period.GetProperty("startDate").GetString());
        Assert.True(period.GetProperty("startMovedToToday").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(period.GetProperty("note").GetString()));
        Assert.Equal(3, result.GetProperty("free").GetProperty("byDate").GetArrayLength());
    }

    [Fact]
    public async Task GetMentorSchedule_StartTodayOrLater_DoesNotFlagAMovedStart()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-12-03","endDate":"2026-12-05"}""");

        var period = result.GetProperty("period");
        Assert.False(period.GetProperty("startMovedToToday").GetBoolean());
        Assert.Equal(JsonValueKind.Null, period.GetProperty("note").ValueKind);
    }

    [Fact]
    public async Task GetMentorSchedule_PeriodLongerThan184Days_IsCapped()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-12-03","endDate":"2027-12-31"}""");

        var period = result.GetProperty("period");
        Assert.Equal("2027-06-04", period.GetProperty("endDate").GetString());
        Assert.True(period.GetProperty("rangeClamped").GetBoolean());
    }

    [Fact]
    public async Task GetMentorSchedule_PeriodInThePast_ReturnsError()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-11-01","endDate":"2026-11-30"}""");

        Assert.True(result.TryGetProperty("error", out _));
        Assert.False(result.TryGetProperty("free", out _));
    }

    [Fact]
    public async Task GetMentorSchedule_EndBeforeStart_ReturnsError()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-12-10","endDate":"2026-12-05"}""");

        Assert.True(result.TryGetProperty("error", out _));
    }

    [Theory]
    [InlineData("2026-02-30")]
    [InlineData("30/12/2026")]
    [InlineData("2026-12-3")]
    public async Task GetMentorSchedule_MalformedDate_ReturnsError(string startDate)
    {
        var t = Seed();

        var result = await RunAsync(t, Json(new { mentorId = 7, startDate }));

        Assert.Contains("yyyy-MM-dd", result.GetProperty("error").GetString());
        Assert.False(result.TryGetProperty("free", out _));
    }

    [Fact]
    public async Task GetMentorSchedule_ListsRunningClassesWithTheirReservationFlag()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""");

        var classes = result.GetProperty("classes").EnumerateArray().ToList();
        Assert.Equal(5, classes.Count);
        JsonElement Of(string name) => classes.Single(x => x.GetProperty("name").GetString() == name);
        foreach (var name in new[] { "IELTS Tối 01", "IELTS Chiều 03", "Lớp Chủ nhật" })
        {
            Assert.True(Of(name).GetProperty("reservesTime").GetBoolean());
            Assert.Equal(JsonValueKind.Null, Of(name).GetProperty("note").ValueKind);
        }
        foreach (var name in new[] { "Giao tiếp Draft", "Lớp chưa xếp lịch" })
        {
            Assert.False(Of(name).GetProperty("reservesTime").GetBoolean());
            Assert.False(string.IsNullOrWhiteSpace(Of(name).GetProperty("note").GetString()));
        }
        Assert.Equal(0, Of("Lớp chưa xếp lịch").GetProperty("weeklySlots").GetArrayLength());
        Assert.DoesNotContain(classes, x => x.GetProperty("name").GetString() == "TOEIC 02");
        var first = Of("IELTS Tối 01");
        Assert.Equal(100, first.GetProperty("classId").GetInt64());
        Assert.Equal("IELTS Foundation", first.GetProperty("courseName").GetString());
        Assert.Equal("Hope 2027", first.GetProperty("programName").GetString());
        Assert.Equal("InProgress", first.GetProperty("status").GetString());
        Assert.Equal("Monday", first.GetProperty("weeklySlots")[0].GetProperty("day").GetString());
    }

    [Fact]
    public async Task GetMentorSchedule_SortsWeeklyTeachingFromMondayToSunday()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""");

        var rows = result.GetProperty("weeklyTeaching").EnumerateArray().ToList();
        Assert.Equal(
            ["Monday", "Wednesday", "Thursday", "Friday", "Sunday"],
            rows.Select(r => r.GetProperty("day").GetString()).ToList());
        Assert.False(rows[3].GetProperty("reservesTime").GetBoolean());
        Assert.True(rows[0].GetProperty("reservesTime").GetBoolean());
    }

    [Fact]
    public async Task GetMentorSchedule_ShortPeriod_MatchesTheExpectedGrid()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""");

        Assert.Equal("school_timetable", result.GetProperty("slotSource").GetString());
        // (date, 07:30, 13:30, 19:00): null = free, text = busy with that class, "-" = left out.
        var grid = new (string Date, string? Morning, string? Afternoon, string? Evening)[]
        {
            ("2026-12-03", "-", "IELTS Chiều 03", null),
            ("2026-12-04", null, "TOEIC 02", null),
            ("2026-12-05", null, "Giao tiếp Draft", null),
            ("2026-12-06", null, null, null),
            ("2026-12-07", null, null, "IELTS Tối 01"),
            ("2026-12-08", null, null, "IELTS Tối 01"),
            ("2026-12-09", null, null, "IELTS Tối 01")
        };
        foreach (var (date, morning, afternoon, evening) in grid)
        {
            var row = DateRow(result, date);
            foreach (var (start, expected) in new[] { ("07:30", morning), ("13:30", afternoon), ("19:00", evening) })
            {
                var free = Cell(row, "freeSlots", start);
                var busy = Cell(row, "busySlots", start);
                if (expected == "-")
                {
                    Assert.Equal(JsonValueKind.Undefined, free.ValueKind);
                    Assert.Equal(JsonValueKind.Undefined, busy.ValueKind);
                }
                else if (expected is null)
                {
                    Assert.NotEqual(JsonValueKind.Undefined, free.ValueKind);
                    Assert.Equal(JsonValueKind.Undefined, busy.ValueKind);
                }
                else
                {
                    Assert.Equal(JsonValueKind.Undefined, free.ValueKind);
                    Assert.Equal([expected], Names(busy));
                }
            }
        }

        var sessions = DateRow(result, "2026-12-04").GetProperty("sessions");
        Assert.Equal(1, sessions.GetArrayLength());
        Assert.Equal("TOEIC 02", sessions[0].GetProperty("className").GetString());
        Assert.Equal("13:30", sessions[0].GetProperty("start").GetString());
        Assert.Equal("Friday", DateRow(result, "2026-12-04").GetProperty("day").GetString());

        var substitutes = result.GetProperty("substituteSessions");
        Assert.Equal(1, substitutes.GetArrayLength());
        Assert.Equal("2026-12-04", substitutes[0].GetProperty("date").GetString());
        Assert.Equal("13:30", substitutes[0].GetProperty("start").GetString());
        Assert.Equal("15:30", substitutes[0].GetProperty("end").GetString());
        Assert.Equal("TOEIC 02", substitutes[0].GetProperty("className").GetString());
    }

    [Fact]
    public async Task GetMentorSchedule_Today_LeavesOutSlotsThatAlreadyStarted()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""");

        var today = DateRow(result, "2026-12-03");
        var starts = today.GetProperty("freeSlots").EnumerateArray()
            .Concat(today.GetProperty("busySlots").EnumerateArray())
            .Select(s => s.GetProperty("start").GetString()).ToList();
        Assert.DoesNotContain("07:30", starts);
        Assert.Contains("13:30", starts);
        Assert.Contains("19:00", starts);
    }

    [Fact]
    public async Task GetMentorSchedule_LongPeriod_ReportsFreeBusyAndPartly()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7,"startDate":"2026-12-03","endDate":"2027-01-31"}""");

        var monday = WeekdayCell(result, "Monday", "19:00");
        Assert.Equal("busy", monday.GetProperty("status").GetString());
        Assert.Equal(8, monday.GetProperty("busyDateCount").GetInt32());
        Assert.Equal(8, monday.GetProperty("dateCount").GetInt32());
        Assert.Equal(["IELTS Tối 01"], Names(monday));

        var thursday = WeekdayCell(result, "Thursday", "13:30");
        Assert.Equal("partly", thursday.GetProperty("status").GetString());
        Assert.Equal(3, thursday.GetProperty("busyDateCount").GetInt32());
        Assert.Equal(9, thursday.GetProperty("dateCount").GetInt32());
        Assert.Equal(["2026-12-03", "2026-12-10", "2026-12-17"], Names(thursday, "busyDates"));
        Assert.Equal(["IELTS Chiều 03"], Names(thursday));

        var saturday = WeekdayCell(result, "Saturday", "07:30");
        Assert.Equal("free", saturday.GetProperty("status").GetString());
        Assert.Equal(0, saturday.GetProperty("busyDateCount").GetInt32());
        Assert.Empty(Names(saturday));

        var sunday = WeekdayCell(result, "Sunday", "07:30");
        Assert.Equal("partly", sunday.GetProperty("status").GetString());
        Assert.Equal(0, sunday.GetProperty("busyDateCount").GetInt32());
        Assert.Equal(9, sunday.GetProperty("dateCount").GetInt32());
        Assert.Equal(["Lớp Chủ nhật"], Names(sunday));

        var friday = WeekdayCell(result, "Friday", "19:00");
        Assert.Equal("free", friday.GetProperty("status").GetString());
        Assert.Empty(Names(friday));
    }

    [Fact]
    public async Task GetMentorSchedule_SevenDaysByDate_EightDaysByWeekday()
    {
        var t = Seed();

        var seven = await RunAsync(t, """{"mentorId":7,"endDate":"2026-12-09"}""");
        var eight = await RunAsync(t, """{"mentorId":7,"endDate":"2026-12-10"}""");

        Assert.True(seven.GetProperty("free").TryGetProperty("byDate", out _));
        Assert.False(seven.GetProperty("free").TryGetProperty("byWeekday", out _));
        Assert.True(eight.GetProperty("free").TryGetProperty("byWeekday", out _));
        Assert.False(eight.GetProperty("free").TryGetProperty("byDate", out _));
    }

    [Fact]
    public async Task GetMentorSchedule_TimetableNotConfigured_UsesSuggestedSlots()
    {
        var t = Seed();

        var result = await RunAsync(t, """{"mentorId":7}""", NewSession(t, configured: false));

        Assert.Equal("suggested_slots", result.GetProperty("slotSource").GetString());
        var freeStarts = DateRow(result, "2026-12-04").GetProperty("freeSlots").EnumerateArray()
            .Select(s => s.GetProperty("start").GetString()).ToList();
        Assert.Contains("07:30", freeStarts);
    }

    [Theory]
    [InlineData("""{"mentorId":7}""")]
    [InlineData("""{"mentorId":7,"startDate":"2026-12-03","endDate":"2027-01-31"}""")]
    public async Task GetMentorSchedule_EveryVerdictMatchesTheConflictChecker(string json)
    {
        var t = Seed();
        var today = new DateOnly(2026, 12, 3);
        var now = new TimeOnly(9, 0);
        var result = await RunAsync(t, json);
        var periodStart = DateOnly.Parse(result.GetProperty("period").GetProperty("startDate").GetString()!);
        var periodEnd = DateOnly.Parse(result.GetProperty("period").GetProperty("endDate").GetString()!);

        // The oracle is built from the seed, not from the code under test.
        var otherClasses = t.Classes
            .Where(c => c.MentorId == 7 && c.Status is ClassStatus.Upcoming or ClassStatus.InProgress).ToList();
        var otherSessions = t.Sessions
            .Where(s => s.MentorId == 7 && s.Status != SessionStatus.Cancelled
                && s.SessionDate >= periodStart && s.SessionDate <= periodEnd).ToList();
        Assert.Equal(5, otherClasses.Count);
        Assert.Equal(3, otherSessions.Count);

        Class Candidate(DateOnly from, DateOnly to, DayOfWeek day, TimeOnly start, TimeOnly end) => new()
        {
            Status = ClassStatus.Upcoming, StartDate = from, EndDate = to,
            ScheduleSlots = [new ClassScheduleSlot(day, start, end)],
            Sessions = ClassAssistantSchedule.PlannedSessions(from, to, [(day, start, end)]),
            Course = new Course { Status = CourseStatus.Active, Program = new DomainProgram { Status = ProgramStatus.Active } }
        };

        bool Busy(DateOnly date, TimeOnly start, TimeOnly end) =>
            MentorScheduleConflictChecker.FindReason(
                Candidate(date, date, date.DayOfWeek, start, end), otherClasses, otherSessions) is not null;

        var checkedCells = 0;
        var free = result.GetProperty("free");
        if (free.TryGetProperty("byDate", out var byDate))
        {
            foreach (var row in byDate.EnumerateArray())
            {
                var date = DateOnly.Parse(row.GetProperty("date").GetString()!);
                foreach (var slot in row.GetProperty("freeSlots").EnumerateArray())
                {
                    Assert.False(Busy(date, TimeOnly.Parse(slot.GetProperty("start").GetString()!),
                        TimeOnly.Parse(slot.GetProperty("end").GetString()!)));
                    checkedCells++;
                }
                foreach (var slot in row.GetProperty("busySlots").EnumerateArray())
                {
                    Assert.True(Busy(date, TimeOnly.Parse(slot.GetProperty("start").GetString()!),
                        TimeOnly.Parse(slot.GetProperty("end").GetString()!)));
                    checkedCells++;
                }
            }
        }
        else
        {
            foreach (var dayRow in free.GetProperty("byWeekday").EnumerateArray())
            {
                var day = Enum.Parse<DayOfWeek>(dayRow.GetProperty("day").GetString()!);
                foreach (var cell in dayRow.GetProperty("slots").EnumerateArray())
                {
                    var start = TimeOnly.Parse(cell.GetProperty("start").GetString()!);
                    var end = TimeOnly.Parse(cell.GetProperty("end").GetString()!);
                    var counted = Enumerable.Range(0, periodEnd.DayNumber - periodStart.DayNumber + 1)
                        .Select(i => periodStart.AddDays(i))
                        .Where(d => d.DayOfWeek == day && (d > today || start > now))
                        .ToList();
                    var busyCount = counted.Count(d => Busy(d, start, end));

                    Assert.Equal(counted.Count, cell.GetProperty("dateCount").GetInt32());
                    Assert.Equal(busyCount, cell.GetProperty("busyDateCount").GetInt32());
                    var status = cell.GetProperty("status").GetString();
                    Assert.Equal(busyCount == counted.Count, status == "busy");
                    if (status == "free")
                        Assert.Null(MentorScheduleConflictChecker.FindReason(
                            Candidate(counted[0], periodEnd, day, start, end), otherClasses, otherSessions));
                    checkedCells++;
                }
            }
        }

        Assert.True(checkedCells > 0);
    }

    [Fact]
    public async Task GetMentorSchedule_LeavesTheDraftUntouchedAndSendsNoContactData()
    {
        var t = Seed();
        var draft = ClassAssistantDraft.Empty with { CourseId = 10, Name = "Lớp mới" };
        var session = NewSession(t, draft);

        var raw = (await RunAsync(t, """{"mentorId":7}""", session)).GetRawText();

        Assert.Same(draft, session.State.CurrentDraft);
        Assert.Null(session.State.LatestEvaluation);
        Assert.DoesNotContain("lan@helix.edu", raw);
        Assert.DoesNotContain("0901234567", raw);
    }
}
