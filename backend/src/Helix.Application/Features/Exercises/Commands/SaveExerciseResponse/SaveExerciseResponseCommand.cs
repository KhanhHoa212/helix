using Helix.Application.Features.Exercises.DTOs;
using MediatR;

namespace Helix.Application.Features.Exercises.Commands.SaveExerciseResponse;

public record SaveExerciseResponseCommand(long AssignmentId, IReadOnlyList<ExerciseAnswerDto> Answers, DateTimeOffset? ExpectedUpdatedAt) : IRequest<DateTimeOffset>;
