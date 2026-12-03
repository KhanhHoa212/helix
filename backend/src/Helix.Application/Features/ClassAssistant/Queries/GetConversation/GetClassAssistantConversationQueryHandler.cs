using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetConversation;

public sealed class GetClassAssistantConversationQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassAssistantConversationQuery, ClassAssistantConversationDto>
{
    public async Task<ClassAssistantConversationDto> Handle(GetClassAssistantConversationQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        // Missing, someone else's, deleted or purged all look the same: not found.
        var conversation = await context.AssistantConversations.AsNoTracking()
            .Where(c => c.Id == request.Id && c.UserId == actor.Id && c.DeletedAt == null && c.ContentPurgedAt == null)
            .Select(c => new
            {
                c.Id, c.Title, c.CurrentDraftJson, c.Status, c.UpdatedAt, c.CreatedClassId, c.CreatedProgramId, c.CreatedCourseId,
                // A moment with no id left means the record was created and deleted later. A conversation that ended
                // with "no" has neither, so it is never reported as having lost something.
                ClassRemoved = c.ClassCreatedAt != null && c.CreatedClassId == null,
                ProgramRemoved = c.ProgramCreatedAt != null && c.CreatedProgramId == null,
                CourseRemoved = c.CourseCreatedAt != null && c.CreatedCourseId == null
            })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(AssistantConversation), request.Id);

        var messages = await context.AssistantMessages.AsNoTracking()
            .Where(m => m.ConversationId == conversation.Id).OrderBy(m => m.Id).ToListAsync(cancellationToken);

        ClassAssistantPayloadDto? currentPayload = null;
        if (request.Language is { } language && conversation.Status == AssistantConversationStatus.Drafting &&
            conversation.CurrentDraftJson is not null)
        {
            var draft = ClassAssistantConversations.ReadDraft(conversation.CurrentDraftJson);
            if (draft.Awaiting is null)
            {
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, draft, language, cancellationToken);
                currentPayload = ClassAssistantReplyComposer.ToPayload(evaluation, language);
            }
        }

        return new ClassAssistantConversationDto(
            conversation.Id, conversation.Title, conversation.Status, conversation.UpdatedAt, conversation.CreatedClassId,
            conversation.ClassRemoved,
            messages.Select(ClassAssistantConversations.ToDto).ToList(),
            conversation.CreatedProgramId, conversation.CreatedCourseId, conversation.ProgramRemoved, conversation.CourseRemoved, currentPayload);
    }
}
