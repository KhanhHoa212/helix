using Helix.Application.Features.Exercises.DTOs;
using MediatR;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public record SaveExerciseCommand(long AssignmentId, DateTimeOffset ExpectedUpdatedAt, ExerciseDraftDto Draft, bool Approve) : IRequest;
