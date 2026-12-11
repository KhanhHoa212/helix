using System.Globalization;
using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Agent;

/// <summary>
/// Executes tool calls from the Gemini Function Calling agent against real DB lookups and the deterministic draft evaluators.
/// Changes are held inside <see cref="State"/> until the outer command handler saves <c>CurrentDraftJson</c>.
/// </summary>
public sealed class AssistantToolSession(
    IApplicationDbContext context,
    IDateTimeService clock,
    ClassAssistantDraft initialDraft,
    string language,
    AssistantCatalog catalog) : IAssistantToolSession
{
    private IReadOnlyList<AssistantCourseOption> openCourses => catalog.OpenCourses;
    private IReadOnlyList<AssistantProgramOption> openPrograms => catalog.OpenPrograms;
    private IReadOnlyList<TimetableSlot> timetable => catalog.Timetable.Slots;
    private bool timetableConfigured => catalog.Timetable.IsConfigured;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public AssistantAgentExecutionState State { get; private set; } =
        new(initialDraft, null, false, false);

    public async Task<JsonElement> ExecuteAsync(string toolName, JsonElement args, CancellationToken ct)
    {
        object payload = toolName switch
        {
            "get_school_catalog" => await GetSchoolCatalogAsync(args, ct),
            "check_mentor_availability" => await CheckMentorAvailabilityAsync(args, ct),
            "select_existing_program_or_course" => await SelectExistingAsync(args, ct),
            "configure_new_program_draft" => await ConfigureNewProgramAsync(args, ct),
            "configure_new_course_draft" => await ConfigureNewCourseAsync(args, ct),
            "configure_class_draft" => await ConfigureClassDraftAsync(args, ct),
            "manage_conversation_flow" => await ManageFlowAsync(args, ct),
            "get_class_details" => await AssistantClassLookup.RunAsync(context, clock.UtcNow, LongArg(args, "classId"), StringArg(args, "nameQuery"), ct),
            "get_mentor_schedule" => await AssistantMentorSchedule.RunAsync(context, catalog, clock.UtcNow, LongArg(args, "mentorId"), StringArg(args, "nameQuery"), StringArg(args, "startDate"), StringArg(args, "endDate"), ct),
            _ => new { error = $"Unknown tool '{toolName}'." }
        };

        return JsonSerializer.SerializeToElement(payload, JsonOptions);
    }

    private async Task<object> GetSchoolCatalogAsync(JsonElement args, CancellationToken ct)
    {
        var programQuery = StringArg(args, "programQuery");
        var courseQuery = StringArg(args, "courseQuery");
        var includeClassesCourseId = LongArg(args, "includeExistingClassesForCourseId");

        var coursesByProgram = openCourses.GroupBy(c => c.ProgramId)
            .ToDictionary(g => g.Key, g => g.Count());

        var programs = openPrograms
            .Where(p => string.IsNullOrWhiteSpace(programQuery) || AssistantText.MatchesQuery(p.Name, programQuery) || AssistantText.MatchScore(p.Name, programQuery) > 0)
            .Select(p => new
            {
                p.Id,
                p.Name,
                status = p.Status.ToString(),
                startDate = FormatIso(p.StartDate),
                endDate = FormatIso(p.EndDate),
                courseCount = coursesByProgram.GetValueOrDefault(p.Id, 0)
            })
            .ToList();

        var filteredCourses = openCourses.AsEnumerable();
        if (!string.IsNullOrWhiteSpace(programQuery))
            filteredCourses = filteredCourses.Where(c => AssistantText.MatchesQuery(c.ProgramName, programQuery) || AssistantText.MatchScore(c.ProgramName, programQuery) > 0);
        if (!string.IsNullOrWhiteSpace(courseQuery))
        {
            filteredCourses = filteredCourses
                .Select(c => (Course: c, Exact: AssistantText.MatchesQuery(c.CourseName, courseQuery), Score: AssistantText.MatchScore(c.CourseName, courseQuery)))
                .Where(x => x.Exact || x.Score > 0)
                .OrderByDescending(x => x.Exact)
                .ThenByDescending(x => x.Score)
                .Select(x => x.Course);
        }

        var matchedCourseList = filteredCourses.Take(20).ToList();
        var courseIds = matchedCourseList.Select(c => c.Id).ToList();
        var classCounts = context.Classes is null || courseIds.Count == 0
            ? new Dictionary<long, int>()
            : await context.Classes.AsNoTracking()
                .Where(c => courseIds.Contains(c.CourseId) && c.Status != ClassStatus.Archived)
                .GroupBy(c => c.CourseId)
                .Select(g => new { CourseId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.CourseId, x => x.Count, ct);

        var courses = matchedCourseList.Select(c => new
        {
            c.Id,
            name = c.CourseName,
            c.ProgramId,
            c.ProgramName,
            programStartDate = FormatIso(c.ProgramStart),
            programEndDate = FormatIso(c.ProgramEnd),
            existingClassCount = classCounts.GetValueOrDefault(c.Id, 0)
        }).ToList();

        object? existingClasses = null;
        var targetCourseId = includeClassesCourseId ?? (matchedCourseList.Count == 1 ? matchedCourseList[0].Id : (long?)null);
        if (targetCourseId.HasValue && context.Classes is not null)
        {
            var rows = await context.Classes.AsNoTracking()
                .Where(c => c.CourseId == targetCourseId.Value && c.Status != ClassStatus.Archived)
                .OrderByDescending(c => c.StartDate)
                .ThenBy(c => c.Id)
                .Take(12)
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    status = c.Status.ToString(),
                    startDate = c.StartDate,
                    endDate = c.EndDate,
                    c.SchedulePattern,
                    c.Capacity,
                    hasMentor = c.MentorId.HasValue
                })
                .ToListAsync(ct);

            existingClasses = rows.Select(r => new
            {
                r.Id,
                r.Name,
                r.status,
                startDate = FormatIso(r.startDate),
                endDate = FormatIso(r.endDate),
                scheduleSummary = r.SchedulePattern,
                r.Capacity,
                r.hasMentor
            }).ToList();
        }

        return new
        {
            openPrograms = programs,
            openCourses = courses,
            existingClasses,
            timetable = new
            {
                isConfigured = timetableConfigured,
                slots = timetable.Select(s => new
                {
                    s.Number,
                    start = $"{s.StartTime:HH\\:mm}",
                    end = $"{s.EndTime:HH\\:mm}"
                }).ToList()
            }
        };
    }

    private async Task<object> CheckMentorAvailabilityAsync(JsonElement args, CancellationToken ct)
    {
        if (context.Users is null)
            return new { scheduleChecked = false, mentors = Array.Empty<object>() };

        var query = StringArg(args, "nameQuery");
        var draft = State.CurrentDraft;
        var startDate = DateArg(args, "startDate") ?? draft.StartDate;
        var endDate = DateArg(args, "endDate") ?? draft.EndDate;
        var parsedSlots = SlotsArg(args) ?? draft.Slots;

        var mentors = await catalog.GetActiveMentorsAsync(ct);

        IEnumerable<ClassAssistantDraftEvaluator.MentorInfo> filtered = string.IsNullOrWhiteSpace(query)
            ? mentors
            : ClassAssistantDraftEvaluator.FindMentorsByText(mentors, query);

        var matched = filtered.ToList();
        // The workload of every active mentor is read once per turn (sessions: once per date range) by the catalog.
        var classesByMentor = await catalog.GetActiveClassesByMentorAsync(ct);

        var completeSlots = parsedSlots?
            .Where(s => Enum.IsDefined(s.Day) && s.Start.HasValue && s.End.HasValue && s.End > s.Start)
            .Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value))
            .ToList();

        var canCheckSchedule = startDate.HasValue && endDate.HasValue && endDate >= startDate
            && completeSlots is { Count: > 0 } && completeSlots.Count == parsedSlots!.Count;

        if (!canCheckSchedule)
        {
            var uncheckedList = matched
                .OrderBy(m => classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0)
                .ThenBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
                .Take(10)
                .Select(m => new
                {
                    mentorId = m.Id,
                    m.FullName,
                    activeClassCount = classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0,
                    isFree = (bool?)null,
                    note = "Schedule not checked yet because start/end dates or complete weekly slots are missing."
                }).ToList();
            return new { scheduleChecked = false, mentors = uncheckedList };
        }

        var candidate = new Class
        {
            Status = ClassStatus.Upcoming,
            StartDate = startDate!.Value,
            EndDate = endDate!.Value,
            ScheduleSlots = completeSlots!,
            Sessions = ClassAssistantSchedule.PlannedSessions(startDate.Value, endDate.Value,
                completeSlots!.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime))),
            Course = new Course { Status = CourseStatus.Active, Program = new Domain.Entities.Program { Status = ProgramStatus.Active } }
        };

        var sessionsByMentor = (await catalog.GetMentorWorkloadAsync(startDate.Value, endDate.Value, ct)).SessionsByMentor;

        var checkedList = matched
            .Select(m =>
            {
                var reason = MentorScheduleConflictChecker.FindReason(candidate,
                    classesByMentor.GetValueOrDefault(m.Id) ?? [],
                    sessionsByMentor.GetValueOrDefault(m.Id) ?? []);
                return new
                {
                    mentorId = m.Id,
                    m.FullName,
                    activeClassCount = classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0,
                    isFree = reason is null,
                    conflictReason = reason is null
                        ? null
                        : string.Equals(language, "en", StringComparison.OrdinalIgnoreCase)
                            ? "Has a clashing class or session in this time range."
                            : "Trùng lịch lớp hoặc buổi dạy trong khoảng thời gian này."
                };
            })
            .OrderByDescending(m => m.isFree)
            .ThenBy(m => m.activeClassCount)
            .ThenBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
            .Take(10)
            .ToList();

        return new { scheduleChecked = true, mentors = checkedList };
    }

    private async Task<object> SelectExistingAsync(JsonElement args, CancellationToken ct)
    {
        var draft = State.CurrentDraft;
        if (draft.Awaiting is not null)
            return new { error = "A yes/no follow-up question is waiting. Call manage_conversation_flow first." };

        var courseId = LongArg(args, "courseId");
        var programId = LongArg(args, "programId");
        var browseByProgram = BoolArg(args, "browseByProgram") ?? false;

        if (courseId.HasValue)
        {
            if (!openCourses.Any(c => c.Id == courseId.Value))
                return new { error = $"Course id {courseId.Value} was not found among open courses. Call get_school_catalog first." };
            draft = ClassAssistantSteps.UseExistingCourse(draft, courseId.Value);
        }
        else if (programId.HasValue)
        {
            if (!openPrograms.Any(p => p.Id == programId.Value))
                return new { error = $"Program id {programId.Value} was not found among open programs. Call get_school_catalog first." };
            draft = draft.CreatingCourse || draft.Target == DraftTarget.Course
                ? ClassAssistantSteps.UseExistingProgram(draft, programId.Value)
                : draft with
                {
                    ProgramId = programId.Value,
                    ProgramText = null,
                    CreatingProgram = false,
                    CourseId = null,
                    CourseText = null,
                    BrowsePrograms = false,
                    Target = DraftTarget.Class
                };
        }
        else if (browseByProgram)
        {
            draft = draft with
            {
                BrowsePrograms = true,
                CourseId = null,
                CourseText = null,
                ProgramId = null,
                ProgramText = null,
                BundleToClass = false,
                CreatingProgram = false,
                CreatingCourse = false,
                Target = DraftTarget.Class
            };
        }
        else
        {
            return new { error = "Specify courseId, programId, or browseByProgram=true." };
        }

        return await EvaluateAndStoreAsync(draft, ct);
    }

    private async Task<object> ConfigureNewProgramAsync(JsonElement args, CancellationToken ct)
    {
        var draft = State.CurrentDraft;
        if (draft.Awaiting is not null)
            return new { error = "A yes/no follow-up question is waiting. Call manage_conversation_flow first." };
        if (draft.ProgramCreated)
            return new { error = ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, language) };

        if (BoolArg(args, "cancelNewProgram") == true)
        {
            draft = ClassAssistantSteps.ReturnToCourseSelection(draft);
            return await EvaluateAndStoreAsync(draft, ct);
        }

        var name = StringArg(args, "name");
        if (!draft.CreatingProgram && draft.Target != DraftTarget.Program)
        {
            draft = ClassAssistantSteps.StartNewProgram(draft, name ?? draft.NewProgramName);
            // A pure standalone program request when no class context exists yet keeps BundleToClass = false
            // only if the caller passed standalone=true and draft had no class fields.
            if (BoolArg(args, "standaloneOnly") == true && !ClassAssistantSteps.HasHeldClassInfo(draft))
                draft = draft with { BundleToClass = false, CreatingProgram = false, CreatingCourse = false, Target = DraftTarget.Program };
        }
        else if (!string.IsNullOrWhiteSpace(name))
        {
            draft = draft with { NewProgramName = name.Trim(), ProgramId = null, ProgramText = null };
        }

        if (DateArg(args, "startDate") is { } start) draft = draft with { ProgramStartDate = start };
        if (DateArg(args, "endDate") is { } end) draft = draft with { ProgramEndDate = end };
        if (StringArg(args, "description") is { } desc) draft = draft with { ProgramDescription = desc.Trim() };
        if (StringArg(args, "hopeSchoolLink") is { } link) draft = draft with { HopeSchoolLink = link.Trim() };

        return await EvaluateAndStoreAsync(draft, ct);
    }

    private async Task<object> ConfigureNewCourseAsync(JsonElement args, CancellationToken ct)
    {
        var draft = State.CurrentDraft;
        if (draft.Awaiting is not null)
            return new { error = "A yes/no follow-up question is waiting. Call manage_conversation_flow first." };
        if (draft.CourseCreated)
            return new { error = ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Course, language) };

        if (BoolArg(args, "cancelNewCourse") == true)
        {
            draft = ClassAssistantSteps.ReturnToExistingCourses(draft);
            return await EvaluateAndStoreAsync(draft, ct);
        }

        var name = StringArg(args, "name");
        if (!draft.CreatingCourse && draft.Target != DraftTarget.Course)
        {
            draft = ClassAssistantSteps.StartNewCourse(draft, name ?? draft.NewCourseName);
            if (BoolArg(args, "standaloneOnly") == true && !ClassAssistantSteps.HasHeldClassInfo(draft))
                draft = draft with { BundleToClass = false, CreatingCourse = false, Target = DraftTarget.Course };
        }
        else if (!string.IsNullOrWhiteSpace(name))
        {
            draft = draft with { NewCourseName = name.Trim(), CourseId = null, CourseText = null };
        }

        if (LongArg(args, "existingProgramId") is { } progId)
        {
            if (!openPrograms.Any(p => p.Id == progId))
                return new { error = $"Program id {progId} was not found among open programs." };
            draft = ClassAssistantSteps.ClearProgramDraft(draft) with { ProgramId = progId, ProgramText = null };
        }

        if (StringArg(args, "level") is { } levelRaw)
        {
            var parsed = CourseLevelText.Parse(levelRaw);
            if (parsed is { } lvl)
                draft = draft with { CourseLevel = lvl, CourseLevelText = null };
            else if (Enum.TryParse<CourseLevel>(levelRaw, true, out var enumLevel))
                draft = draft with { CourseLevel = enumLevel, CourseLevelText = null };
            else
                draft = draft with { CourseLevel = null, CourseLevelText = levelRaw.Trim() };
        }

        if (StringArg(args, "goal") is { } goal) draft = draft with { CourseGoal = goal.Trim() };
        if (StringArg(args, "description") is { } desc) draft = draft with { CourseDescription = desc.Trim() };

        return await EvaluateAndStoreAsync(draft, ct);
    }

    private async Task<object> ConfigureClassDraftAsync(JsonElement args, CancellationToken ct)
    {
        var draft = State.CurrentDraft;
        if (draft.Awaiting is not null)
            return new { error = "A yes/no follow-up question is waiting. Call manage_conversation_flow first." };

        var before = draft;
        if (!draft.BundleToClass && draft.Target != DraftTarget.Class)
        {
            if (draft.Target == DraftTarget.Course && !draft.CourseCreated)
                draft = draft with { BundleToClass = true, CreatingCourse = true };
            else if (draft.Target == DraftTarget.Program && !draft.ProgramCreated)
                draft = draft with { BundleToClass = true, CreatingProgram = true, CreatingCourse = !draft.CourseId.HasValue };
        }

        if (BoolArg(args, "useAutoTemplateName") == true)
            draft = draft with { Name = null, NameIsTemplate = true, NameDeferred = false };
        else if (StringArg(args, "name") is { } className)
        {
            draft = draft with { Name = className.Trim(), NameIsTemplate = false, NameDeferred = false };
            if (!draft.CourseId.HasValue && !draft.CreatingCourse && string.IsNullOrWhiteSpace(draft.CourseText)
                && StringArg(args, "courseSearchQuery") is null)
                draft = draft with { CourseText = className.Trim() };
        }

        if (StringArg(args, "courseSearchQuery") is { } courseQuery)
            draft = draft with { CourseText = courseQuery.Trim(), CourseId = null, BrowsePrograms = false };

        if (DateArg(args, "startDate") is { } start) draft = draft with { StartDate = start };
        if (DateArg(args, "endDate") is { } end) draft = draft with { EndDate = end };
        if (SlotsArg(args) is { } slots) draft = draft with { Slots = slots };

        if (LongArg(args, "mentorId") is { } mentorId)
            draft = draft with { MentorId = mentorId, MentorText = null, MentorDeferred = false };
        else if (BoolArg(args, "mentorDeferred") == true)
            draft = draft with { MentorId = null, MentorText = null, MentorDeferred = true };
        else if (BoolArg(args, "clearMentor") == true)
            draft = draft with { MentorId = null, MentorText = null, MentorDeferred = false, MentorAsked = false };
        else if (StringArg(args, "mentorNameQuery") is { } mentorText)
            draft = draft with { MentorId = null, MentorDeferred = false, MentorText = mentorText.Trim() };

        if (IntArg(args, "capacity") is { } capacity)
            draft = draft with { Capacity = capacity };

        draft = ClassAssistantDraftMerger.ResetMentorAskIfScheduleChanged(before, draft);
        return await EvaluateAndStoreAsync(draft, ct);
    }

    private async Task<object> ManageFlowAsync(JsonElement args, CancellationToken ct)
    {
        var action = StringArg(args, "action");
        var draft = State.CurrentDraft;
        switch (action)
        {
            case "reset_all":
                draft = ClassAssistantDraft.Empty with { ProgramCreated = draft.ProgramCreated, CourseCreated = draft.CourseCreated };
                State = new AssistantAgentExecutionState(draft, null, false, true);
                return await EvaluateAndStoreAsync(draft, ct, preserveResetFlag: true);

            case "continue_next_step":
                if (draft.Awaiting is null)
                    return new { error = "There is no waiting yes/no transition step." };
                draft = ClassAssistantSteps.Continue(draft);
                return await EvaluateAndStoreAsync(draft, ct);

            case "finish_conversation":
                // Ending the chat is only the answer "no" to the waiting yes/no question; it must never discard a draft in progress.
                if (draft.Awaiting is null)
                    return new
                    {
                        error = "The conversation cannot be ended while a draft is in progress. "
                            + "Ask the coordinator what they want to change or add instead."
                    };
                draft = draft with { Awaiting = null };
                State = new AssistantAgentExecutionState(draft, null, true, false);
                return new { finished = true, message = ClassAssistantReplyComposer.Finished(language) };

            default:
                return new { error = "Unknown action. Use reset_all, continue_next_step, or finish_conversation." };
        }
    }

    private async Task<object> EvaluateAndStoreAsync(ClassAssistantDraft draft, CancellationToken ct, bool preserveResetFlag = false)
    {
        var eval = await AssistantDraftEvaluation.EvaluateAsync(context, clock, draft, language, ct, catalog);
        if (eval.AskMentor && eval.Target == DraftTarget.Class)
            eval = eval with { Draft = eval.Draft with { MentorAsked = true } };

        State = new AssistantAgentExecutionState(
            eval.Draft,
            eval,
            FinishedConversation: false,
            DraftReset: preserveResetFlag || State.DraftReset);

        var d = eval.Draft;
        return new
        {
            targetStep = eval.Target.ToString(),
            isBundle = d.BundleToClass,
            creatingProgram = d.CreatingProgram,
            creatingCourse = d.CreatingCourse,
            awaitingNextStep = d.Awaiting?.ToString(),
            program = eval.Program is null ? null : new
            {
                eval.Program.Name,
                startDate = FormatIso(eval.Program.StartDate),
                endDate = FormatIso(eval.Program.EndDate)
            },
            course = eval.Course is null ? null : new
            {
                eval.Course.ProgramId,
                eval.Course.ProgramName,
                eval.Course.Name,
                level = eval.Course.Level?.ToString()
            },
            classDraft = new
            {
                d.CourseId,
                eval.Labels.CourseName,
                eval.Labels.ProgramName,
                programStartDate = FormatIso(eval.Labels.ProgramStart),
                programEndDate = FormatIso(eval.Labels.ProgramEnd),
                d.Name,
                d.NameIsTemplate,
                startDate = FormatIso(d.StartDate),
                endDate = FormatIso(d.EndDate),
                slots = (d.Slots ?? []).Select(s => new
                {
                    day = s.Day.ToString(),
                    start = s.Start?.ToString("HH:mm", CultureInfo.InvariantCulture),
                    end = s.End?.ToString("HH:mm", CultureInfo.InvariantCulture),
                    partOfDay = s.PartOfDay?.ToString()
                }).ToList(),
                d.MentorId,
                eval.Labels.MentorName,
                d.MentorDeferred,
                pendingMentorText = eval.Labels.PendingMentorText,
                capacity = d.Capacity ?? ClassAssistantLimits.DefaultCapacity,
                eval.SessionsPreviewCount
            },
            missingFields = eval.Missing.Select(m => m.ToString()).ToList(),
            blockingIssues = eval.Issues.Where(i => i.Blocking).Select(i => new
            {
                i.Code,
                message = ClassAssistantReplyComposer.IssueText(i, language)
            }).ToList(),
            warnings = eval.Issues.Where(i => !i.Blocking).Select(i => new
            {
                i.Code,
                message = ClassAssistantReplyComposer.IssueText(i, language)
            }).ToList(),
            suggestedDateFixes = eval.Choices.Where(c => c.Field == "applyDates")
                .Select(c => new { value = c.Value, c.Label }).ToList(),
            uiButtonsOffered = eval.Choices.Select(c => new { c.Field, c.Value, c.Label }).ToList(),
            askMentor = eval.AskMentor,
            canConfirm = eval.CanConfirm
        };
    }

    private static string? FormatIso(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string? StringArg(JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(prop.GetString()) ? prop.GetString()!.Trim() : null;

    private static long? LongArg(JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Number
        && prop.TryGetInt64(out var val) ? val : null;

    private static int? IntArg(JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.Number
        && prop.TryGetInt32(out var val) ? val : null;

    private static bool? BoolArg(JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var prop)
        && prop.ValueKind is JsonValueKind.True or JsonValueKind.False ? prop.GetBoolean() : null;

    private static DateOnly? DateArg(JsonElement args, string name) =>
        DateOnly.TryParseExact(StringArg(args, name), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

    private static IReadOnlyList<DraftSlot>? SlotsArg(JsonElement args)
    {
        if (args.ValueKind != JsonValueKind.Object || !args.TryGetProperty("slots", out var arr) || arr.ValueKind != JsonValueKind.Array)
            return null;
        var list = new List<DraftSlot>();
        foreach (var item in arr.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var dayText = StringArg(item, "day");
            if (!Enum.TryParse<DayOfWeek>(dayText, true, out var day) || !Enum.IsDefined(day)) continue;
            TimeOnly? start = TimeOnly.TryParseExact(StringArg(item, "start"), ["HH:mm", "H:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var s) ? s : null;
            TimeOnly? end = TimeOnly.TryParseExact(StringArg(item, "end"), ["HH:mm", "H:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var e) ? e : null;
            PartOfDay? part = StringArg(item, "partOfDay")?.ToLowerInvariant() switch
            {
                "morning" => PartOfDay.Morning,
                "afternoon" => PartOfDay.Afternoon,
                "evening" => PartOfDay.Evening,
                _ => null
            };
            list.Add(new DraftSlot(day, start, end, part));
        }
        return list.Count == 0 ? null : list;
    }
}
