using Helix.Application.Features.Notifications.DTOs;
using MediatR;

namespace Helix.Application.Features.Notifications.Queries.GetUnreadNotificationCount;

public record GetUnreadNotificationCountQuery : IRequest<UnreadNotificationCountDto>;
