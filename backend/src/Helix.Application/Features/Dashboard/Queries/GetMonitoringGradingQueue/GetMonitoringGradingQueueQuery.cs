using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue;

public record MonitoringQueueRowDto(
    long SubmissionId, long AssignmentId, string AssignmentName,
    long ClassId, string ClassName, string CourseName, string ProgramName,
    long StudentId, string StudentName, string? MentorName,
    DateTimeOffset Deadline, DateTimeOffset? SubmittedAt, string State);

public record MonitoringQueueDto(DateTime AsOfUtc, PagedResponse<MonitoringQueueRowDto> Rows);

public record GetMonitoringGradingQueueQuery : MonitoringScope, IRequest<MonitoringQueueDto>, IMonitoringReadRequest
{
    public GetMonitoringGradingQueueQuery() { }
    internal GetMonitoringGradingQueueQuery(MonitoringScope scope) : base(scope) { }
    public long? MentorId { get; init; }
    public string State { get; init; } = "All";
}

public class GetMonitoringGradingQueueValidator : MonitoringScopeValidator<GetMonitoringGradingQueueQuery>
{
    public GetMonitoringGradingQueueValidator()
    {
        RuleFor(x => x.MentorId).GreaterThan(0).When(x => x.MentorId.HasValue);
        RuleFor(x => x.State).Must(s => s is "All" or "AwaitingGrade" or "Unreleased");
    }
}

public class GetMonitoringGradingQueueHandler(
    IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<GetMonitoringGradingQueueQuery, MonitoringQueueDto>
{
    public async Task<MonitoringQueueDto> Handle(GetMonitoringGradingQueueQuery query, CancellationToken ct)
    {
        if (query.HopeAudience)
            throw new ForbiddenAccessException("The current grading queue is coordinator-only.");

        var evaluatedAt = clock.UtcNow;
        await MonitoringQueries.AuthorizeAsync(db, user, query, ct);
        await MonitoringQueries.ValidateHierarchyAsync(db, query, ct);

        // This queue is current and all-time; it never exposes an unreleased grade.
        var rows = LearningMonitoringQueries.CurrentGradingQueue(db, query, evaluatedAt)
            .Where(s => !s.Grades.Any(g => g.IsCurrent) || s.Status != SubmissionStatus.Returned);
        if (query.MentorId.HasValue)
            rows = rows.Where(s => s.Assignment.Class.MentorId == query.MentorId);
        if (query.State == "AwaitingGrade")
            rows = rows.Where(s => !s.Grades.Any(g => g.IsCurrent));
        if (query.State == "Unreleased")
            rows = rows.Where(s => s.Status != SubmissionStatus.Returned && s.Grades.Any(g => g.IsCurrent));

        var total = await rows.CountAsync(ct);
        var items = await rows.OrderBy(s => s.Assignment.Deadline).ThenBy(s => s.Id)
            .Skip((query.PageNumber - 1) * query.PageSize).Take(query.PageSize)
            .Select(s => new MonitoringQueueRowDto(
                s.Id, s.AssignmentId, s.Assignment.Title, s.Assignment.ClassId,
                s.Assignment.Class.Name, s.Assignment.Class.Course.Name,
                s.Assignment.Class.Course.Program.Name, s.StudentId, s.Student.FullName,
                s.Assignment.Class.Mentor == null ? null : s.Assignment.Class.Mentor.FullName,
                s.Assignment.Deadline, s.SubmittedAt,
                s.Grades.Any(g => g.IsCurrent) ? "Unreleased" : "AwaitingGrade"))
            .ToListAsync(ct);
        return new(evaluatedAt, new()
        {
            Items = items, TotalCount = total, PageNumber = query.PageNumber, PageSize = query.PageSize
        });
    }
}
