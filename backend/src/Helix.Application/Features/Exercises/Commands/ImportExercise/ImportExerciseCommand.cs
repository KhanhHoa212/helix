using MediatR;

namespace Helix.Application.Features.Exercises.Commands.ImportExercise;

public record ImportExerciseCommand(long AssignmentId, string FileName, long FileSize, Stream Content,
    DateTimeOffset? ExpectedUpdatedAt = null) : IRequest<ExerciseImportResultDto>;

// TotalBatches tells the client how many extraction requests to send, one at a time.
public record ExerciseImportResultDto(DateTimeOffset UpdatedAt, int TotalBatches, int SectionCount);
