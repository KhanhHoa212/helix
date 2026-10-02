using Helix.Application.Features.Exercises.DTOs;
using MediatR;

namespace Helix.Application.Features.Exercises.Queries.GetStudentExercise;

public record GetStudentExerciseQuery(long AssignmentId) : IRequest<StudentExerciseDto>;
