using MediatR;

namespace Helix.Application.Features.Programs.Commands.DeleteProgram;

public record DeleteProgramCommand(long Id) : IRequest<bool>;
