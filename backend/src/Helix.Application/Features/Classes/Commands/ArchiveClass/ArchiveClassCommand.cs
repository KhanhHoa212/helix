using MediatR;

namespace Helix.Application.Features.Classes.Commands.ArchiveClass;

public record ArchiveClassCommand(long Id) : IRequest<bool>;
