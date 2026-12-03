using System.Globalization;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Who can teach a planned class: the conflict reasoning of <see cref="MentorScheduleConflictChecker"/> applied to every
/// active mentor, loaded once. Shared by the draft evaluator (mentor choices) and the mentor search of the review card,
/// so both answer the same way.
/// </summary>
internal sealed class MentorAvailability
{
    private static readonly StringComparer NameComparer =
        StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), ignoreCase: true);

    private readonly Class _candidate;
    private readonly IReadOnlyDictionary<long, List<Class>> _classesByMentor;
    private readonly IReadOnlyDictionary<long, List<Session>> _sessionsByMentor;

    private MentorAvailability(IReadOnlyList<ClassAssistantDraftEvaluator.MentorInfo> mentors, Class candidate,
        AssistantMentorWorkload workload)
    {
        Mentors = mentors;
        _candidate = candidate;
        _classesByMentor = workload.ClassesByMentor;
        _sessionsByMentor = workload.SessionsByMentor;
    }

    public IReadOnlyList<ClassAssistantDraftEvaluator.MentorInfo> Mentors { get; }

    public static async Task<MentorAvailability> LoadAsync(AssistantCatalog catalog, DateOnly start, DateOnly end,
        IReadOnlyList<ClassScheduleSlot> slots, ProgramStatus programStatus, CancellationToken ct)
    {
        // A throw-away candidate, never attached to the context (same shape as ReservationCandidate). It carries the
        // planned sessions, as ClassSessionGenerationCore does at confirm time: without them a class whose program is
        // still Draft has no recurring reservation, and every mentor would look free.
        var candidate = new Class
        {
            Status = ClassStatus.Upcoming,
            StartDate = start,
            EndDate = end,
            ScheduleSlots = slots.ToList(),
            Sessions = ClassAssistantSchedule.PlannedSessions(start, end, slots.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime))),
            Course = new Course { Status = CourseStatus.Active, Program = new Helix.Domain.Entities.Program { Status = programStatus } }
        };

        var mentors = await catalog.GetActiveMentorsAsync(ct);
        // Same filters as MentorScheduleConflictChecker.EnsureAsync, loaded once for every active mentor.
        var workload = await catalog.GetMentorWorkloadAsync(start, end, ct);
        return new MentorAvailability(mentors, candidate, workload);
    }

    /// <summary>The reason this mentor cannot teach the planned class, or null when free.</summary>
    public string? ConflictOf(long mentorId) => MentorScheduleConflictChecker.FindReason(_candidate,
        _classesByMentor.GetValueOrDefault(mentorId) ?? [], _sessionsByMentor.GetValueOrDefault(mentorId) ?? []);

    /// <summary>Classes that still run for this mentor.</summary>
    public int ActiveClassCount(long mentorId) => _classesByMentor.GetValueOrDefault(mentorId)?.Count ?? 0;

    /// <summary>Free mentors, fewest running classes first, then by name.</summary>
    public IEnumerable<ClassAssistantDraftEvaluator.MentorInfo> FreeMentors(IEnumerable<ClassAssistantDraftEvaluator.MentorInfo> source) => source
        .Where(m => ConflictOf(m.Id) is null)
        .OrderBy(m => ActiveClassCount(m.Id))
        .ThenBy(m => m.FullName, NameComparer);

    public static StringComparer Names => NameComparer;
}
