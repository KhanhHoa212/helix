using MediatR;

namespace Helix.Application.Features.Programs.Commands.RestoreProgram;

public record RestoreProgramCommand(long Id) : IRequest<bool>;
