using MediatR;

namespace Helix.Application.Features.Programs.Commands.ArchiveProgram;

public record ArchiveProgramCommand(long Id) : IRequest<bool>;
