using Helix.Application.Common.Responses;
using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversations;

public sealed record GetClassAssistantConversationsQuery(int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<ClassAssistantConversationSummaryDto>>;
