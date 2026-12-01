using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.Attendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Grades.Queries.GetClassResults;

/// <summary>Results of every current student of a class: assignment work, attendance and follow-up flags.</summary>
public sealed record GetClassResultsQuery(long ClassId) : IRequest<ClassResultsDto>;

public sealed record ClassResultAssignmentDto(long Id, string Title, DateTimeOffset Deadline, decimal MaxScore, string Status);

/// <param name="Status">Returned, Graded, Submitted, Missing (past deadline, nothing submitted) or Open.</param>
public sealed record ClassResultCellDto(long AssignmentId, string Status, decimal? Score, long? SubmissionId, bool Returned);

public sealed record ClassResultAttendanceDto(int Held, int Present, int Absent, int NotRecorded, int AllowedAbsences, int Late = 0, int Excused = 0);

/// <param name="Flags">HighAbsence, NearAbsenceLimit, LowScore and/or MissingWork, most urgent first.</param>
public sealed record ClassResultStudentDto(
    long StudentId,
    string FullName,
    IReadOnlyList<ClassResultCellDto> Cells,
    decimal? AveragePercent,
    int MissingCount,
    int AwaitingGradeCount,
    ClassResultAttendanceDto Attendance,
    IReadOnlyList<string> Flags,
    string? CurrentLevel = null,
    string? LatestLevel = null,
    bool LevelHolding = false);

/// <param name="AbsenceRule">"Course" when the course sets a limit, otherwise "TwentyPercent" of the scheduled sessions.</param>
public sealed record ClassResultsDto(
    long ClassId,
    string ClassName,
    IReadOnlyList<ClassResultAssignmentDto> Assignments,
    IReadOnlyList<ClassResultStudentDto> Students,
    string AbsenceRule,
    int AllowedAbsences,
    decimal LowScorePercent,
    bool AssignmentsTruncated,
    int TotalSessions = 0);

public sealed class GetClassResultsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassResultsQuery, ClassResultsDto>
{
    public const decimal LowScorePercent = 50m;
    private const int MaxAssignments = 40;

