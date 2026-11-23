using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.Application.Features.Grades.Comments;

public record SubmissionCommentDto(long Id, long UserId, string AuthorName, UserRole AuthorRole, string Text, DateTimeOffset CreatedAt);
public record GetSubmissionCommentsQuery(long SubmissionId, int PageNumber = 1, int PageSize = 10) : IRequest<PagedResponse<SubmissionCommentDto>>;
public record PostSubmissionCommentCommand(long SubmissionId, string Text) : IRequest<SubmissionCommentDto>;

public class GetSubmissionCommentsQueryValidator : AbstractValidator<GetSubmissionCommentsQuery>
{
    public GetSubmissionCommentsQueryValidator()
    {
        RuleFor(x => x.SubmissionId).GreaterThan(0);
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 50);
    }
}
public class PostSubmissionCommentCommandValidator : AbstractValidator<PostSubmissionCommentCommand>
{
    public PostSubmissionCommentCommandValidator()
    {
        RuleFor(x => x.SubmissionId).GreaterThan(0);
        RuleFor(x => x.Text).NotEmpty().MaximumLength(2000);
    }
}
internal static class SubmissionCommentAccess
{
    public static async Task<(Submission Submission, AuthenticatedActor Actor)> RequireAsync(
        IApplicationDbContext context, ICurrentUserService user, long id, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var submission = await context.Submissions.AsNoTracking().Include(s => s.Assignment).ThenInclude(a => a.Class)
            .SingleOrDefaultAsync(s => s.Id == id, token) ?? throw new NotFoundException(nameof(Submission), id);
        if (!(actor.Role == UserRole.Student && submission.StudentId == actor.Id
            || actor.Role == UserRole.Mentor && submission.Assignment.Class.MentorId == actor.Id))
            throw new ForbiddenAccessException("This submission discussion is outside your allowed scope.");
        if (submission.Status != SubmissionStatus.Returned)
            throw new ConflictException("Discussion opens after the grade has been returned.");
        return (submission, actor);
    }
}
public class GetSubmissionCommentsQueryHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<GetSubmissionCommentsQuery, PagedResponse<SubmissionCommentDto>>
{
    public async Task<PagedResponse<SubmissionCommentDto>> Handle(GetSubmissionCommentsQuery request, CancellationToken token)
    {
        await SubmissionCommentAccess.RequireAsync(context, user, request.SubmissionId, token);
        var query = context.GradeComments.AsNoTracking().Where(c => c.SubmissionId == request.SubmissionId);
        var count = await query.CountAsync(token);
        var rows = await query.OrderBy(c => c.CreatedAt).ThenBy(c => c.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(c => new SubmissionCommentDto(c.Id, c.UserId, c.User.FullName, c.User.Role, c.CommentText, c.CreatedAt)).ToListAsync(token);
        return new() { Items = rows, TotalCount = count, PageNumber = request.PageNumber, PageSize = request.PageSize };
    }
}
public class PostSubmissionCommentCommandHandler(IApplicationDbContext context, ICurrentUserService user,
    IDateTimeService clock, IAppNotificationPublisher publisher) : IRequestHandler<PostSubmissionCommentCommand, SubmissionCommentDto>
{
    public async Task<SubmissionCommentDto> Handle(PostSubmissionCommentCommand request, CancellationToken token)
    {
        var (submission, actor) = await SubmissionCommentAccess.RequireAsync(context, user, request.SubmissionId, token);
        var text = request.Text.Trim();
        if (text.Length is 0 or > 2000) throw new ValidationException("Text", "Enter a comment up to 2000 characters.");
        var mentorId = submission.Assignment.Class.MentorId ?? throw new ConflictException("This class has no assigned mentor to receive the comment.");
        var author = await context.Users.AsNoTracking().Where(u => u.Id == actor.Id).Select(u => u.FullName).SingleAsync(token);
        var comment = new GradeComment
        {
            SubmissionId = submission.Id,
            UserId = actor.Id,
            CommentText = text,
            CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc))
        };
        context.GradeComments.Add(comment);
        var isStudent = actor.Role == UserRole.Student;
        // Typed by audience so both land under the "assignments" filter rather than "system".
        publisher.Enqueue(isStudent ? mentorId : submission.StudentId,
            isStudent ? NotificationType.SubmissionReceived : NotificationType.GradeReturned,
            isStudent ? "Học sinh đã bình luận về bài nộp" : "Giảng viên đã trả lời bình luận",
            submission.Assignment.Title,
            isStudent ? $"/mentor/grading?classId={submission.Assignment.ClassId}&assignmentId={submission.AssignmentId}"
                : $"/student/assignments/{submission.AssignmentId}");
        await context.SaveChangesAsync(token);
        await publisher.DispatchQueuedRealtimeAsync(token);
        return new(comment.Id, actor.Id, author, actor.Role, comment.CommentText, comment.CreatedAt);
    }
}
