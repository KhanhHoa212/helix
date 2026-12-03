using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// What one chat turn reads from the database over and over: open courses, open programs, the timetable, the active
/// mentors and their workload. Loaded once per turn and shared by the tool session and every evaluator, so a turn with
/// several draft-changing tool calls does not repeat the same queries. It is a snapshot: within a turn it may be a few
/// seconds old, which is acceptable because the confirm commands evaluate again against fresh data before writing.
/// Not thread-safe; a turn uses it sequentially.
/// </summary>
public sealed class AssistantCatalog
{
    private readonly IApplicationDbContext _context;
    private IReadOnlyList<ClassAssistantDraftEvaluator.MentorInfo>? _mentors;
    private Dictionary<long, List<Class>>? _classesByMentor;
    private readonly Dictionary<(DateOnly Start, DateOnly End), Dictionary<long, List<Session>>> _sessionsByRange = new();

    public AssistantCatalog(
        IApplicationDbContext context,
        IReadOnlyList<AssistantCourseOption> openCourses,
        IReadOnlyList<AssistantProgramOption> openPrograms,
        AssistantTimetable timetable)
    {
        _context = context;
        OpenCourses = openCourses;
        OpenPrograms = openPrograms;
        Timetable = timetable;
    }

    public IReadOnlyList<AssistantCourseOption> OpenCourses { get; }

    public IReadOnlyList<AssistantProgramOption> OpenPrograms { get; }

    public AssistantTimetable Timetable { get; }

    public static async Task<AssistantCatalog> LoadAsync(IApplicationDbContext context, CancellationToken ct)
    {
        var courses = await ClassAssistantContextLoader.LoadOpenCoursesAsync(context, ct);
        var programs = await ClassAssistantContextLoader.LoadOpenProgramsAsync(context, ct);
        var timetable = await ClassAssistantContextLoader.LoadTimetableAsync(context, ct);
        return new AssistantCatalog(context, courses, programs, timetable);
    }

    /// <summary>Active mentors. Read on first use, then kept.</summary>
    public async Task<IReadOnlyList<ClassAssistantDraftEvaluator.MentorInfo>> GetActiveMentorsAsync(CancellationToken ct) =>
        _mentors ??= _context.Users is null
            ? []
            : await _context.Users.AsNoTracking()
                .Where(u => u.Role == UserRole.Mentor && u.Status == UserStatus.Active)
                .Select(u => new ClassAssistantDraftEvaluator.MentorInfo(u.Id, u.FullName))
                .ToListAsync(ct);

    /// <summary>Classes that still run, grouped by mentor, for every active mentor. Read on first use, then kept.</summary>
    public async Task<IReadOnlyDictionary<long, List<Class>>> GetActiveClassesByMentorAsync(CancellationToken ct)
    {
        if (_classesByMentor is not null) return _classesByMentor;

        var mentorIds = (await GetActiveMentorsAsync(ct)).Select(m => m.Id).ToList();
        var classes = _context.Classes is null || mentorIds.Count == 0
            ? []
            : await _context.Classes.AsNoTracking().Include(c => c.Course).ThenInclude(c => c.Program)
                .Where(c => c.MentorId != null && mentorIds.Contains(c.MentorId.Value)
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                    && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active
                    && c.StartDate != null && c.EndDate != null && c.ScheduleSlots != null)
                .ToListAsync(ct);
        return _classesByMentor = classes.GroupBy(c => c.MentorId!.Value).ToDictionary(g => g.Key, g => g.ToList());
    }

    /// <summary>
    /// The classes and sessions MentorScheduleConflictChecker looks at for every active mentor: classes that still run
    /// (read once) and non-cancelled sessions inside the date range (read once per range).
    /// </summary>
    public async Task<AssistantMentorWorkload> GetMentorWorkloadAsync(DateOnly start, DateOnly end, CancellationToken ct)
    {
        var classesByMentor = await GetActiveClassesByMentorAsync(ct);
        var mentorIds = (await GetActiveMentorsAsync(ct)).Select(m => m.Id).ToList();

        if (!_sessionsByRange.TryGetValue((start, end), out var sessionsByMentor))
        {
            var sessions = _context.Sessions is null || mentorIds.Count == 0
                ? []
                : await _context.Sessions.AsNoTracking()
                    .Where(s => mentorIds.Contains(s.MentorId) && s.Status != SessionStatus.Cancelled
                        && s.SessionDate >= start && s.SessionDate <= end)
                    .ToListAsync(ct);
            sessionsByMentor = sessions.GroupBy(s => s.MentorId).ToDictionary(g => g.Key, g => g.ToList());
            _sessionsByRange[(start, end)] = sessionsByMentor;
        }

        return new AssistantMentorWorkload(classesByMentor, sessionsByMentor);
    }
}

public sealed record AssistantMentorWorkload(
    IReadOnlyDictionary<long, List<Class>> ClassesByMentor,
    IReadOnlyDictionary<long, List<Session>> SessionsByMentor);