    public async Task<ClassResultsDto> Handle(GetClassResultsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var classItem = await context.Classes.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == request.ClassId, cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator)
            && !(actor.Role == UserRole.Mentor && classItem.MentorId == actor.Id))
            throw new ForbiddenAccessException("Class results are outside the user's assigned classes.");

        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var local = now.ToOffset(TimeSpan.FromHours(7));
        var today = DateOnly.FromDateTime(local.DateTime);
        var time = TimeOnly.FromDateTime(local.DateTime);

        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(item => item.ClassId == request.ClassId && item.Status == EnrollmentStatus.Active)
            .Select(item => new { Enrollment = item, item.Student.FullName })
            .ToListAsync(cancellationToken);
        var studentIds = enrollments.Select(item => item.Enrollment.StudentId).ToArray();

        var assignmentRows = await context.Assignments.AsNoTracking()
            .Where(item => item.ClassId == request.ClassId && item.Status != AssignmentStatus.Draft)
            .OrderBy(item => item.Deadline).ThenBy(item => item.Id)
            .Take(MaxAssignments + 1)
            .Select(item => new ClassResultAssignmentDto(item.Id, item.Title, item.Deadline, item.MaxScore, item.Status.ToString()))
            .ToListAsync(cancellationToken);
        var truncated = assignmentRows.Count > MaxAssignments;
        var assignments = assignmentRows.Take(MaxAssignments).ToList();
        var assignmentIds = assignments.Select(item => item.Id).ToArray();

        // Latest real attempt per student and assignment, with its current grade.
        var attempts = await context.Submissions.AsNoTracking()
            .Where(item => assignmentIds.Contains(item.AssignmentId) && studentIds.Contains(item.StudentId)
                && item.Status != SubmissionStatus.NotSubmitted)
            .Select(item => new
            {
                item.Id, item.AssignmentId, item.StudentId, item.AttemptNumber, item.Status,
                Score = item.Grades.Where(grade => grade.IsCurrent).Select(grade => (decimal?)grade.Score).FirstOrDefault()
            })
            .ToListAsync(cancellationToken);
        var latest = attempts
            .GroupBy(item => (item.AssignmentId, item.StudentId))
            .ToDictionary(group => group.Key, group => group.OrderByDescending(item => item.AttemptNumber).First());

        var scheduled = await context.Sessions.AsNoTracking()
            .Where(item => item.ClassId == request.ClassId && item.Status != SessionStatus.Cancelled)
            .Select(item => new { item.Id, item.SessionDate, item.StartTime })
            .ToListAsync(cancellationToken);
        var held = scheduled.Where(item => item.SessionDate < today || item.SessionDate == today && item.StartTime <= time).ToList();
        var heldIds = held.Select(item => item.Id).ToArray();
        var records = await context.AttendanceRecords.AsNoTracking()
            .Where(item => heldIds.Contains(item.SessionId) && studentIds.Contains(item.StudentId))
            .Select(item => new { item.StudentId, item.SessionId, item.Status })
            .ToListAsync(cancellationToken);
        var recordLookup = records.ToLookup(item => item.StudentId);

        var policyLimit = await context.CourseAttendancePolicies.AsNoTracking()
            .Where(item => item.CourseId == classItem.CourseId)
            .Select(item => item.MaxAbsences)
            .SingleOrDefaultAsync(cancellationToken);
        // Same allowance as the Hope School reports when the course sets no limit of its own.
        var allowed = policyLimit ?? (int)Math.Floor(scheduled.Count * 0.2m);
        var rule = policyLimit.HasValue ? "Course" : "TwentyPercent";

        var levels = studentIds.Length > 0
            && context.ResultEstimates is not null
            && context.AssessmentAttempts is not null
            && await context.HasCatalogAuthoringSchemaAsync(cancellationToken)
            ? await CurrentLevels.ForStudentsAsync(context, studentIds, cancellationToken)
            : new Dictionary<long, CurrentLevel>();

        var students = enrollments
            .OrderBy(item => item.FullName).ThenBy(item => item.Enrollment.StudentId)
            .Select(item =>
            {
                var studentId = item.Enrollment.StudentId;
                var cells = assignments.Select(assignment =>
                {
                    if (latest.TryGetValue((assignment.Id, studentId), out var attempt))
                    {
                        var status = attempt.Status switch
                        {
                            SubmissionStatus.Returned => "Returned",
                            SubmissionStatus.Graded => "Graded",
                            _ => "Submitted"
                        };
                        return new ClassResultCellDto(assignment.Id, status, attempt.Score, attempt.Id, attempt.Status == SubmissionStatus.Returned);
                    }
                    return new ClassResultCellDto(assignment.Id, assignment.Deadline <= now ? "Missing" : "Open", null, null, false);
                }).ToList();

                var percents = cells
                    .Where(cell => cell.Score.HasValue)
                    .Select(cell => cell.Score!.Value * 100m / assignments.First(a => a.Id == cell.AssignmentId).MaxScore)
                    .ToList();
                decimal? average = percents.Count > 0 ? Math.Round(percents.Average(), 1) : null;
                var missing = cells.Count(cell => cell.Status == "Missing");
                var awaiting = cells.Count(cell => cell.Status == "Submitted");

                var decisions = recordLookup[studentId].ToDictionary(record => record.SessionId);
                var eligible = held.Count(session => decisions.ContainsKey(session.Id)
                    || AttendanceRoster.Includes(item.Enrollment, AttendanceWindow.StartsAt(session.SessionDate, session.StartTime)));
                var present = decisions.Values.Count(record => record.Status is AttendanceStatus.Present or AttendanceStatus.Late);
                var late = decisions.Values.Count(record => record.Status == AttendanceStatus.Late);
                var excused = decisions.Values.Count(record => record.Status == AttendanceStatus.Excused);
                var absent = decisions.Values.Count(record => record.Status == AttendanceStatus.Absent);

                var flags = new List<string>();
                if (absent > allowed) flags.Add("HighAbsence");
                else if (allowed > 0 && absent == allowed) flags.Add("NearAbsenceLimit");
                if (average is < LowScorePercent) flags.Add("LowScore");
                if (missing > 0) flags.Add("MissingWork");

                var level = levels.GetValueOrDefault(studentId) ?? CurrentLevel.None;

                return new ClassResultStudentDto(studentId, item.FullName, cells, average, missing, awaiting,
                    new ClassResultAttendanceDto(eligible, present, absent, Math.Max(0, eligible - decisions.Count), allowed, late, excused),
                    flags, level.Confirmed, level.Latest, level.Holding);
            })
            .ToList();

        return new ClassResultsDto(classItem.Id, classItem.Name, assignments, students, rule, allowed, LowScorePercent, truncated, scheduled.Count);
    }
}
