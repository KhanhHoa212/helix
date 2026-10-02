using MediatR;

namespace Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;

// Internal worker command. Intentionally not exposed by any controller.
public record ProcessExerciseImportCommand(long ExerciseId) : IRequest;
