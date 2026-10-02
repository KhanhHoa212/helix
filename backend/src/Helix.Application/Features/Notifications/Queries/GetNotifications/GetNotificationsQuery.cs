using Helix.Application.Common.Responses;
using Helix.Application.Features.Notifications.DTOs;
using MediatR;

namespace Helix.Application.Features.Notifications.Queries.GetNotifications;

public record GetNotificationsQuery(
    string? Category = null,
    bool? IsRead = null,
    int PageNumber = 1,
    int PageSize = 20) : IRequest<PagedResponse<NotificationDto>>;
