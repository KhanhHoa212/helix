using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversations;

public sealed class GetClassAssistantConversationsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetClassAssistantConversationsQuery, PagedResponse<ClassAssistantConversationSummaryDto>>
{
    public async Task<PagedResponse<ClassAssistantConversationSummaryDto>> Handle(
        GetClassAssistantConversationsQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        // Only the caller's own, still visible conversations: not deleted, content not purged.
        var visible = context.AssistantConversations.AsNoTracking()
            .Where(c => c.UserId == actor.Id && c.DeletedAt == null && c.ContentPurgedAt == null);

        var total = await visible.CountAsync(cancellationToken);
        var items = await visible
            .OrderByDescending(c => c.LastMessageAt).ThenByDescending(c => c.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(c => new ClassAssistantConversationSummaryDto(c.Id, c.Title, c.Status, c.CreatedClassId,
                c.ClassCreatedAt != null && c.CreatedClassId == null, c.LastMessageAt))
            .ToListAsync(cancellationToken);

        return new PagedResponse<ClassAssistantConversationSummaryDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = total
        };
    }
}
