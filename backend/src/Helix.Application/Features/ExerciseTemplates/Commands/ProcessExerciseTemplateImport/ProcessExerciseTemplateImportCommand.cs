using MediatR;

namespace Helix.Application.Features.ExerciseTemplates.Commands.ProcessExerciseTemplateImport;

public record ProcessExerciseTemplateImportCommand(long TemplateId) : IRequest;
