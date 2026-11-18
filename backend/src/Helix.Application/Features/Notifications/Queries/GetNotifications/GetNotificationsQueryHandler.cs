using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Notifications.Queries.GetNotifications;

public class GetNotificationsQueryHandler : IRequestHandler<GetNotificationsQuery, PagedResponse<NotificationDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetNotificationsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<NotificationDto>> Handle(GetNotificationsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var query = _context.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == actor.Id);

        if (request.IsRead.HasValue)
        {
            query = query.Where(n => n.IsRead == request.IsRead.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.Category) && !request.Category.Trim().Equals(NotificationCategories.All, StringComparison.OrdinalIgnoreCase))
        {
            var category = request.Category.Trim().ToLowerInvariant();
            query = category switch
            {
                NotificationCategories.Classes => query.Where(n =>
                    n.Type == NotificationType.Enrollment ||
                    n.Type == NotificationType.SessionChanged ||
                    n.Type == NotificationType.SessionCancelled ||
                    n.Type == NotificationType.MaterialAdded ||
                    n.Type == NotificationType.MentorAssigned),
                NotificationCategories.Assignments => query.Where(n =>
                    n.Type == NotificationType.NewAssignment ||
                    n.Type == NotificationType.GradeReturned ||
                    n.Type == NotificationType.DeadlineReminder ||
                    n.Type == NotificationType.SubmissionReceived ||
                    n.Type == NotificationType.AssignmentScheduleFailed),
                NotificationCategories.System => query.Where(n => n.Type == NotificationType.System),
                _ => query // Unreachable: the validator rejects unknown categories.
            };
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var offset = (long)(request.PageNumber - 1) * request.PageSize;

        var items = offset >= totalCount ? [] : await query
            .OrderByDescending(n => n.CreatedAt)
            .ThenByDescending(n => n.Id)
            .Skip((int)offset)
            .Take(request.PageSize)
            .Select(n => new NotificationDto
            {
                Id = n.Id,
                Type = n.Type,
                Title = n.Title,
                Content = n.Content,
                LinkUrl = n.LinkUrl,
                IsRead = n.IsRead,
                CreatedAt = n.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return new PagedResponse<NotificationDto>
        {
            Items = items,
            TotalCount = totalCount,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize
        };
    }
}
