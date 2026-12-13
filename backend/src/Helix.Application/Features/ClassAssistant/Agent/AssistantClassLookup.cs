using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Agent;

/// <summary>
/// Read-only lookup behind the <c>get_class_details</c> tool: finds one class by id or by a fuzzy name and returns a
/// summary that never contains students, mentor contact data or private session fields.
/// </summary>
internal static class AssistantClassLookup
{
    public const int MaxMatches = 8;
    public const int MaxQueryLength = 100;
    private const int NextSessionCount = 3;

    public static async Task<object> RunAsync(
        IApplicationDbContext context, DateTime utcNow, long? classId, string? nameQuery, CancellationToken ct)
    {
        if (classId is null && string.IsNullOrWhiteSpace(nameQuery))
            return new { error = "Pass nameQuery or classId." };

        if (classId is { } id)
            return await DetailsAsync(context, utcNow, id, ct);

        var query = nameQuery!.Trim();
        if (query.Length > MaxQueryLength) query = query[..MaxQueryLength];
        var key = Key(query);
        if (key.Length == 0) return new { found = false };

        var index = await context.Classes.AsNoTracking()
            .OrderBy(c => c.Id)
            .Select(c => new ClassRow(
                c.Id,
                c.Name,
                c.Status,
                c.StartDate,
                c.EndDate,
                c.Course.Name,
                c.Course.Program.Name,
                c.Mentor != null ? c.Mentor.FullName : null))
            .ToListAsync(ct);

        var tiers = new Func<ClassRow, bool>[]
        {
            row => Key(row.Name) == key,
            row => AssistantText.MatchesQuery(row.Name, key),
            row => AssistantText.MatchScore(row.Name, key) > 0
        };

        List<ClassRow> matches = [];
        foreach (var tier in tiers)
        {
            matches = index.Where(tier).ToList();
            if (matches.Count > 0) break;
        }

        if (matches.Count == 0) return new { found = false };

        var ordered = matches
            .OrderByDescending(row => AssistantText.MatchScore(row.Name, key))
            .ThenBy(row => StatusRank(row.Status))
            .ThenBy(row => row.StartDate is null)
            .ThenByDescending(row => row.StartDate)
            .ThenBy(row => row.Id)
            .ToList();

        if (ordered.Count == 1)
            return await DetailsAsync(context, utcNow, ordered[0].Id, ct);

        return new
        {
            found = true,
            needsChoice = true,
            totalMatches = ordered.Count,
            matches = ordered.Take(MaxMatches).Select(row => new
            {
                classId = row.Id,
                name = row.Name,
                courseName = row.CourseName,
                programName = row.ProgramName,
                status = row.Status.ToString(),
                startDate = FormatIso(row.StartDate),
                endDate = FormatIso(row.EndDate),
                mentorName = row.MentorName
            }).ToList()
        };
    }

    private static async Task<object> DetailsAsync(IApplicationDbContext context, DateTime utcNow, long id, CancellationToken ct)
    {
        var (today, now) = AcademicDeliveryPolicy.LocalTime(utcNow);
        var row = await context.Classes.AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.Status,
                CourseName = c.Course.Name,
                ProgramName = c.Course.Program.Name,
                c.StartDate,
                c.EndDate,
                c.ScheduleSlots,
                MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                MentorActive = c.Mentor != null && c.Mentor.Role == UserRole.Mentor && c.Mentor.Status == UserStatus.Active,
                c.Capacity,
                ActiveStudents = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                SessionsTotal = c.Sessions.Count,
                SessionsDone = c.Sessions.Count(s => s.Status == SessionStatus.Done),
                SessionsUpcoming = c.Sessions.Count(s => s.Status == SessionStatus.Upcoming),
                SessionsCancelled = c.Sessions.Count(s => s.Status == SessionStatus.Cancelled),
                NextSessions = c.Sessions
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > now)))
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .ThenBy(s => s.Id)
                    .Take(NextSessionCount)
                    .Select(s => new
                    {
                        s.SessionDate,
                        s.StartTime,
                        s.EndTime,
                        SubstituteMentorName = s.MentorId != c.MentorId && s.Mentor != null ? s.Mentor.FullName : null
                    })
                    .ToList()
            })
            .FirstOrDefaultAsync(ct);

        if (row is null) return new { found = false };

        return new
        {
            found = true,
            @class = new
            {
                classId = row.Id,
                name = row.Name,
                status = row.Status.ToString(),
                courseName = row.CourseName,
                programName = row.ProgramName,
                startDate = FormatIso(row.StartDate),
                endDate = FormatIso(row.EndDate),
                weeklySlots = (row.ScheduleSlots ?? [])
                    .OrderBy(s => ScheduleFormatter.GetVietnameseDaySortOrder(s.DayOfWeek))
                    .ThenBy(s => s.StartTime)
                    .Select(s => new
                    {
                        day = s.DayOfWeek.ToString(),
                        start = FormatTime(s.StartTime),
                        end = FormatTime(s.EndTime)
                    })
                    .ToList(),
                mentorName = row.MentorName,
                mentorActive = row.MentorActive,
                capacity = row.Capacity,
                activeStudents = row.ActiveStudents,
                sessions = new
                {
                    total = row.SessionsTotal,
                    done = row.SessionsDone,
                    upcoming = row.SessionsUpcoming,
                    cancelled = row.SessionsCancelled
                },
                nextSessions = row.NextSessions.Select(s => new
                {
                    date = FormatIso(s.SessionDate),
                    start = FormatTime(s.StartTime),
                    end = FormatTime(s.EndTime),
                    substituteMentorName = s.SubstituteMentorName
                }).ToList(),
                periodProgress = AcademicPeriodPolicy.Progress(row.StartDate, row.EndDate, utcNow).ToString()
            }
        };
    }

    /// <summary>Folded words of a class name without the generic words "lop" and "class".</summary>
    private static string Key(string? text) =>
        string.Join(' ', AssistantText.Words(text).Where(w => w is not ("lop" or "class")));

    private static int StatusRank(ClassStatus status) => status switch
    {
        ClassStatus.InProgress => 0,
        ClassStatus.Upcoming => 1,
        ClassStatus.Completed => 2,
        _ => 3
    };

    private static string? FormatIso(DateOnly? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string FormatTime(TimeOnly time) => time.ToString("HH:mm", CultureInfo.InvariantCulture);

    private sealed record ClassRow(
        long Id, string Name, ClassStatus Status, DateOnly? StartDate, DateOnly? EndDate,
        string CourseName, string ProgramName, string? MentorName);
}
