using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Application.Features.Programs.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmProgramDraft;

/// <summary>
/// Creates the program of the draft (and nothing else) in one transaction, reusing the core of the manual form, then
/// asks whether to go on with a course. The draft is evaluated again here because it may be stale.
/// </summary>
public sealed class ConfirmAssistantProgramDraftCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock,
    IAuditScope? auditScope = null) : IRequestHandler<ConfirmAssistantProgramDraftCommand, ClassAssistantCreatedResultDto>
{
    public async Task<ClassAssistantCreatedResultDto> Handle(ConfirmAssistantProgramDraftCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.ConversationId, actor.Id, cancellationToken);
        ClassAssistantGuards.RequireOpen(conversation.Status, conversation.UpdatedAt, request.ExpectedVersion);

        var language = request.Language;
        // One program per conversation: a second press (or a second card) creates nothing.
        if (conversation.ProgramCreatedAt is not null)
            throw new ConflictException(ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, language), ClassAssistantGuards.InvalidCode);
        var draft = ClassAssistantConversations.ReadDraft(conversation);
        ClassAssistantGuards.RequireStep(draft, DraftTarget.Program, language);

        // The validator of the manual form does not run here, so the evaluator re-checks every one of its rules.
        var evaluation = await new ProgramDraftEvaluator(context).EvaluateAsync(draft, language, cancellationToken);
        if (!evaluation.CanConfirm)
            throw new ConflictException(ClassAssistantGuards.InvalidDraftText(evaluation, language), ClassAssistantGuards.InvalidCode);

        ClassAssistantCreatedResultDto? result = null;
        try
        {
            await context.ExecuteInTransactionAsync(async token =>
                result = await CreateInsideTransactionAsync(request, actor.Id, conversation, evaluation, token), cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw ClassAssistantGuards.Changed(exception);
        }
        catch (ConflictException exception) when (exception.InnerException is DbUpdateConcurrencyException)
        {
            throw ClassAssistantGuards.Changed(exception);
        }
        return result!;
    }

    private async Task<ClassAssistantCreatedResultDto> CreateInsideTransactionAsync(
        ConfirmAssistantProgramDraftCommand request, long actorId, AssistantConversation conversation,
        DraftEvaluation evaluation, CancellationToken token)
    {
        var language = request.Language;
        var draft = evaluation.Draft;

        // Re-read with a no-tracking query: the conversation is already tracked, so a tracking query would hand back the
        // stale in-memory object and never see what another request committed in the meantime.
        var fresh = await context.AssistantConversations.AsNoTracking().Where(c => c.Id == conversation.Id)
            .Select(c => new { c.Status, c.UpdatedAt }).SingleAsync(token);
        ClassAssistantGuards.RequireOpen(fresh.Status, fresh.UpdatedAt, request.ExpectedVersion);

        var created = await ProgramCreationCore.CreateAsync(context, actorId, new NewProgramInput(
            draft.NewProgramName!, draft.ProgramDescription, draft.ProgramStartDate, draft.ProgramEndDate, draft.HopeSchoolLink,
            ProgramStatus.Active), token);
        await context.SaveChangesAsync(token); // the id exists from here on
        var program = created.Entity;

        var now = new DateTimeOffset(clock.UtcNow);
        conversation.CreatedProgramId = program.Id;
        conversation.ProgramCreatedAt = now;
        conversation.Title = program.Name;
        conversation.LastMessageAt = now;
        // The evaluated draft, not the raw one: it is the one that carries everything the evaluator resolved.
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantSteps.AfterProgramCreated(draft, program.Id));

        var systemMessage = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.System,
            Kind = AssistantMessageKind.ProgramCreated,
            Content = ClassAssistantReplyComposer.ProgramCreated(program.Name, language),
            PayloadJson = JsonSerializer.Serialize(
                new CreatedItemPayloadDto(DraftTarget.Program, program.Id, program.Name, ClassAssistantReplyComposer.ContinueChoices(language)),
                ClassAssistantJson.Options),
            CreatedAt = now
        };
        context.AssistantMessages.Add(systemMessage);

        // The audit row is saved by the last SaveChanges below, so it is completed before it, inside the transaction.
        auditScope?.Enrich(program.Id.ToString(), request.AuditDetails);
        await context.SaveChangesAsync(token);

        return new ClassAssistantCreatedResultDto(conversation.Id, conversation.UpdatedAt, program.Id, program.Name,
            ClassAssistantConversations.ToDto(systemMessage));
    }
}
