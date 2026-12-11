using System.Globalization;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Prompts;

/// <summary>
/// The single prompt the assistant sends. The model only fills a JSON form: it never writes the reply, never
/// sees a mentor's name, email or phone, and never sees the assistant's own earlier replies.
/// </summary>
public static class ClassAssistantPrompt
{
    public const string Version = "class-assistant-v4";

    /// <summary>Prompt version stamped on replies written by the conversational Gemini agent.</summary>
    public const string AgentVersion = "class-assistant-agent-v3";

    private static readonly JsonSerializerOptions SummaryJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };

    public static string Build(AssistantInterpretationRequest request)
    {
        var text = new StringBuilder();
        text.AppendLine("You fill a JSON form for a school's academic assistant, which creates programs, courses and classes.");
        text.AppendLine("Read the newest message from the coordinator and fill only the fields it mentions. Do not write a reply to the coordinator.");
        text.AppendLine("Never invent ids. Use null for every field the newest message does not mention.");
        text.AppendLine();
        text.AppendLine($"Today is {request.Today:yyyy-MM-dd} (Vietnam time). The interface language is {request.Language}.");
        text.AppendLine("Work out relative dates (\"next Monday\", \"in two weeks\", \"đầu tháng sau\") from today's date.");
        text.AppendLine();

        text.AppendLine("Open courses (courseId must be one of these ids, otherwise use courseText):");
        foreach (var course in request.Courses)
        {
            var period = course.ProgramStart.HasValue && course.ProgramEnd.HasValue
                ? $"{course.ProgramStart:yyyy-MM-dd} to {course.ProgramEnd:yyyy-MM-dd}"
                : "not set";
            text.AppendLine($"- courseId {course.Id.ToString(CultureInfo.InvariantCulture)}: {course.CourseName} | program: {course.ProgramName} | program period: {period}");
        }
        if (request.Courses.Count == 0) text.AppendLine("- (none)");
        text.AppendLine();

        text.AppendLine("Open programs (programId must be one of these ids, otherwise use programText):");
        foreach (var program in request.Programs ?? [])
            text.AppendLine($"- programId {program.Id.ToString(CultureInfo.InvariantCulture)}: {program.Name}");
        if (request.Programs is null or { Count: 0 }) text.AppendLine("- (none)");
        text.AppendLine();

        var slots = string.Join("; ", request.Timetable.Select(s => $"{s.StartTime:HH\\:mm}–{s.EndTime:HH\\:mm}"));
        if (request.TimetableConfigured)
            text.AppendLine($"Only these slots are valid for this school: {slots}. Copy the start and end times exactly as the coordinator typed them, even when they do not match a slot. Never round or move them; the server checks them against this list.");
        else
            text.AppendLine($"These slots are suggested for this school: {slots}. Other start and end times are also valid, so copy the times the coordinator gives.");
        text.AppendLine();

        text.AppendLine("Draft so far (JSON; \"mentor\" says only whether a mentor was chosen):");
        text.AppendLine(DraftSummary(request.Draft));
        text.AppendLine();

        var history = request.RecentMessages
            .Where(line => line.Role == AssistantMessageRole.User && !string.IsNullOrWhiteSpace(line.Text))
            .TakeLast(ClassAssistantLimits.RecentMessagesForAi).ToList();
        if (history.Count > 0)
        {
            text.AppendLine("Earlier messages from the coordinator, oldest first:");
            foreach (var line in history) text.AppendLine($"- {line.Text.Trim()}");
            text.AppendLine();
        }

        text.AppendLine("Newest message from the coordinator:");
        text.AppendLine(request.Message.Trim());
        text.AppendLine();

        text.AppendLine("Rules:");
        text.AppendLine("- intent: provide_info when the message gives or changes details of a program, a course or a class; inquiry when the coordinator asks what programs, courses, time slots or mentors exist, or asks what fields/steps are needed to create them; confirm when the coordinator agrees to create it (\"ok\", \"tạo đi\"), or answers \"yes\" to a question that starts with \"Do you want\" / \"Bạn có muốn\"; cancel when they want to start over, or answers \"no\" to that question; off_topic only when the message is not about creating a program, a course or a class.");
        text.AppendLine("- A question about one specific existing class (its details, mentor, sessions or students), or about one mentor's classes, teaching hours or free time, is off_topic here, unless the message answers the currentlyAsking field.");
        text.AppendLine("- inquiryTopic: when intent is inquiry, pick programs | courses | slots | mentors | requirements; also fill any filter fields mentioned (programId, programText, courseText, mentorText). Otherwise null.");
        text.AppendLine("- Program dates (programStartDate, programEndDate) are the period of the whole program. Class dates (startDate, endDate) are when one class runs. Keep the program dates and the class dates apart: \"program Hope 2027 from 1/1 to 30/6/2027\" fills programStartDate and programEndDate; \"class from 1/12 to 28/2\" fills startDate and endDate. CRITICAL: when \"currentlyAsking\" in Draft so far is \"programDates\" (or \"target\" is \"program\" and programStartDate/programEndDate are missing) and the coordinator answers with dates without mentioning a class (for example \"từ hôm nay đến cuối tháng 12\" or \"02/12/2026-02/1/2027\"), ALWAYS put those dates in programStartDate and programEndDate (leave startDate and endDate null). When \"currentlyAsking\" is \"classDates\", bare date ranges fill startDate and endDate.");
        text.AppendLine("- newCourseName: copy the full course name exactly as typed, including words like cơ bản/nâng cao/nhập môn when they are part of the name; courseLevelText also gets the level words (one word may appear in both fields). CRITICAL: when \"currentlyAsking\" is \"courseName\", copy ANY course name, code, or phrase the coordinator replies with (including short codes like \"ABCD\", \"AI PRO\", or \"tên khóa học là ABCD\") into newCourseName — never discard short or arbitrary names, and never put them into courseText or className.");
        text.AppendLine("- programId / programText: identify an existing program when named or chosen (or the program name when creating/filtering); never put a program name into courseText. CRITICAL: when \"currentlyAsking\" is \"programName\", copy ANY program name or code typed (such as \"Fa26\" or \"Hope 2028\") into programText. newCourseName is the name of a course they want to create. courseGoal, courseDescription, programDescription and hopeSchoolLink only when they say them.");
        text.AppendLine("- courseLevelText: copy exactly the words the coordinator used for the level (\"nhập môn\", \"cơ bản\", \"intermediate\"). Do not convert it and do not guess a level they did not say.");
        text.AppendLine("- Set target only when the coordinator clearly says they want to create or switch to a program, a course or a class (\"program\", \"course\", \"class\", or \"chọn khóa có sẵn\"). Otherwise use null. Never return off_topic when the message answers the currentlyAsking field or asks about the current issue/step.");
        text.AppendLine("- Vietnamese weekdays: \"thứ 2\" is Monday, \"thứ 3\" Tuesday, \"thứ 4\" Wednesday, \"thứ 5\" Thursday, \"thứ 6\" Friday, \"thứ 7\" Saturday, \"CN\" or \"chủ nhật\" Sunday.");
        text.AppendLine("- Lists of digits are weekdays: \"2 4 6\" = Monday, Wednesday, Friday and \"3 5 7\" = Tuesday, Thursday, Saturday.");
        text.AppendLine("- slots: one entry per weekday, each with its own start and end (24-hour HH:mm). \"19h-21h\" is 19:00 to 21:00, \"19h-20h30\" is 19:00 to 20:30. When only a part of the day is named, leave start and end null and set partOfDay to morning, afternoon or evening.");
        text.AppendLine("- Dates are yyyy-MM-dd. Send slots only when the newest message changes the weekly schedule; if existing slots are in Draft so far and the user adds or adjusts one day, include all kept slots plus the change.");
        text.AppendLine("- mentorText: copy the mentor name exactly as typed. mentorDeferred is true when the coordinator says to assign the mentor later. nameDeferred is true when they say to name the class later.");
        text.AppendLine("- className vs courseText: when the coordinator writes \"tạo lớp <X>\" / \"create class <X>\" without saying \"thuộc khóa\" or \"for course\" (for example \"tạo lớp AI cơ bản\"), set className to \"<X>\" and also set courseId (if exact) or courseText to \"<X>\" unless a course is already selected. When they write \"thuộc khóa <Y>\" / \"cho khóa <Y>\" / \"for course <Y>\" without naming the class, put \"<Y>\" in courseId/courseText and leave className null.");
        text.AppendLine("- capacity is a number of students.");
        return text.ToString();
    }

    private static string DraftSummary(ClassAssistantDraft draft) => JsonSerializer.Serialize(new
    {
        courseId = draft.CourseId,
        courseText = draft.CourseText,
        className = draft.NameIsTemplate ? null : draft.Name,
        nameDeferred = draft.NameDeferred,
        startDate = draft.StartDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        endDate = draft.EndDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        slots = draft.Slots?.Select(s => new
        {
            day = s.Day.ToString(),
            start = s.Start?.ToString("HH:mm", CultureInfo.InvariantCulture),
            end = s.End?.ToString("HH:mm", CultureInfo.InvariantCulture),
            partOfDay = s.PartOfDay?.ToString().ToLowerInvariant()
        }),
        mentor = draft.MentorDeferred ? "deferred" : draft.MentorId.HasValue || !string.IsNullOrWhiteSpace(draft.MentorText) ? "selected" : "none",
        capacity = draft.Capacity,
        target = draft.Target.ToString().ToLowerInvariant(),
        awaiting = draft.Awaiting?.ToString().ToLowerInvariant(),
        programId = draft.ProgramId,
        programText = draft.ProgramText,
        newProgramName = draft.NewProgramName,
        programStartDate = draft.ProgramStartDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        programEndDate = draft.ProgramEndDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        newCourseName = draft.NewCourseName,
        courseLevelText = draft.CourseLevelText,
        bundleToClass = draft.BundleToClass,
        creatingProgram = draft.CreatingProgram,
        creatingCourse = draft.CreatingCourse,
        currentlyAsking = AskingHint(draft)
    }, SummaryJson);

    /// <summary>Deterministic hint naming which field the assistant is currently awaiting, with zero PII.</summary>
    public static string AskingHint(ClassAssistantDraft draft)
    {
        if (draft.Awaiting is { } waiting)
            return $"continue_to_{waiting.ToString().ToLowerInvariant()}";
        if (draft.Target == DraftTarget.Program
            || (draft.CreatingProgram && (string.IsNullOrWhiteSpace(draft.NewProgramName) || !draft.ProgramStartDate.HasValue || !draft.ProgramEndDate.HasValue)))
        {
            if (string.IsNullOrWhiteSpace(draft.NewProgramName)) return "programName";
            if (!draft.ProgramStartDate.HasValue || !draft.ProgramEndDate.HasValue) return "programDates";
            if (!draft.BundleToClass) return "readyToConfirmProgram";
        }
        if (draft.Target == DraftTarget.Course
            || (draft.CreatingCourse && ((!draft.ProgramId.HasValue && !draft.CreatingProgram) || string.IsNullOrWhiteSpace(draft.NewCourseName) || !draft.CourseLevel.HasValue)))
        {
            if (!draft.ProgramId.HasValue && !draft.CreatingProgram) return "courseProgram";
            if (!draft.CourseLevel.HasValue && string.IsNullOrWhiteSpace(draft.NewCourseName)) return "courseLevelOrName";
            if (!draft.CourseLevel.HasValue) return "courseLevel";
            if (string.IsNullOrWhiteSpace(draft.NewCourseName)) return "courseName";
            if (!draft.BundleToClass) return "readyToConfirmCourse";
        }
        if (!draft.CourseId.HasValue && !draft.CreatingCourse) return "classCourse";
        if (draft.Slots is null || draft.Slots.Count == 0 || draft.Slots.Any(s => s.Start is null || s.End is null))
            return "classSchedule";
        if (!draft.StartDate.HasValue || !draft.EndDate.HasValue) return "classDates";
        if (!draft.MentorId.HasValue && !draft.MentorDeferred) return "classMentor";
        return "readyToConfirmClass";
    }

    public static object ResponseSchema { get; } = new
    {
        type = "OBJECT",
        properties = new
        {
            intent = new { type = "STRING", @enum = new[] { "provide_info", "inquiry", "confirm", "cancel", "off_topic" } },
            courseId = new { type = "INTEGER", nullable = true },
            courseText = new { type = "STRING", nullable = true },
            className = new { type = "STRING", nullable = true },
            nameDeferred = new { type = "BOOLEAN" },
            startDate = new { type = "STRING", nullable = true },
            endDate = new { type = "STRING", nullable = true },
            slots = new
            {
                type = "ARRAY",
                nullable = true,
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        day = new
                        {
                            type = "STRING",
                            @enum = new[] { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday" }
                        },
                        start = new { type = "STRING", nullable = true },
                        end = new { type = "STRING", nullable = true },
                        partOfDay = new { type = "STRING", nullable = true, @enum = new[] { "morning", "afternoon", "evening" } }
                    },
                    required = new[] { "day" },
                    propertyOrdering = new[] { "day", "start", "end", "partOfDay" }
                }
            },
            mentorText = new { type = "STRING", nullable = true },
            mentorDeferred = new { type = "BOOLEAN" },
            capacity = new { type = "INTEGER", nullable = true },
            target = new { type = "STRING", nullable = true, @enum = new[] { "program", "course", "class" } },
            programText = new { type = "STRING", nullable = true },
            programStartDate = new { type = "STRING", nullable = true },
            programEndDate = new { type = "STRING", nullable = true },
            programDescription = new { type = "STRING", nullable = true },
            hopeSchoolLink = new { type = "STRING", nullable = true },
            newCourseName = new { type = "STRING", nullable = true },
            courseLevelText = new { type = "STRING", nullable = true },
            courseGoal = new { type = "STRING", nullable = true },
            courseDescription = new { type = "STRING", nullable = true },
            programId = new { type = "INTEGER", nullable = true },
            inquiryTopic = new
            {
                type = "STRING",
                nullable = true,
                @enum = new[] { "programs", "courses", "slots", "mentors", "requirements" }
            }
        },
        required = new[] { "intent" },
        propertyOrdering = new[]
        {
            "intent", "courseId", "courseText", "className", "nameDeferred", "startDate", "endDate", "slots",
            "mentorText", "mentorDeferred", "capacity", "target", "programText", "programStartDate", "programEndDate",
            "programDescription", "hopeSchoolLink", "newCourseName", "courseLevelText", "courseGoal", "courseDescription",
            "programId", "inquiryTopic"
        }
    };

    /// <summary>
    /// Reads the model's answer one field at a time, so a bad value in one field never discards the others.
    /// Returns null for broken JSON or an intent that is not one of the four allowed.
    /// </summary>
    public static AssistantInterpretation? Parse(string json, IReadOnlyCollection<long> allowedCourseIds,
        IReadOnlyCollection<long>? allowedProgramIds = null)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            var intent = Text(root, "intent") switch
            {
                "provide_info" => (AssistantIntent?)AssistantIntent.ProvideInfo,
                "inquiry" => AssistantIntent.Inquiry,
                "confirm" => AssistantIntent.Confirm,
                "cancel" => AssistantIntent.Cancel,
                "off_topic" => AssistantIntent.OffTopic,
                _ => null
            };
            if (intent is null) return null;

            long? courseId = AllowedId(root, "courseId", allowedCourseIds);
            long? programId = allowedProgramIds is null ? null : AllowedId(root, "programId", allowedProgramIds);

            return new AssistantInterpretation(
                intent.Value, courseId, Text(root, "courseText"), Text(root, "className"), Flag(root, "nameDeferred"),
                Date(root, "startDate"), Date(root, "endDate"), Slots(root),
                Text(root, "mentorText"), Flag(root, "mentorDeferred"), Capacity(root),
                Target(root), Text(root, "programText"), Date(root, "programStartDate"), Date(root, "programEndDate"),
                Text(root, "programDescription"), Text(root, "hopeSchoolLink"), Text(root, "newCourseName"),
                Text(root, "courseLevelText"), Text(root, "courseGoal"), Text(root, "courseDescription"),
                programId, InquiryTopic(root));
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static long? AllowedId(JsonElement root, string name, IReadOnlyCollection<long> allowedIds) =>
        root.TryGetProperty(name, out var idElement)
        && idElement.ValueKind == JsonValueKind.Number && idElement.TryGetInt64(out var id)
        && allowedIds.Contains(id) ? id : null;

    private static AssistantInquiryTopic? InquiryTopic(JsonElement root) => Text(root, "inquiryTopic")?.ToLowerInvariant() switch
    {
        "programs" => AssistantInquiryTopic.Programs,
        "courses" => AssistantInquiryTopic.Courses,
        "slots" => AssistantInquiryTopic.Slots,
        "mentors" => AssistantInquiryTopic.Mentors,
        "requirements" => AssistantInquiryTopic.Requirements,
        _ => null
    };

    /// <summary>Only the three known words count; anything else leaves the step where it is.</summary>
    private static DraftTarget? Target(JsonElement root) => Text(root, "target")?.ToLowerInvariant() switch
    {
        "program" => DraftTarget.Program,
        "course" => DraftTarget.Course,
        "class" => DraftTarget.Class,
        _ => null
    };

    private static string? Text(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var element) && element.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(element.GetString()) ? element.GetString()!.Trim() : null;

    private static bool Flag(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var element) && element.ValueKind == JsonValueKind.True;

    private static DateOnly? Date(JsonElement parent, string name) =>
        DateOnly.TryParseExact(Text(parent, name), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date : null;

    private static TimeOnly? Time(JsonElement parent, string name) =>
        TimeOnly.TryParseExact(Text(parent, name), ["HH:mm", "H:mm", "HH:mm:ss"], CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var time) ? time : null;

    private static int? Capacity(JsonElement parent) =>
        parent.TryGetProperty("capacity", out var element) && element.ValueKind == JsonValueKind.Number
            && element.TryGetInt32(out var value) ? value : null;

    private static IReadOnlyList<DraftSlot>? Slots(JsonElement root)
    {
        if (!root.TryGetProperty("slots", out var array) || array.ValueKind != JsonValueKind.Array) return null;
        var slots = new List<DraftSlot>();
        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            if (!Enum.TryParse<DayOfWeek>(Text(item, "day"), true, out var day) || !Enum.IsDefined(day)) continue;
            PartOfDay? part = Text(item, "partOfDay")?.ToLowerInvariant() switch
            {
                "morning" => PartOfDay.Morning,
                "afternoon" => PartOfDay.Afternoon,
                "evening" => PartOfDay.Evening,
                _ => null
            };
            slots.Add(new DraftSlot(day, Time(item, "start"), Time(item, "end"), part));
        }
        // An empty list means the newest message did not mention the schedule.
        return slots.Count == 0 ? null : slots;
    }
}
