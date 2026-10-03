using MediatR;

namespace Helix.Application.Features.Exercises.Commands.RetryExercise;

public record RetryExerciseCommand(long AssignmentId, DateTimeOffset ExpectedUpdatedAt) : IRequest;
