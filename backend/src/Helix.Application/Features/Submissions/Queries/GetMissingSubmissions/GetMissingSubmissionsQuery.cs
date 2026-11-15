using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Queries.GetMissingSubmissions;

public record MissingSubmissionDto(long StudentId, string StudentName);
public record GetMissingSubmissionsQuery(long AssignmentId, int PageNumber = 1, int PageSize = 10, string? Search = null)
    : IRequest<PagedResponse<MissingSubmissionDto>>;
public class GetMissingSubmissionsQueryValidator : AbstractValidator<GetMissingSubmissionsQuery>
{
    public GetMissingSubmissionsQueryValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.Search).MaximumLength(100);
    }
}
public class GetMissingSubmissionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetMissingSubmissionsQuery, PagedResponse<MissingSubmissionDto>>
{
    public async Task<PagedResponse<MissingSubmissionDto>> Handle(GetMissingSubmissionsQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        var assignment = await context.Assignments.AsNoTracking().Where(a => a.Id == request.AssignmentId)
            .Select(a => new { a.ClassId, a.Class.MentorId }).SingleOrDefaultAsync(token)
            ?? throw new NotFoundException("Assignment", request.AssignmentId);
        if (actor.Role != UserRole.Mentor || assignment.MentorId != actor.Id)
            throw new ForbiddenAccessException("Only the assigned mentor may view missing submissions.");
        var students = context.Users.AsNoTracking().Where(u => u.Role == UserRole.Student
            && context.Enrollments.Any(e => e.ClassId == assignment.ClassId && e.StudentId == u.Id && e.Status == EnrollmentStatus.Active)
            && (context.Submissions.Where(s => s.AssignmentId == request.AssignmentId && s.StudentId == u.Id)
                .OrderByDescending(s => s.AttemptNumber).Select(s => (SubmissionStatus?)s.Status).FirstOrDefault() ?? SubmissionStatus.NotSubmitted) == SubmissionStatus.NotSubmitted);
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var search = request.Search.Trim().ToLowerInvariant();
            students = students.Where(u => u.FullName.ToLower().Contains(search));
        }
        var count = await students.CountAsync(token);
        var rows = await students.OrderBy(u => u.FullName).ThenBy(u => u.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(u => new MissingSubmissionDto(u.Id, u.FullName)).ToListAsync(token);
        return new() { Items = rows, TotalCount = count, PageNumber = request.PageNumber, PageSize = request.PageSize };
    }
}
