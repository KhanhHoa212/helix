using MediatR;

namespace Helix.Application.Features.Classes.Commands.DeleteClass;

public record DeleteClassCommand(long Id) : IRequest<bool>;
