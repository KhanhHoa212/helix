using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionById;

public class GetSubmissionByIdQueryHandler : IRequestHandler<GetSubmissionByIdQuery, SubmissionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSubmissionByIdQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SubmissionDto> Handle(GetSubmissionByIdQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var row = await _context.Submissions.AsNoTracking()
            .Where(item => item.Id == request.SubmissionId)
            .Select(item => new
            {
                Submission = item,
                AssignmentTitle = item.Assignment.Title,
                MentorId = item.Assignment.Class.MentorId,
                ExerciseDraftJson = item.Assignment.Exercise == null ? null : item.Assignment.Exercise.DraftJson,
                StudentName = item.Student.FullName,
                Files = item.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
                CurrentGrade = item.Grades.Where(grade => grade.IsCurrent)
                    .Select(grade => new SubmissionGradeDto(
                        grade.Id, grade.Score, grade.Feedback, grade.ChangeReason, grade.GradedAt))
                    .SingleOrDefault()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (row is null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        var isOwner = actor.Role == UserRole.Student && row.Submission.StudentId == actor.Id;
        var isAssignedMentor = actor.Role == UserRole.Mentor && row.MentorId == actor.Id;
        if (!isOwner && !isAssignedMentor)
        {
            throw new ForbiddenAccessException("The submission is outside the user's allowed scope.");
        }

        var visibleGrade = isAssignedMentor || row.Submission.Status == SubmissionStatus.Returned
            ? row.CurrentGrade
            : null;

        return new SubmissionDto(
            row.Submission.Id,
            row.Submission.AssignmentId,
            row.AssignmentTitle,
            row.Submission.StudentId,
            row.StudentName,
            row.Submission.AttemptNumber,
            SubmissionAnswerText.ForRead(row.Submission.TextResponse, row.Submission.ExerciseAnswersJson, row.ExerciseDraftJson),
            row.Submission.SubmittedAt,
            row.Submission.Status,
            row.Files,
            visibleGrade,
            row.Submission.CreatedAt,
            row.Submission.UpdatedAt)
        {
            ExerciseSuggestedScore = isAssignedMentor ? row.Submission.ExerciseSuggestedScore : null
        };
    }
}
