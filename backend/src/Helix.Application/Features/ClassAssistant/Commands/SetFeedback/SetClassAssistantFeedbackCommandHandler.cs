using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.SetFeedback;

public sealed class SetClassAssistantFeedbackCommandHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<SetClassAssistantFeedbackCommand, ClassAssistantFeedbackResultDto>
{
    public async Task<ClassAssistantFeedbackResultDto> Handle(SetClassAssistantFeedbackCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        // Read only: the vote and the conversation counters are written by one atomic statement below, so the tracked
        // conversation is never modified and its UpdatedAt (the version every chat turn and confirm button checks) stays.
        var message = await context.AssistantMessages.AsNoTracking().Include(m => m.Conversation)
            .FirstOrDefaultAsync(m => m.Id == request.MessageId && m.Conversation.UserId == actor.Id
                && m.Conversation.DeletedAt == null && m.Conversation.ContentPurgedAt == null, cancellationToken)
            ?? throw new NotFoundException(nameof(AssistantMessage), request.MessageId);

        if (message.Role != AssistantMessageRole.Assistant || message.Kind != AssistantMessageKind.Text)
            throw new ConflictException("Only an assistant answer can be rated.");

        // The counters on the conversation are what the admin statistics read, so they move with the vote.
        if (message.Feedback != request.Rating)
        {
            var ratedAt = request.Rating is null ? (DateTimeOffset?)null : new DateTimeOffset(clock.UtcNow);
            var changed = await context.ChangeAssistantFeedbackAsync(
                message.ConversationId, message.Id, message.Feedback, request.Rating, ratedAt, cancellationToken);
            if (!changed)
                throw new ConflictException("The conversation changed elsewhere. Reload and try again.", "ASSISTANT_CONVERSATION_CHANGED");

            message.Feedback = request.Rating;
            message.FeedbackAt = ratedAt;
        }

        return new ClassAssistantFeedbackResultDto(ClassAssistantConversations.ToDto(message), message.Conversation.UpdatedAt);
    }
}
