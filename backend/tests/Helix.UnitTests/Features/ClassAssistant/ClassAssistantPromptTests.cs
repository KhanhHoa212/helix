using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantPromptTests
{
    private static AssistantInterpretationRequest Request(
        ClassAssistantDraft? draft = null, bool timetableConfigured = true,
        IReadOnlyList<AssistantHistoryLine>? history = null, string message = "tao lop") => new(
        message, new DateOnly(2026, 11, 25), "vi", draft ?? ClassAssistantDraft.Empty,
        history ?? [],
        [new AssistantCourseOption(12, "IELTS B1", "Hope 2026", new DateOnly(2026, 9, 1), new DateOnly(2027, 12, 31))],
        [new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))],
        timetableConfigured);

    [Fact]
    public void Version_IsV4() => Assert.Equal("class-assistant-v4", ClassAssistantPrompt.Version);

    [Fact]
    public void Build_ClassifiesOneClassOrOneMentorScheduleAsOffTopic()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("about one mentor's classes, teaching hours or free time, is off_topic here", prompt);
    }

    [Fact]
    public void Build_TellsModelToKeepLevelWordsInCourseName()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("newCourseName: copy the full course name exactly as typed", prompt);
        Assert.Contains("including words like cơ bản/nâng cao/nhập môn when they are part of the name", prompt);
        Assert.Contains("courseLevelText also gets the level words", prompt);
    }

    [Fact]
    public void Parse_ReadsProgramAndCourseFields()
    {
        const string json = """
            {"intent":"provide_info","target":"program","programText":"Hope 2027","programStartDate":"2027-01-01",
             "programEndDate":"2027-06-30","programDescription":"About","hopeSchoolLink":"https://hope.example",
             "newCourseName":"AI Basics","courseLevelText":"nhập môn","courseGoal":"Speak","courseDescription":"Intro"}
            """;

        var result = ClassAssistantPrompt.Parse(json, [12L])!;

        Assert.Equal(DraftTarget.Program, result.Target);
        Assert.Equal("Hope 2027", result.ProgramText);
        Assert.Equal(new DateOnly(2027, 1, 1), result.ProgramStartDate);
        Assert.Equal(new DateOnly(2027, 6, 30), result.ProgramEndDate);
        Assert.Equal("About", result.ProgramDescription);
        Assert.Equal("https://hope.example", result.HopeSchoolLink);
        Assert.Equal("AI Basics", result.NewCourseName);
        Assert.Equal("nhập môn", result.CourseLevelText);
        Assert.Equal("Speak", result.CourseGoal);
        Assert.Equal("Intro", result.CourseDescription);
    }

    [Theory]
    [InlineData("course", DraftTarget.Course)]
    [InlineData("class", DraftTarget.Class)]
    [InlineData("program", DraftTarget.Program)]
    public void Parse_MapsEachTarget(string value, DraftTarget expected) =>
        Assert.Equal(expected, ClassAssistantPrompt.Parse($$"""{"intent":"provide_info","target":"{{value}}"}""", [12L])!.Target);

    [Theory]
    [InlineData("""{"intent":"provide_info","target":"school"}""")]
    [InlineData("""{"intent":"provide_info","target":null}""")]
    [InlineData("""{"intent":"provide_info"}""")]
    [InlineData("""{"intent":"provide_info","target":5}""")]
    public void Parse_WhenTargetUnknown_LeavesTargetNull(string json) =>
        Assert.Null(ClassAssistantPrompt.Parse(json, [12L])!.Target);

    [Fact]
    public void Parse_KeepsCourseLevelTextVerbatim()
    {
        var result = ClassAssistantPrompt.Parse("""{"intent":"provide_info","courseLevelText":"  cơ bản  "}""", [12L])!;

        Assert.Equal("cơ bản", result.CourseLevelText);
    }

    [Fact]
    public void Build_ListsOpenProgramsByIdAndNameOnly()
    {
        var request = Request() with
        {
            Programs = [new AssistantProgramOption(5, "Hope 2027", new DateTimeOffset(2026, 10, 3, 0, 0, 0, TimeSpan.Zero))]
        };

        var prompt = ClassAssistantPrompt.Build(request);

        Assert.Contains("programId 5: Hope 2027", prompt);
        Assert.DoesNotContain("2026-10-03", prompt);
        Assert.DoesNotContain("CreatedAt", prompt);
    }

    [Fact]
    public void Build_WhenNoProgramsGiven_SaysNone()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("Open programs", prompt);
        Assert.Contains("- (none)", prompt);
    }

    [Fact]
    public void Build_TellsModelToKeepProgramAndClassDatesApart()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("Keep the program dates and the class dates apart", prompt);
        Assert.Contains("programStartDate", prompt);
        Assert.Contains("class dates", prompt);
    }

    [Fact]
    public void Build_TellsModelToCopyLevelTextAndSetTargetOnlyWhenAsked()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("courseLevelText: copy", prompt);
        Assert.Contains("Do not convert it", prompt);
        Assert.Contains("Set target only when", prompt);
    }

    [Fact]
    public void Build_DraftSummaryIncludesTargetAndProgramCourseFields_ButNoMentorName()
    {
        var draft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course, Awaiting = DraftTarget.Class, ProgramText = "hope", NewProgramName = "Hope 2027",
            ProgramStartDate = new DateOnly(2027, 1, 1), ProgramEndDate = new DateOnly(2027, 6, 30),
            NewCourseName = "AI Basics", CourseLevelText = "co ban", MentorId = 42, MentorText = "co Lan",
            ProgramDescription = "SECRET-DESC", CourseGoal = "SECRET-GOAL", HopeSchoolLink = "https://secret.example"
        };

        var prompt = ClassAssistantPrompt.Build(Request(draft));

        Assert.Contains("\"target\":\"course\"", prompt);
        Assert.Contains("\"awaiting\":\"class\"", prompt);
        Assert.Contains("\"programText\":\"hope\"", prompt);
        Assert.Contains("\"newProgramName\":\"Hope 2027\"", prompt);
        Assert.Contains("\"programStartDate\":\"2027-01-01\"", prompt);
        Assert.Contains("\"programEndDate\":\"2027-06-30\"", prompt);
        Assert.Contains("\"newCourseName\":\"AI Basics\"", prompt);
        Assert.Contains("\"courseLevelText\":\"co ban\"", prompt);
        Assert.Contains("\"mentor\":\"selected\"", prompt);
        Assert.DoesNotContain("Lan", prompt);
        Assert.DoesNotContain("SECRET", prompt);
    }

    [Fact]
    public void Build_TreatsProgramAndCourseRequestsAsOnTopic()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("off_topic only when the message is not about creating a program, a course or a class", prompt);
        Assert.DoesNotContain("class creation assistant", prompt);
        Assert.Contains("answers \"yes\" to a question that starts with", prompt);
    }

    [Fact]
    public void Build_IncludesIntentRulesForYesAndNoAnswers()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("confirm when the coordinator agrees to create it", prompt);
        Assert.Contains("cancel when they want to start over, or answers \"no\"", prompt);
    }

    [Fact]
    public void ResponseSchema_ListsTheNewFieldsAfterTheOldOnes()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(ClassAssistantPrompt.ResponseSchema);

        var ordering = json[json.IndexOf("propertyOrdering\":[\"intent", StringComparison.Ordinal)..];
        Assert.True(ordering.IndexOf("\"capacity\"", StringComparison.Ordinal) < ordering.IndexOf("\"target\"", StringComparison.Ordinal));
        foreach (var name in new[] { "target", "programText", "programStartDate", "programEndDate", "programDescription",
                     "hopeSchoolLink", "newCourseName", "courseLevelText", "courseGoal", "courseDescription" })
            Assert.Contains($"\"{name}\"", ordering);
        Assert.Contains("\"enum\":[\"program\",\"course\",\"class\"]", json);
    }

    [Fact]
    public void Build_IncludesTodayCoursesAndTimetable()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("2026-11-25", prompt);
        Assert.Contains("IELTS B1", prompt);
        Assert.Contains("Hope 2026", prompt);
        Assert.Contains("19:00–21:00", prompt);
    }

    [Fact]
    public void Build_DescribesMentorOnlyAsState()
    {
        var draft = ClassAssistantDraft.Empty with { MentorId = 42, MentorText = "cô Lan" };

        var prompt = ClassAssistantPrompt.Build(Request(draft));

        Assert.Contains("mentor", prompt);
        Assert.Contains("selected", prompt);
        Assert.DoesNotContain("Lan", prompt);
        Assert.DoesNotContain("42", prompt);
    }

    [Fact]
    public void Build_ExplainsVietnameseWeekdays()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.Contains("\"2 4 6\" = Monday, Wednesday, Friday", prompt);
        Assert.Contains("\"3 5 7\" = Tuesday, Thursday, Saturday", prompt);
    }

    [Fact]
    public void Build_WhenTimetableNotConfigured_SaysSlotsAreSuggestions()
    {
        var prompt = ClassAssistantPrompt.Build(Request(timetableConfigured: false));

        Assert.Contains("suggested", prompt);
        Assert.DoesNotContain("Only these slots", prompt);
    }

    [Fact]
    public void Build_WhenTimetableConfigured_RestrictsToConfiguredSlots() =>
        Assert.Contains("Only these slots", ClassAssistantPrompt.Build(Request()));

    [Fact]
    public void Build_WhenTimetableConfigured_TellsModelToCopyTimesExactly()
    {
        var prompt = ClassAssistantPrompt.Build(Request());

        Assert.DoesNotContain("closest", prompt);
        Assert.Contains("exactly", prompt);
        Assert.Contains("Only these slots are valid for this school", prompt);
        Assert.Contains("\"19h-20h30\" is 19:00 to 20:30", prompt);
    }

    [Fact]
    public void Build_SendsAtMostSixCoordinatorMessagesAndNoAssistantReplies()
    {
        var history = Enumerable.Range(1, 8).Select(i => new AssistantHistoryLine(AssistantMessageRole.User, $"user-line-{i}"))
            .Append(new AssistantHistoryLine(AssistantMessageRole.Assistant, "assistant-reply-secret")).ToList();

        var prompt = ClassAssistantPrompt.Build(Request(history: history));

        Assert.DoesNotContain("assistant-reply-secret", prompt);
        Assert.DoesNotContain("user-line-2", prompt);
        Assert.Contains("user-line-3", prompt);
        Assert.Contains("user-line-8", prompt);
    }

    private const string ValidJson = """
        {"intent":"provide_info","courseId":12,"courseText":null,"className":"Lớp AI","nameDeferred":false,
         "startDate":"2026-12-01","endDate":"2027-02-28",
         "slots":[{"day":"Monday","start":"19:00","end":"21:00","partOfDay":null},
                  {"day":"Wednesday","start":null,"end":null,"partOfDay":"evening"}],
         "mentorText":"cô Lan","mentorDeferred":false,"capacity":25}
        """;

    [Fact]
    public void Parse_WithValidJson_MapsIntentSlotsAndDates()
    {
        var result = ClassAssistantPrompt.Parse(ValidJson, [12L])!;

        Assert.Equal(AssistantIntent.ProvideInfo, result.Intent);
        Assert.Equal(12, result.CourseId);
        Assert.Equal("Lớp AI", result.ClassName);
        Assert.Equal(new DateOnly(2026, 12, 1), result.StartDate);
        Assert.Equal(new DateOnly(2027, 2, 28), result.EndDate);
        Assert.Equal(2, result.Slots!.Count);
        Assert.Equal(new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null), result.Slots[0]);
        Assert.Equal(PartOfDay.Evening, result.Slots[1].PartOfDay);
        Assert.Equal("cô Lan", result.MentorText);
        Assert.Equal(25, result.Capacity);
    }

    [Fact]
    public void Parse_WithCourseIdOutsideAllowedList_DropsCourseId()
    {
        var json = """{"intent":"provide_info","courseId":99,"courseText":"ielts"}""";

        var result = ClassAssistantPrompt.Parse(json, [12L])!;

        Assert.Null(result.CourseId);
        Assert.Equal("ielts", result.CourseText);
    }

    [Fact]
    public void Parse_WithMalformedJson_ReturnsNull() =>
        Assert.Null(ClassAssistantPrompt.Parse("{not json", [12L]));

    [Fact]
    public void Parse_WithUnknownIntent_ReturnsNull() =>
        Assert.Null(ClassAssistantPrompt.Parse("""{"intent":"delete_everything"}""", [12L]));

    [Fact]
    public void Parse_WithCapacity99999_KeepsValueAndOtherFields()
    {
        var json = ValidJson.Replace("\"capacity\":25", "\"capacity\":99999");

        var result = ClassAssistantPrompt.Parse(json, [12L])!;

        Assert.Equal(99999, result.Capacity);
        Assert.Equal(12, result.CourseId);
        Assert.Equal(2, result.Slots!.Count);
        Assert.Equal(new DateOnly(2026, 12, 1), result.StartDate);
    }

    [Fact]
    public void Parse_WithNonNumericCapacity_DropsOnlyCapacity()
    {
        var json = ValidJson.Replace("\"capacity\":25", "\"capacity\":\"abc\"");

        var result = ClassAssistantPrompt.Parse(json, [12L])!;

        Assert.Null(result.Capacity);
        Assert.Equal(12, result.CourseId);
        Assert.Equal(new DateOnly(2027, 2, 28), result.EndDate);
    }

    [Fact]
    public void Parse_WithBadDateTimeOrDay_DropsOnlyThatField()
    {
        var json = """
            {"intent":"provide_info","startDate":"01/12/2026","endDate":"2027-02-28",
             "slots":[{"day":"Funday","start":"19:00","end":"21:00"},{"day":"Friday","start":"25:99","end":"21:00"}]}
            """;

        var result = ClassAssistantPrompt.Parse(json, [])!;

        Assert.Null(result.StartDate);
        Assert.Equal(new DateOnly(2027, 2, 28), result.EndDate);
        var slot = Assert.Single(result.Slots!);
        Assert.Equal(DayOfWeek.Friday, slot.Day);
        Assert.Null(slot.Start);
        Assert.Equal(new TimeOnly(21, 0), slot.End);
    }

    [Fact]
    public void Parse_WithEmptySlotsArray_TreatsScheduleAsNotMentioned()
    {
        var result = ClassAssistantPrompt.Parse("""{"intent":"confirm","slots":[]}""", [])!;

        Assert.Equal(AssistantIntent.Confirm, result.Intent);
        Assert.Null(result.Slots);
    }

    [Fact]
    public void ResponseSchema_ListsAllInterpretationFields()
    {
        var schema = System.Text.Json.JsonSerializer.Serialize(ClassAssistantPrompt.ResponseSchema);

        foreach (var field in new[] { "intent", "courseId", "courseText", "className", "nameDeferred", "startDate",
                     "endDate", "slots", "partOfDay", "mentorText", "mentorDeferred", "capacity" })
            Assert.Contains($"\"{field}\"", schema);
    }

    [Fact]
    public void Build_IncludesCurrentlyAskingHintForProgramDatesAndCourseName_WithoutMentorPii()
    {
        var programDatesDraft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Program,
            CreatingProgram = true,
            NewProgramName = "Fa26",
            MentorId = 42,
            MentorText = "cô Lan"
        };
        var programPrompt = ClassAssistantPrompt.Build(Request(programDatesDraft));
        Assert.Contains("\"currentlyAsking\":\"programDates\"", programPrompt);
        Assert.Contains("ALWAYS put those dates in programStartDate and programEndDate", programPrompt);
        Assert.DoesNotContain("Lan", programPrompt);

        var courseNameDraft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course,
            CreatingCourse = true,
            ProgramId = 1,
            CourseLevel = CourseLevel.Intermediate
        };
        var coursePrompt = ClassAssistantPrompt.Build(Request(courseNameDraft));
        Assert.Contains("\"currentlyAsking\":\"courseName\"", coursePrompt);
        Assert.Contains("short codes like \"ABCD\"", coursePrompt);
    }
}
