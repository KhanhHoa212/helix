using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.DeleteConversation;

public sealed class DeleteClassAssistantConversationCommandHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<DeleteClassAssistantConversationCommand, Unit>
{
    public async Task<Unit> Handle(DeleteClassAssistantConversationCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.Id, actor.Id, cancellationToken);
        var messages = await context.AssistantMessages.Where(m => m.ConversationId == conversation.Id).ToListAsync(cancellationToken);

        ClassAssistantContentPurge.Apply(context, conversation, messages, new DateTimeOffset(clock.UtcNow), markDeleted: true);
        // One save: it also writes the audit row AuditBehavior added, so the deletion and its trail commit together.
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The conversation changed elsewhere. Reload and try again.", exception, "ASSISTANT_CONVERSATION_CHANGED");
        }
        return Unit.Value;
    }
}
