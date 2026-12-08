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
    AssistantCatalog catalog,
    AssistantCreatedContext? recentlyCreated = null) : IAssistantToolSession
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
            "query_school_data" => await QuerySchoolDataAsync(args, ct),
            "update_existing_record" => await UpdateExistingRecordAsync(args, ct),
            "select_existing_program_or_course" => await SelectExistingAsync(args, ct),
            "configure_new_program_draft" => await ConfigureNewProgramAsync(args, ct),
            "configure_new_course_draft" => await ConfigureNewCourseAsync(args, ct),
            "configure_class_draft" => await ConfigureClassDraftAsync(args, ct),
            "manage_conversation_flow" => await ManageFlowAsync(args, ct),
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
        var explicitStart = DateArg(args, "startDate") ?? draft.StartDate;
        var explicitEnd = DateArg(args, "endDate") ?? draft.EndDate;
        var parsedSlots = SlotsArg(args) ?? draft.Slots;

        var mentors = await catalog.GetActiveMentorsAsync(ct);

        IEnumerable<ClassAssistantDraftEvaluator.MentorInfo> filtered = string.IsNullOrWhiteSpace(query)
            ? mentors
            : ClassAssistantDraftEvaluator.FindMentorsByText(mentors, query);

        var matched = filtered.ToList();
        // The workload of every active mentor is read once per turn (sessions: once per date range) by the catalog.
        var classesByMentor = await catalog.GetActiveClassesByMentorAsync(ct);

        var expandedSlots = ExpandSlotsForCheck(parsedSlots);
        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;
        var usedDefaultWindow = false;
        DateOnly? startDate = explicitStart;
        DateOnly? endDate = explicitEnd;
        if (expandedSlots is { Count: > 0 } && (!startDate.HasValue || !endDate.HasValue || endDate < startDate))
        {
            startDate = today;
            endDate = today.AddDays(28);
            usedDefaultWindow = true;
        }

        var canCheckSchedule = startDate.HasValue && endDate.HasValue && endDate >= startDate
            && expandedSlots is { Count: > 0 };

        object FormatMentorClasses(long mentorId) =>
            (classesByMentor.GetValueOrDefault(mentorId) ?? [])
                .Select(c => new
                {
                    c.Name,
                    status = c.Status.ToString(),
                    schedule = c.SchedulePattern,
                    startDate = FormatIso(c.StartDate),
                    endDate = FormatIso(c.EndDate)
                })
                .ToList();

        if (!canCheckSchedule)
        {
            var uncheckedList = matched
                .OrderBy(m => classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0)
                .ThenBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
                .Take(30)
                .Select(m => new
                {
                    mentorId = m.Id,
                    m.FullName,
                    activeClassCount = classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0,
                    assignedClasses = FormatMentorClasses(m.Id),
                    isFree = (bool?)null
                }).ToList();
            return new { scheduleChecked = false, totalActiveMentors = matched.Count, mentors = uncheckedList };
        }

        var candidate = new Class
        {
            Status = ClassStatus.Upcoming,
            StartDate = startDate!.Value,
            EndDate = endDate!.Value,
            ScheduleSlots = expandedSlots!,
            Sessions = ClassAssistantSchedule.PlannedSessions(startDate.Value, endDate.Value,
                expandedSlots!.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime))),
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
                    assignedClasses = FormatMentorClasses(m.Id),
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
            .Take(30)
            .ToList();

        return new
        {
            scheduleChecked = true,
            usedDefaultWindow,
            checkedPeriod = $"{FormatIso(startDate)}..{FormatIso(endDate)}",
            checkedSlots = expandedSlots!.Select(s => $"{s.DayOfWeek} {s.StartTime:HH\\:mm}-{s.EndTime:HH\\:mm}").ToList(),
            totalActiveMentors = matched.Count,
            freeCount = checkedList.Count(m => m.isFree),
            mentors = checkedList
        };
    }

    private List<ClassScheduleSlot>? ExpandSlotsForCheck(IReadOnlyList<DraftSlot>? parsedSlots)
    {
        if (parsedSlots is null || parsedSlots.Count == 0) return null;
        var result = new List<ClassScheduleSlot>();
        foreach (var slot in parsedSlots)
        {
            if (!Enum.IsDefined(slot.Day)) continue;
            if (slot.Start.HasValue && slot.End.HasValue && slot.End > slot.Start)
            {
                result.Add(new ClassScheduleSlot(slot.Day, slot.Start.Value, slot.End.Value));
            }
            else if (slot.PartOfDay.HasValue)
            {
                var matching = timetable.Where(t => slot.PartOfDay.Value switch
                {
                    PartOfDay.Morning => t.StartTime < new TimeOnly(12, 0),
                    PartOfDay.Afternoon => t.StartTime >= new TimeOnly(12, 0) && t.StartTime < new TimeOnly(17, 0),
                    PartOfDay.Evening => t.StartTime >= new TimeOnly(17, 0),
                    _ => false
                }).ToList();

                if (matching.Count > 0)
                {
                    foreach (var band in matching)
                        result.Add(new ClassScheduleSlot(slot.Day, band.StartTime, band.EndTime));
                }
                else
                {
                    var (s, e) = slot.PartOfDay.Value switch
                    {
                        PartOfDay.Morning => (new TimeOnly(7, 0), new TimeOnly(12, 0)),
                        PartOfDay.Afternoon => (new TimeOnly(13, 30), new TimeOnly(17, 30)),
                        _ => (new TimeOnly(18, 0), new TimeOnly(22, 0))
                    };
                    result.Add(new ClassScheduleSlot(slot.Day, s, e));
                }
            }
        }
        return result.Count > 0 ? result : null;
    }

    private async Task<object> QuerySchoolDataAsync(JsonElement args, CancellationToken ct)
    {
        var scope = (StringArg(args, "scope") ?? "overview").ToLowerInvariant();
        var query = StringArg(args, "query");
        var classQuery = StringArg(args, "classQuery");
        var mentorQuery = StringArg(args, "mentorQuery");
        var statusFilter = StringArg(args, "status");
        var missingSetupOnly = BoolArg(args, "missingSetupOnly") ?? false;
        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;

        switch (scope)
        {
            case "overview":
            {
                var roleCounts = context.Users is null
                    ? new Dictionary<string, int>()
                    : await context.Users.AsNoTracking()
                        .Where(u => u.Status == UserStatus.Active)
                        .GroupBy(u => u.Role)
                        .Select(g => new { Role = g.Key.ToString(), Count = g.Count() })
                        .ToDictionaryAsync(x => x.Role, x => x.Count, ct);

                var classRows = context.Classes is null
                    ? []
                    : await context.Classes.AsNoTracking()
                        .Select(c => new
                        {
                            c.Status,
                            HasMentor = c.MentorId.HasValue,
                            HasSchedule = !string.IsNullOrWhiteSpace(c.SchedulePattern)
                        })
                        .ToListAsync(ct);

                var weekEnd = today.AddDays(6);
                var sessionsThisWeek = context.Sessions is null
                    ? 0
                    : await context.Sessions.AsNoTracking()
                        .CountAsync(s => s.Status != SessionStatus.Cancelled && s.SessionDate >= today && s.SessionDate <= weekEnd, ct);
                var sessionsToday = context.Sessions is null
                    ? 0
                    : await context.Sessions.AsNoTracking()
                        .CountAsync(s => s.Status != SessionStatus.Cancelled && s.SessionDate == today, ct);

                var pendingImports = context.ImportBatches is null
                    ? 0
                    : await context.ImportBatches.AsNoTracking()
                        .CountAsync(b => b.Status == ImportBatchStatus.Pending, ct);

                return new
                {
                    scope = "overview",
                    today = FormatIso(today),
                    activeUsersByRole = roleCounts,
                    openProgramsCount = openPrograms.Count,
                    openCoursesCount = openCourses.Count,
                    classesByStatus = classRows.GroupBy(c => c.Status.ToString()).ToDictionary(g => g.Key, g => g.Count()),
                    activeClassesMissingMentor = classRows.Count(c => (c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Upcoming) && !c.HasMentor),
                    activeClassesMissingSchedule = classRows.Count(c => (c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Upcoming) && !c.HasSchedule),
                    sessionsToday,
                    sessionsThisWeek,
                    pendingImportReviews = pendingImports
                };
            }

            case "classes":
            {
                if (context.Classes is null) return new { scope = "classes", classes = Array.Empty<object>() };

                var rows = await context.Classes.AsNoTracking()
                    .OrderByDescending(c => c.Status == ClassStatus.InProgress)
                    .ThenByDescending(c => c.StartDate)
                    .ThenBy(c => c.Id)
                    .Select(c => new
                    {
                        c.Id,
                        c.Name,
                        c.Status,
                        CourseName = c.Course != null ? c.Course.Name : null,
                        ProgramName = c.Course != null && c.Course.Program != null ? c.Course.Program.Name : null,
                        MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                        HasMentor = c.MentorId.HasValue,
                        c.SchedulePattern,
                        c.StartDate,
                        c.EndDate,
                        c.Capacity,
                        EnrolledCount = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                        TotalSessions = c.Sessions.Count(s => s.Status != SessionStatus.Cancelled),
                        DoneSessions = c.Sessions.Count(s => s.Status == SessionStatus.Done)
                    })
                    .ToListAsync(ct);

                var filtered = rows.AsEnumerable();
                if (!string.IsNullOrWhiteSpace(statusFilter) && Enum.TryParse<ClassStatus>(statusFilter, true, out var st))
                    filtered = filtered.Where(c => c.Status == st);
                else
                    filtered = filtered.Where(c => c.Status != ClassStatus.Archived);

                if (missingSetupOnly)
                    filtered = filtered.Where(c => !c.HasMentor || string.IsNullOrWhiteSpace(c.SchedulePattern));
                if (!string.IsNullOrWhiteSpace(query))
                    filtered = filtered.Where(c =>
                        AssistantText.MatchesQuery(c.Name, query)
                        || (c.CourseName is not null && AssistantText.MatchesQuery(c.CourseName, query))
                        || (c.ProgramName is not null && AssistantText.MatchesQuery(c.ProgramName, query)));
                if (!string.IsNullOrWhiteSpace(mentorQuery))
                    filtered = filtered.Where(c => c.MentorName is not null && AssistantText.MatchesQuery(c.MentorName, mentorQuery));

                var items = filtered.Take(25).Select(c => new
                {
                    c.Id,
                    c.Name,
                    status = c.Status.ToString(),
                    c.CourseName,
                    c.ProgramName,
                    mentorName = c.MentorName ?? "Unassigned",
                    schedule = c.SchedulePattern,
                    startDate = FormatIso(c.StartDate),
                    endDate = FormatIso(c.EndDate),
                    enrolled = c.EnrolledCount,
                    c.Capacity,
                    sessionsDone = c.DoneSessions,
                    sessionsTotal = c.TotalSessions
                }).ToList();

                return new { scope = "classes", totalMatched = filtered.Count(), classes = items };
            }

            case "sessions":
            {
                if (context.Sessions is null) return new { scope = "sessions", sessions = Array.Empty<object>() };
                var from = DateArg(args, "dateFrom") ?? today;
                var to = DateArg(args, "dateTo") ?? from.AddDays(7);
                if (to < from) to = from;

                var rows = await context.Sessions.AsNoTracking()
                    .Where(s => s.SessionDate >= from && s.SessionDate <= to)
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s => new
                    {
                        s.Id,
                        s.Title,
                        s.SessionDate,
                        s.StartTime,
                        s.EndTime,
                        s.Status,
                        HasMeetingLink = !string.IsNullOrWhiteSpace(s.MeetingLink),
                        ClassName = s.Class != null ? s.Class.Name : null,
                        MentorName = s.Mentor != null ? s.Mentor.FullName : null,
                        AttendanceTotal = s.AttendanceRecords.Count,
                        AttendancePresent = s.AttendanceRecords.Count(a => a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late),
                        AttendanceAbsent = s.AttendanceRecords.Count(a => a.Status == AttendanceStatus.Absent)
                    })
                    .ToListAsync(ct);

                var filtered = rows.AsEnumerable();
                if (!string.IsNullOrWhiteSpace(statusFilter) && Enum.TryParse<SessionStatus>(statusFilter, true, out var sst))
                    filtered = filtered.Where(s => s.Status == sst);
                else
                    filtered = filtered.Where(s => s.Status != SessionStatus.Cancelled);

                if (!string.IsNullOrWhiteSpace(classQuery ?? query))
                {
                    var q = (classQuery ?? query)!;
                    filtered = filtered.Where(s =>
                        (s.ClassName is not null && AssistantText.MatchesQuery(s.ClassName, q))
                        || (s.Title is not null && AssistantText.MatchesQuery(s.Title, q)));
                }
                if (!string.IsNullOrWhiteSpace(mentorQuery))
                    filtered = filtered.Where(s => s.MentorName is not null && AssistantText.MatchesQuery(s.MentorName, mentorQuery));

                var items = filtered.Take(30).Select(s => new
                {
                    s.Id,
                    date = FormatIso(s.SessionDate),
                    time = $"{s.StartTime:HH\\:mm}-{s.EndTime:HH\\:mm}",
                    status = s.Status.ToString(),
                    s.ClassName,
                    mentorName = s.MentorName ?? "Unassigned",
                    s.Title,
                    s.HasMeetingLink,
                    attendanceRecorded = s.AttendanceTotal > 0,
                    attendancePresent = s.AttendancePresent,
                    attendanceAbsent = s.AttendanceAbsent
                }).ToList();

                return new { scope = "sessions", dateRange = $"{FormatIso(from)}..{FormatIso(to)}", totalMatched = filtered.Count(), sessions = items };
            }

            case "mentors":
            {
                var mentors = await catalog.GetActiveMentorsAsync(ct);
                var classesByMentor = await catalog.GetActiveClassesByMentorAsync(ct);
                var filtered = string.IsNullOrWhiteSpace(query ?? mentorQuery)
                    ? mentors
                    : ClassAssistantDraftEvaluator.FindMentorsByText(mentors, (query ?? mentorQuery)!);

                var items = filtered
                    .OrderBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
                    .Take(30)
                    .Select(m => new
                    {
                        mentorId = m.Id,
                        m.FullName,
                        activeClassCount = classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0,
                        classes = (classesByMentor.GetValueOrDefault(m.Id) ?? []).Select(c => new
                        {
                            c.Name,
                            status = c.Status.ToString(),
                            schedule = c.SchedulePattern,
                            period = $"{FormatIso(c.StartDate)}..{FormatIso(c.EndDate)}"
                        }).ToList()
                    }).ToList();

                return new { scope = "mentors", totalMatched = items.Count, mentors = items };
            }

            case "students":
            {
                if (context.Users is null) return new { scope = "students", students = Array.Empty<object>() };
                var students = await context.Users.AsNoTracking()
                    .Where(u => u.Role == UserRole.Student && u.Status == UserStatus.Active)
                    .OrderBy(u => u.FullName)
                    .Select(u => new
                    {
                        u.Id,
                        u.FullName,
                        Classes = u.Enrollments
                            .Where(e => e.Status == EnrollmentStatus.Active && e.Class != null)
                            .Select(e => e.Class!.Name)
                            .ToList()
                    })
                    .ToListAsync(ct);

                var filtered = students.AsEnumerable();
                if (!string.IsNullOrWhiteSpace(query))
                    filtered = filtered.Where(s => AssistantText.MatchesQuery(s.FullName, query));
                if (!string.IsNullOrWhiteSpace(classQuery))
                    filtered = filtered.Where(s => s.Classes.Any(cn => AssistantText.MatchesQuery(cn, classQuery)));

                var list = filtered.Take(25).Select(s => new
                {
                    studentId = s.Id,
                    s.FullName,
                    enrolledClasses = s.Classes
                }).ToList();

                return new { scope = "students", totalActiveStudents = students.Count, totalMatched = filtered.Count(), students = list };
            }

            case "assignments":
            {
                if (context.Assignments is null) return new { scope = "assignments", assignments = Array.Empty<object>() };
                var rows = await context.Assignments.AsNoTracking()
                    .OrderByDescending(a => a.Deadline)
                    .ThenByDescending(a => a.Id)
                    .Select(a => new
                    {
                        a.Id,
                        a.Title,
                        a.Status,
                        a.Deadline,
                        ClassName = a.Class != null ? a.Class.Name : null,
                        SubmissionsCount = a.Submissions.Count
                    })
                    .Take(100)
                    .ToListAsync(ct);

                var filtered = rows.AsEnumerable();
                if (!string.IsNullOrWhiteSpace(query))
                    filtered = filtered.Where(a => AssistantText.MatchesQuery(a.Title, query));
                if (!string.IsNullOrWhiteSpace(classQuery))
                    filtered = filtered.Where(a => a.ClassName is not null && AssistantText.MatchesQuery(a.ClassName, classQuery));

                var list = filtered.Take(25).Select(a => new
                {
                    a.Id,
                    a.Title,
                    a.ClassName,
                    status = a.Status.ToString(),
                    deadline = a.Deadline.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
                    a.SubmissionsCount
                }).ToList();

                return new { scope = "assignments", totalMatched = filtered.Count(), assignments = list };
            }

            case "imports":
            {
                if (context.ImportBatches is null) return new { scope = "imports", batches = Array.Empty<object>() };
                var rows = await context.ImportBatches.AsNoTracking()
                    .OrderByDescending(b => b.CreatedAt)
                    .Take(15)
                    .Select(b => new
                    {
                        b.Id,
                        b.FileName,
                        ClassName = b.Class != null ? b.Class.Name : null,
                        status = b.Status.ToString(),
                        b.TotalRecords,
                        createdAt = b.CreatedAt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)
                    })
                    .ToListAsync(ct);

                return new
                {
                    scope = "imports",
                    pendingReviewCount = rows.Count(r => r.status == nameof(ImportBatchStatus.Pending)),
                    recentBatches = rows
                };
            }

            default:
                return new { error = $"Unknown scope '{scope}'. Use one of: overview, classes, sessions, mentors, students, assignments, imports." };
        }
    }

    private async Task<object> UpdateExistingRecordAsync(JsonElement args, CancellationToken ct)
    {
        var entityType = (StringArg(args, "entityType") ?? "class").ToLowerInvariant();
        var entityId = LongArg(args, "entityId");
        var nameQuery = StringArg(args, "nameQuery");

        switch (entityType)
        {
            case "class":
            {
                if (context.Classes is null)
                    return new { error = "Classes table is unavailable." };

                Class? cls = null;
                var targetId = entityId ?? (string.IsNullOrWhiteSpace(nameQuery) ? recentlyCreated?.ClassId : null);
                if (targetId.HasValue)
                {
                    cls = await context.Classes
                        .Include(c => c.Course).ThenInclude(co => co.Program)
                        .Include(c => c.Sessions)
                        .FirstOrDefaultAsync(c => c.Id == targetId.Value, ct);
                }
                else if (!string.IsNullOrWhiteSpace(nameQuery))
                {
                    var candidates = await context.Classes
                        .Include(c => c.Course).ThenInclude(co => co.Program)
                        .Include(c => c.Sessions)
                        .Where(c => c.Status != ClassStatus.Archived)
                        .OrderByDescending(c => c.Id)
                        .ToListAsync(ct);
                    var matched = candidates.Where(c => AssistantText.MatchesQuery(c.Name, nameQuery)).ToList();
                    if (matched.Count == 0)
                        return new { error = $"No active class matched '{nameQuery}'." };
                    if (matched.Count > 1)
                        return new
                        {
                            error = "Multiple classes matched that name. Ask the user which one to update.",
                            matches = matched.Take(8).Select(c => new { c.Id, c.Name, course = c.Course?.Name }).ToList()
                        };
                    cls = matched[0];
                }

                if (cls is null)
                    return new { error = "Could not identify which class to update. Specify the class name or id." };
                if (cls.Status is ClassStatus.Archived or ClassStatus.Completed)
                    return new { error = $"Class '{cls.Name}' is {cls.Status} and cannot be edited." };

                var changes = new List<string>();
                var newName = StringArg(args, "name")?.Trim();
                if (!string.IsNullOrWhiteSpace(newName))
                {
                    if (newName.Length > 200) return new { error = "Class name must be 200 characters or fewer." };
                    if (!string.Equals(cls.Name, newName, StringComparison.Ordinal))
                    {
                        cls.Name = newName;
                        changes.Add($"name -> {newName}");
                    }
                }

                var newCap = IntArg(args, "capacity");
                if (newCap.HasValue)
                {
                    if (newCap.Value < 1 || newCap.Value > 200)
                        return new { error = "Capacity must be between 1 and 200." };
                    if (cls.Capacity != newCap.Value)
                    {
                        cls.Capacity = (short)newCap.Value;
                        changes.Add($"capacity -> {newCap.Value}");
                    }
                }

                var newStart = DateArg(args, "startDate");
                var newEnd = DateArg(args, "endDate");
                if (newStart.HasValue || newEnd.HasValue)
                {
                    var effStart = newStart ?? cls.StartDate;
                    var effEnd = newEnd ?? cls.EndDate;
                    if (effStart.HasValue && effEnd.HasValue && effEnd.Value < effStart.Value)
                        return new { error = "End date must be on or after start date." };
                    if (cls.Course?.Program is { } prog)
                    {
                        if (prog.StartDate.HasValue && effStart.HasValue && effStart.Value < prog.StartDate.Value)
                            return new { error = $"Start date {FormatIso(effStart)} is earlier than program start {FormatIso(prog.StartDate)}." };
                        if (prog.EndDate.HasValue && effEnd.HasValue && effEnd.Value > prog.EndDate.Value)
                            return new { error = $"End date {FormatIso(effEnd)} is later than program end {FormatIso(prog.EndDate)}." };
                    }
                    if (newStart.HasValue) cls.StartDate = newStart.Value;
                    if (newEnd.HasValue) cls.EndDate = newEnd.Value;
                    changes.Add($"dates -> {FormatIso(cls.StartDate)}..{FormatIso(cls.EndDate)}");
                }

                var parsedSlots = SlotsArg(args);
                if (parsedSlots is { Count: > 0 })
                {
                    var concreteSlots = parsedSlots
                        .Where(s => Enum.IsDefined(s.Day) && s.Start.HasValue && s.End.HasValue && s.End > s.Start)
                        .Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value))
                        .ToList();
                    if (concreteSlots.Count == 0)
                        return new { error = "Schedule slots require valid day, start (HH:mm), and end (HH:mm)." };
                    cls.ScheduleSlots = concreteSlots;
                    cls.SchedulePattern = ScheduleFormatter.FormatSchedulePattern(concreteSlots);
                    changes.Add($"schedule -> {cls.SchedulePattern}");
                }

                var mentorIdArg = LongArg(args, "mentorId");
                var mentorNameArg = StringArg(args, "mentorName");
                string? assignedMentorName = null;
                var sessionsGenerated = 0;

                if (mentorIdArg.HasValue || !string.IsNullOrWhiteSpace(mentorNameArg))
                {
                    var mentors = await catalog.GetActiveMentorsAsync(ct);
                    ClassAssistantDraftEvaluator.MentorInfo? chosen = null;
                    if (mentorIdArg.HasValue)
                    {
                        chosen = mentors.FirstOrDefault(m => m.Id == mentorIdArg.Value);
                    }
                    else
                    {
                        var found = ClassAssistantDraftEvaluator.FindMentorsByText(mentors, mentorNameArg!).ToList();
                        if (found.Count == 0)
                            return new { error = $"No active mentor found matching '{mentorNameArg}'." };
                        if (found.Count > 1)
                            return new
                            {
                                error = "Multiple mentors matched that name. Ask the user to clarify.",
                                matches = found.Take(8).Select(m => new { m.Id, m.FullName }).ToList()
                            };
                        chosen = found[0];
                    }

                    if (chosen is null)
                        return new { error = "Requested mentor was not found or is inactive." };

                    // Check schedule conflict against the mentor's existing classes/sessions (excluding this class itself).
                    if (cls.StartDate.HasValue && cls.EndDate.HasValue && cls.ScheduleSlots is { Count: > 0 })
                    {
                        var classesByMentor = await catalog.GetActiveClassesByMentorAsync(ct);
                        var otherClasses = (classesByMentor.GetValueOrDefault(chosen.Id) ?? [])
                            .Where(c => c.Id != cls.Id).ToList();
                        var sessionsByMentor = (await catalog.GetMentorWorkloadAsync(cls.StartDate.Value, cls.EndDate.Value, ct)).SessionsByMentor;
                        var otherSessions = (sessionsByMentor.GetValueOrDefault(chosen.Id) ?? [])
                            .Where(s => s.ClassId != cls.Id).ToList();

                        var candidate = new Class
                        {
                            Id = cls.Id,
                            Status = cls.Status,
                            StartDate = cls.StartDate,
                            EndDate = cls.EndDate,
                            ScheduleSlots = cls.ScheduleSlots,
                            Sessions = ClassAssistantSchedule.PlannedSessions(cls.StartDate.Value, cls.EndDate.Value,
                                cls.ScheduleSlots.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime))),
                            Course = cls.Course ?? new Course { Status = CourseStatus.Active, Program = new Domain.Entities.Program { Status = ProgramStatus.Active } }
                        };
                        var conflict = MentorScheduleConflictChecker.FindReason(candidate, otherClasses, otherSessions);
                        if (conflict is not null)
                            return new
                            {
                                error = string.Equals(language, "en", StringComparison.OrdinalIgnoreCase)
                                    ? $"{chosen.FullName} has a schedule conflict during this class period."
                                    : $"{chosen.FullName} đang bị trùng lịch dạy trong khung giờ của lớp này."
                            };
                    }

                    cls.MentorId = chosen.Id;
                    assignedMentorName = chosen.FullName;
                    changes.Add($"mentor -> {chosen.FullName}");

                    var activeSessions = cls.Sessions.Where(s => s.Status != SessionStatus.Cancelled).ToList();
                    if (activeSessions.Count > 0)
                    {
                        foreach (var s in activeSessions.Where(s => s.Status == SessionStatus.Upcoming))
                            s.MentorId = chosen.Id;
                    }
                    else if (cls.StartDate.HasValue && cls.EndDate.HasValue && cls.ScheduleSlots is { Count: > 0 } && cls.Course is not null)
                    {
                        var mentorEntity = context.Users is not null
                            ? await context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == chosen.Id, ct)
                            : null;
                        if (mentorEntity is not null)
                        {
                            try
                            {
                                var generated = await ClassSessionGenerationCore.GenerateAsync(
                                    context, clock, cls, cls.Course, mentorEntity, null, null, ct);
                                sessionsGenerated = generated.Count;
                                changes.Add($"generated {sessionsGenerated} sessions");
                            }
                            catch (Exception ex) when (ex is Helix.Application.Common.Exceptions.ConflictException or Helix.Application.Common.Exceptions.ValidationException)
                            {
                                // Mentor assignment still succeeds; return a note why auto-generation was skipped.
                                changes.Add($"mentor assigned (sessions not auto-generated: {ex.Message})");
                            }
                        }
                    }
                }

                if (changes.Count == 0)
                    return new { updated = false, message = "No changes were requested or values already match." };

                cls.UpdatedAt = new DateTimeOffset(clock.UtcNow);
                await context.SaveChangesAsync(ct);

                var totalActiveSessions = cls.Sessions.Count(s => s.Status != SessionStatus.Cancelled) + sessionsGenerated;
                return new
                {
                    updated = true,
                    entityType = "class",
                    id = cls.Id,
                    name = cls.Name,
                    mentorName = assignedMentorName ?? cls.Mentor?.FullName,
                    capacity = cls.Capacity,
                    schedule = cls.SchedulePattern,
                    startDate = FormatIso(cls.StartDate),
                    endDate = FormatIso(cls.EndDate),
                    sessionsGenerated,
                    totalSessions = totalActiveSessions,
                    changes
                };
            }

            case "course":
            {
                if (context.Courses is null)
                    return new { error = "Courses table is unavailable." };
                var targetId = entityId ?? (string.IsNullOrWhiteSpace(nameQuery) ? recentlyCreated?.CourseId : null);
                Course? course = targetId.HasValue
                    ? await context.Courses.FirstOrDefaultAsync(c => c.Id == targetId.Value, ct)
                    : !string.IsNullOrWhiteSpace(nameQuery)
                        ? (await context.Courses.Where(c => c.Status != CourseStatus.Archived).ToListAsync(ct))
                            .FirstOrDefault(c => AssistantText.MatchesQuery(c.Name, nameQuery))
                        : null;
                if (course is null)
                    return new { error = "Could not find the course to update." };
                if (course.Status == CourseStatus.Archived)
                    return new { error = "Archived courses cannot be edited." };

                var changes = new List<string>();
                var newName = StringArg(args, "name")?.Trim();
                if (!string.IsNullOrWhiteSpace(newName) && newName.Length <= 200)
                {
                    course.Name = newName;
                    changes.Add($"name -> {newName}");
                }
                var levelStr = StringArg(args, "level");
                if (!string.IsNullOrWhiteSpace(levelStr) && Enum.TryParse<CourseLevel>(levelStr, true, out var lvl))
                {
                    course.Level = lvl;
                    changes.Add($"level -> {lvl}");
                }
                var goal = StringArg(args, "goal");
                if (goal is not null)
                {
                    course.Goal = goal.Trim();
                    changes.Add("goal updated");
                }
                var desc = StringArg(args, "description");
                if (desc is not null)
                {
                    course.Description = desc.Trim();
                    changes.Add("description updated");
                }
                if (changes.Count == 0)
                    return new { updated = false, message = "No changes were specified." };

                course.UpdatedAt = new DateTimeOffset(clock.UtcNow);
                await context.SaveChangesAsync(ct);
                return new { updated = true, entityType = "course", id = course.Id, name = course.Name, level = course.Level.ToString(), changes };
            }

            case "program":
            {
                if (context.Programs is null)
                    return new { error = "Programs table is unavailable." };
                var targetId = entityId ?? (string.IsNullOrWhiteSpace(nameQuery) ? recentlyCreated?.ProgramId : null);
                var program = targetId.HasValue
                    ? await context.Programs.FirstOrDefaultAsync(p => p.Id == targetId.Value, ct)
                    : !string.IsNullOrWhiteSpace(nameQuery)
                        ? (await context.Programs.Where(p => p.Status != ProgramStatus.Archived).ToListAsync(ct))
                            .FirstOrDefault(p => AssistantText.MatchesQuery(p.Name, nameQuery))
                        : null;
                if (program is null)
                    return new { error = "Could not find the program to update." };
                if (program.Status is ProgramStatus.Archived or ProgramStatus.Completed)
                    return new { error = "Archived or completed programs cannot be edited." };

                var changes = new List<string>();
                var newName = StringArg(args, "name")?.Trim();
                if (!string.IsNullOrWhiteSpace(newName) && newName.Length <= 200)
                {
                    program.Name = newName;
                    changes.Add($"name -> {newName}");
                }
                var newStart = DateArg(args, "startDate");
                var newEnd = DateArg(args, "endDate");
                if (newStart.HasValue || newEnd.HasValue)
                {
                    var effStart = newStart ?? program.StartDate;
                    var effEnd = newEnd ?? program.EndDate;
                    if (effStart.HasValue && effEnd.HasValue && effEnd.Value < effStart.Value)
                        return new { error = "Program end date must be on or after start date." };
                    if (newStart.HasValue) program.StartDate = newStart.Value;
                    if (newEnd.HasValue) program.EndDate = newEnd.Value;
                    changes.Add($"dates -> {FormatIso(program.StartDate)}..{FormatIso(program.EndDate)}");
                }
                var desc = StringArg(args, "description");
                if (desc is not null)
                {
                    program.Description = desc.Trim();
                    changes.Add("description updated");
                }
                if (changes.Count == 0)
                    return new { updated = false, message = "No changes were specified." };

                program.UpdatedAt = new DateTimeOffset(clock.UtcNow);
                await context.SaveChangesAsync(ct);
                return new { updated = true, entityType = "program", id = program.Id, name = program.Name, changes };
            }

            default:
                return new { error = $"Unknown entityType '{entityType}'. Use 'class', 'course', or 'program'." };
        }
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
