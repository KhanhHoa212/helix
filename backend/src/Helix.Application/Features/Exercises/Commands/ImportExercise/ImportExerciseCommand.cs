using MediatR;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

public record ImportExerciseCommand(long AssignmentId, string FileName, long FileSize, Stream Content,
    DateTimeOffset? ExpectedUpdatedAt = null) : IRequest<DateTimeOffset>;
