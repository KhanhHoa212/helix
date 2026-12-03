using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversation;

public sealed record GetClassAssistantConversationQuery(long Id, string? Language = null) : IRequest<ClassAssistantConversationDto>;
