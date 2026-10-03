using MediatR;

namespace Helix.Application.Features.Notifications.Commands.MarkNotificationAsRead;

public record MarkNotificationAsReadCommand(long Id) : IRequest<bool>;
