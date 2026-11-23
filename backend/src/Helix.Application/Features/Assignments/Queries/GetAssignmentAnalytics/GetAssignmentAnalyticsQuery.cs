using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAnalytics;

public record ScoreBandDto(int FromPercent, int ToPercent, int Count);
public record AssignmentAnalyticsDto(long AssignmentId, int Participants, int Submitted, int Missing, int PendingGrading,
    int GradedNotReturned, int Returned, int Scored, decimal? AverageScore, decimal? LowestScore, decimal? HighestScore,
    decimal MaxScore, IReadOnlyList<ScoreBandDto> Distribution);
public record GetAssignmentAnalyticsQuery(long AssignmentId) : IRequest<AssignmentAnalyticsDto>;
public class GetAssignmentAnalyticsQueryValidator : AbstractValidator<GetAssignmentAnalyticsQuery>
{
    public GetAssignmentAnalyticsQueryValidator() => RuleFor(x => x.AssignmentId).GreaterThan(0);
}
public class GetAssignmentAnalyticsQueryHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<GetAssignmentAnalyticsQuery, AssignmentAnalyticsDto>
{
    public async Task<AssignmentAnalyticsDto> Handle(GetAssignmentAnalyticsQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var assignment = await context.Assignments.AsNoTracking().Where(a => a.Id == request.AssignmentId)
            .Select(a => new { a.ClassId, a.Class.MentorId, a.MaxScore }).SingleOrDefaultAsync(token)
            ?? throw new NotFoundException("Assignment", request.AssignmentId);
        AssignmentAccess.RequireAssignedMentor(actor, assignment.MentorId);
        var latest = context.Submissions.AsNoTracking().Where(s => s.AssignmentId == request.AssignmentId
            && !context.Submissions.Any(n => n.AssignmentId == s.AssignmentId && n.StudentId == s.StudentId && n.AttemptNumber > s.AttemptNumber));
        var submitted = latest.Where(s => s.Status != SubmissionStatus.NotSubmitted);
        var states = await submitted.GroupBy(s => s.Status).Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(token);
        var missing = await context.Users.CountAsync(u => u.Role == UserRole.Student
            && context.Enrollments.Any(e => e.ClassId == assignment.ClassId && e.StudentId == u.Id && e.Status == EnrollmentStatus.Active)
            && !submitted.Any(s => s.StudentId == u.Id), token);
        var ids = submitted.Where(s => s.Status == SubmissionStatus.Graded || s.Status == SubmissionStatus.Returned).Select(s => s.Id);
        var scores = await context.Grades.AsNoTracking().Where(g => g.IsCurrent && ids.Contains(g.SubmissionId)).Select(g => g.Score).ToListAsync(token);
        var count = states.Sum(s => s.Count);
        int State(SubmissionStatus status) => states.Where(s => s.Status == status).Sum(s => s.Count);
        var bands = Enumerable.Range(0, 10).Select(i => new ScoreBandDto(i * 10, (i + 1) * 10,
            assignment.MaxScore <= 0 ? 0 : scores.Count(score => Math.Clamp((int)(score / assignment.MaxScore * 10), 0, 9) == i))).ToList();
        return new(request.AssignmentId, count + missing, count, missing, State(SubmissionStatus.Submitted) + State(SubmissionStatus.Late),
            State(SubmissionStatus.Graded), State(SubmissionStatus.Returned), scores.Count,
            scores.Count == 0 ? null : Math.Round(scores.Average(), 2, MidpointRounding.AwayFromZero),
            scores.Count == 0 ? null : scores.Min(), scores.Count == 0 ? null : scores.Max(), assignment.MaxScore, bands);
    }
}
