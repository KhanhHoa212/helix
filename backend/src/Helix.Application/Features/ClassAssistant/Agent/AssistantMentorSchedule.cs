using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Agent;

/// <summary>
/// Read-only lookup behind the <c>get_mentor_schedule</c> tool: the classes one mentor teaches, their weekly slots, and
/// which school time slots are free in a period. Every free/busy verdict comes from
/// <see cref="MentorScheduleConflictChecker.FindReason"/> with the same candidate class the class-creation check uses,
/// so a slot reported free is a slot where creating a class would be accepted.
/// </summary>
internal static class AssistantMentorSchedule
{
    public const int MaxRangeDays = 184;
    public const int DateByDateMaxDays = 7;
    public const int MaxBusyDates = 5;
    public const int MaxMatches = 8;
    private const int MaxQueryLength = 100;

    private const string PastPeriod = "Past periods are not supported: free time is computed from today on.";
    private const string StartMovedNote =
        "The requested start was before today; free time and substitute sessions are computed from today on, so tell the coordinator the period starts today.";
    private const string EndBeforeStart = "endDate must be on or after startDate.";
    private const string NotReservingNote =
        "Weekly slots do not block this mentor yet (program or course not active, or dates or slots missing); only its dated sessions do.";

    private static readonly StringComparer NameComparer = StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true);

    public static async Task<object> RunAsync(
        IApplicationDbContext context, AssistantCatalog catalog, DateTime utcNow, long? mentorId, string? nameQuery,
        string? startDate, string? endDate, CancellationToken ct)
    {
        if (mentorId is null && string.IsNullOrWhiteSpace(nameQuery))
            return new { error = "Pass nameQuery or mentorId." };

        if (!TryParseDate(startDate, out var parsedStart))
            return new { error = "startDate must be a date in yyyy-MM-dd format." };
        if (!TryParseDate(endDate, out var parsedEnd))
            return new { error = "endDate must be a date in yyyy-MM-dd format." };

        var (today, now) = AcademicDeliveryPolicy.LocalTime(utcNow);
        var start = parsedStart ?? today;
        var startMovedToToday = start < today;
        if (startMovedToToday) start = today;
        var end = parsedEnd ?? AddDays(start, 6);
        if (end < today) return new { error = PastPeriod };
        if (end < start) return new { error = EndBeforeStart };
        var rangeClamped = end.DayNumber - start.DayNumber + 1 > MaxRangeDays;
        if (rangeClamped) end = AddDays(start, MaxRangeDays - 1);

        var mentors = await catalog.GetActiveMentorsAsync(ct);
        ClassAssistantDraftEvaluator.MentorInfo? mentor;
        if (mentorId is { } id)
            mentor = mentors.FirstOrDefault(m => m.Id == id);
        else
        {
            var query = nameQuery!.Trim();
            if (query.Length > MaxQueryLength) query = query[..MaxQueryLength];
            var matches = ClassAssistantDraftEvaluator.FindMentorsByText(mentors, query);
            if (matches.Count > 1)
            {
                var tokens = AssistantText.NameTokens(query);
                var exact = matches.Where(m => AssistantText.NameTokens(m.FullName).SequenceEqual(tokens)).ToList();
                if (exact.Count == 1) matches = exact;
            }

            if (matches.Count > 1)
                return await ChoicesAsync(catalog, matches, ct);
            mentor = matches.Count == 1 ? matches[0] : null;
        }

        if (mentor is null)
            return new { found = false, note = "Only active mentors are searched." };

        var mentorKey = mentor.Id;
        var classes = await context.Classes.AsNoTracking()
            .Include(c => c.Course).ThenInclude(c => c.Program)
            .Where(c => c.MentorId == mentorKey && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress))
            .OrderBy(c => c.StartDate)
            .ThenBy(c => c.Id)
            .ToListAsync(ct);

        var rows = await context.Sessions.AsNoTracking()
            .Where(s => s.MentorId == mentorKey && s.Status != SessionStatus.Cancelled
                && s.SessionDate >= start && s.SessionDate <= end)
            .OrderBy(s => s.SessionDate)
            .ThenBy(s => s.StartTime)
            .ThenBy(s => s.Id)
            .Select(s => new SessionRow(
                s.ClassId, s.SessionDate, s.StartTime, s.EndTime, s.Status, s.Class.Name, s.Class.MentorId))
            .ToListAsync(ct);

        var sessions = rows.Select(r => new Session
        {
            ClassId = r.ClassId,
            MentorId = mentorKey,
            SessionDate = r.Date,
            StartTime = r.Start,
            EndTime = r.End,
            Status = r.Status
        }).ToList();

        var slots = catalog.Timetable.Slots.OrderBy(s => s.StartTime).ThenBy(s => s.Number).ToList();
        var reserving = classes.Where(AcademicDeliveryPolicy.HasReservationConfiguration).ToList();

        Class Candidate(DateOnly from, DateOnly to, DayOfWeek day, TimetableSlot slot) => new()
        {
            Status = ClassStatus.Upcoming,
            StartDate = from,
            EndDate = to,
            ScheduleSlots = [new ClassScheduleSlot(day, slot.StartTime, slot.EndTime)],
            Sessions = ClassAssistantSchedule.PlannedSessions(from, to, [(day, slot.StartTime, slot.EndTime)]),
            Course = new Course { Status = CourseStatus.Active, Program = new Domain.Entities.Program { Status = ProgramStatus.Active } }
        };

        bool Counted(DateOnly date, TimetableSlot slot) => date > today || slot.StartTime > now;

        bool Busy(DateOnly date, TimetableSlot slot) =>
            MentorScheduleConflictChecker.FindReason(Candidate(date, date, date.DayOfWeek, slot), classes, sessions) is not null;

        List<string> NamesOf(IReadOnlyCollection<DateOnly> dates, DateOnly from, DateOnly to, DayOfWeek day, TimetableSlot slot)
        {
            var names = rows
                .Where(r => dates.Contains(r.Date) && Overlaps(slot.StartTime, slot.EndTime, r.Start, r.End))
                .Select(r => r.ClassName)
                .Concat(reserving
                    .Where(c => ScheduleFormatter.DoDateRangesOverlap(from, to, c.StartDate, c.EndDate)
                        && c.ScheduleSlots!.Any(s => s.DayOfWeek == day
                            && Overlaps(slot.StartTime, slot.EndTime, s.StartTime, s.EndTime)))
                    .Select(c => c.Name));
            return names.Distinct().OrderBy(n => n, NameComparer).ToList();
        }

        var periodDates = Enumerable.Range(0, end.DayNumber - start.DayNumber + 1)
            .Select(i => DateOnly.FromDayNumber(start.DayNumber + i))
            .ToList();

        object free;
        if (periodDates.Count <= DateByDateMaxDays)
        {
            free = new
            {
                byDate = periodDates.Select(date =>
                {
                    var counted = slots.Where(s => Counted(date, s)).ToList();
                    var busy = counted.Where(s => Busy(date, s)).ToList();
                    return new
                    {
                        date = FormatIso(date),
                        day = date.DayOfWeek.ToString(),
                        sessions = rows.Where(r => r.Date == date).Select(r => new
                        {
                            start = FormatTime(r.Start),
                            end = FormatTime(r.End),
                            className = r.ClassName
                        }).ToList(),
                        freeSlots = counted.Where(s => !busy.Contains(s)).Select(s => new
                        {
                            start = FormatTime(s.StartTime),
                            end = FormatTime(s.EndTime)
                        }).ToList(),
                        busySlots = busy.Select(s => new
                        {
                            start = FormatTime(s.StartTime),
                            end = FormatTime(s.EndTime),
                            classNames = NamesOf([date], date, date, date.DayOfWeek, s)
                        }).ToList()
                    };
                }).ToList()
            };
        }
        else
        {
            var days = periodDates.Select(d => d.DayOfWeek).Distinct()
                .OrderBy(ScheduleFormatter.GetVietnameseDaySortOrder).ToList();
            free = new
            {
                byWeekday = days.Select(day =>
                {
                    var cells = new List<object>();
                    foreach (var slot in slots)
                    {
                        var counted = periodDates.Where(d => d.DayOfWeek == day && Counted(d, slot)).ToList();
                        if (counted.Count == 0) continue;
                        var busyDates = counted.Where(d => Busy(d, slot)).ToList();
                        var reason = MentorScheduleConflictChecker.FindReason(
                            Candidate(counted[0], end, day, slot), classes, sessions);
                        var status = reason is null ? "free" : busyDates.Count == counted.Count ? "busy" : "partly";
                        cells.Add(new
                        {
                            start = FormatTime(slot.StartTime),
                            end = FormatTime(slot.EndTime),
                            status,
                            busyDates = busyDates.Take(MaxBusyDates).Select(d => FormatIso(d)).ToList(),
                            busyDateCount = busyDates.Count,
                            dateCount = counted.Count,
                            classNames = status == "free"
                                ? new List<string>()
                                : NamesOf(counted, counted[0], end, day, slot)
                        });
                    }

                    return new { day = day.ToString(), slots = cells };
                }).Where(d => d.slots.Count > 0).ToList()
            };
        }

        return new
        {
            found = true,
            mentor = new { mentorId = mentor.Id, fullName = mentor.FullName },
            period = new { startDate = FormatIso(start), endDate = FormatIso(end), rangeClamped, startMovedToToday, note = startMovedToToday ? StartMovedNote : null },
            slotSource = catalog.Timetable.IsConfigured ? "school_timetable" : "suggested_slots",
            classes = classes.Select(c =>
            {
                var reservesTime = AcademicDeliveryPolicy.HasReservationConfiguration(c);
                return new
                {
                    classId = c.Id,
                    name = c.Name,
                    courseName = c.Course.Name,
                    programName = c.Course.Program.Name,
                    status = c.Status.ToString(),
                    startDate = FormatIso(c.StartDate),
                    endDate = FormatIso(c.EndDate),
                    weeklySlots = OrderedSlots(c).Select(s => new
                    {
                        day = s.DayOfWeek.ToString(),
                        start = FormatTime(s.StartTime),
                        end = FormatTime(s.EndTime)
                    }).ToList(),
                    reservesTime,
                    note = reservesTime ? null : NotReservingNote
                };
            }).ToList(),
            substituteSessions = rows.Where(r => r.ClassMentorId != mentorKey).Select(r => new
            {
                date = FormatIso(r.Date),
                start = FormatTime(r.Start),
                end = FormatTime(r.End),
                className = r.ClassName
            }).ToList(),
            weeklyTeaching = classes
                .SelectMany(c => OrderedSlots(c).Select(s => (Class: c, Slot: s)))
                .OrderBy(x => ScheduleFormatter.GetVietnameseDaySortOrder(x.Slot.DayOfWeek))
                .ThenBy(x => x.Slot.StartTime)
                .ThenBy(x => x.Class.Name, NameComparer)
                .Select(x => new
                {
                    day = x.Slot.DayOfWeek.ToString(),
                    start = FormatTime(x.Slot.StartTime),
                    end = FormatTime(x.Slot.EndTime),
                    className = x.Class.Name,
                    classStartDate = FormatIso(x.Class.StartDate),
                    classEndDate = FormatIso(x.Class.EndDate),
                    reservesTime = AcademicDeliveryPolicy.HasReservationConfiguration(x.Class)
                }).ToList(),
            free
        };
    }

    private static async Task<object> ChoicesAsync(
        AssistantCatalog catalog, List<ClassAssistantDraftEvaluator.MentorInfo> matches, CancellationToken ct)
    {
        var classesByMentor = await catalog.GetActiveClassesByMentorAsync(ct);
        return new
        {
            found = true,
            needsChoice = true,
            totalMatches = matches.Count,
            matches = matches
                .OrderBy(m => m.FullName, NameComparer)
                .ThenBy(m => m.Id)
                .Take(MaxMatches)
                .Select(m => new
                {
                    mentorId = m.Id,
                    fullName = m.FullName,
                    activeClassCount = classesByMentor.GetValueOrDefault(m.Id)?.Count ?? 0
                }).ToList()
        };
    }

    private static IEnumerable<ClassScheduleSlot> OrderedSlots(Class c) =>
        (c.ScheduleSlots ?? [])
        .OrderBy(s => ScheduleFormatter.GetVietnameseDaySortOrder(s.DayOfWeek))
        .ThenBy(s => s.StartTime);

    private static bool Overlaps(TimeOnly start, TimeOnly end, TimeOnly otherStart, TimeOnly otherEnd) =>
        start < otherEnd && end > otherStart;

    /// <summary>A missing date is valid (null); a given one must be exactly yyyy-MM-dd.</summary>
    private static bool TryParseDate(string? text, out DateOnly? date)
    {
        date = null;
        if (text is null) return true;
        if (!DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            return false;
        date = parsed;
        return true;
    }

    private static DateOnly AddDays(DateOnly date, int days) =>
        DateOnly.FromDayNumber(Math.Min(date.DayNumber + days, DateOnly.MaxValue.DayNumber));

    private static string? FormatIso(DateOnly? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string FormatTime(TimeOnly time) => time.ToString("HH:mm", CultureInfo.InvariantCulture);

    private sealed record SessionRow(
        long ClassId, DateOnly Date, TimeOnly Start, TimeOnly End, SessionStatus Status, string ClassName, long? ClassMentorId);
}
