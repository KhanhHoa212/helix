using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.Exercises.Commands.RetryExercise;

public record RetryExerciseCommand(long AssignmentId, DateTimeOffset ExpectedUpdatedAt) : IRequest;
public class RetryExerciseCommandValidator : AbstractValidator<RetryExerciseCommand>
{
    public RetryExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
    }
}
public class RetryExerciseCommandHandler(IApplicationDbContext context, ICurrentUserService user, IExercisePdfService pdf) : IRequestHandler<RetryExerciseCommand>
{
    public async Task Handle(RetryExerciseCommand request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, false, cancellationToken);
        ExerciseAccess.RequireDraft(assignment);
        var exercise = ExerciseAccess.Required(assignment);
        ExerciseAccess.RequireVersion(exercise, request.ExpectedUpdatedAt);
        var isWord = string.Equals(Path.GetExtension(exercise.SourceName), ".docx", StringComparison.OrdinalIgnoreCase);
        if ((!isWord && !pdf.IsConfigured) || exercise.Status != "failed") throw new ConflictException("Only a failed import with an available converter can be retried.");
        exercise.Status = "queued";
        exercise.Failure = null;
        exercise.ProcessingStartedAt = null;
        await ExerciseAccess.SaveAsync(context, cancellationToken);
    }
}
