using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Queries.GetExerciseAudio;

public record GetExerciseAudioQuery(long AssignmentId, string? QuestionId, string? StorageKey = null) : IRequest<string>;
public class GetExerciseAudioQueryValidator : AbstractValidator<GetExerciseAudioQuery>
{
    public GetExerciseAudioQueryValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.QuestionId).MaximumLength(64);
        RuleFor(x => x.StorageKey).MaximumLength(500);
        RuleFor(x => x).Must(x => !string.IsNullOrWhiteSpace(x.QuestionId) ^ !string.IsNullOrWhiteSpace(x.StorageKey))
            .WithMessage("Choose one question audio reference.");
    }
}
public class GetExerciseAudioQueryHandler(IApplicationDbContext context, ICurrentUserService user, IFileStorageService storage)
    : IRequestHandler<GetExerciseAudioQuery, string>
{
    public async Task<string> Handle(GetExerciseAudioQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, cancellationToken);
        string key;
        if (actor.Role == UserRole.Mentor)
        {
            var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, true, cancellationToken);
            key = request.StorageKey ?? ExerciseJson.Draft(assignment.Exercise?.DraftJson).Questions
                .SingleOrDefault(q => q.Id == request.QuestionId)?.Audio?.StorageKey
                ?? throw new NotFoundException("Question audio", request.QuestionId ?? "");
            var attachment = await context.AssignmentAttachments.AsNoTracking()
                .SingleOrDefaultAsync(a => a.AssignmentId == assignment.Id && a.FileUrl == key, cancellationToken);
            if (attachment is null || ExerciseAudio.ContentType(attachment.FileName) is null)
                throw new NotFoundException("Question audio", request.QuestionId ?? "");
        }
        else if (actor.Role == UserRole.Student)
        {
            if (request.StorageKey is not null) throw new ForbiddenAccessException("Students must request audio through a published question.");
            var (assignment, _) = await ExerciseAccess.StudentAsync(context, user, request.AssignmentId, cancellationToken);
            key = ExerciseJson.Draft(assignment.Exercise!.DraftJson).Questions.SingleOrDefault(q => q.Id == request.QuestionId)?.Audio?.StorageKey
                ?? throw new NotFoundException("Question audio", request.QuestionId ?? "");
        }
        else throw new ForbiddenAccessException("This exercise audio is outside your allowed scope.");
        return await storage.GetPresignedUrlAsync(key, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
