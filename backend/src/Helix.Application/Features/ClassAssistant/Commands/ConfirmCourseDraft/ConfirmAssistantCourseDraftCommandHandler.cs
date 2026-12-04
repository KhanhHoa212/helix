using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Application.Features.Courses.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmCourseDraft;

/// <summary>
/// Creates the course of the draft (and nothing else) in one transaction, reusing the core of the manual form, then
/// asks whether to go on with a class. The draft is evaluated again here because it may be stale.
/// </summary>
public sealed class ConfirmAssistantCourseDraftCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock,
    IAuditScope? auditScope = null) : IRequestHandler<ConfirmAssistantCourseDraftCommand, ClassAssistantCreatedResultDto>
{
    public async Task<ClassAssistantCreatedResultDto> Handle(ConfirmAssistantCourseDraftCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.ConversationId, actor.Id, cancellationToken);
        ClassAssistantGuards.RequireOpen(conversation.Status, conversation.UpdatedAt, request.ExpectedVersion);

        var language = request.Language;
        // One course per conversation: a second press (or a second card) creates nothing.
        if (conversation.CourseCreatedAt is not null)
            throw new ConflictException(ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Course, language), ClassAssistantGuards.InvalidCode);
        var draft = ClassAssistantConversations.ReadDraft(conversation);
        ClassAssistantGuards.RequireStep(draft, DraftTarget.Course, language);

        // The validator of the manual form does not run here, so the evaluator re-checks every one of its rules,
        // including that the program still exists and is open.
        var evaluation = await new CourseDraftEvaluator(context).EvaluateAsync(draft, language, cancellationToken);
        if (!evaluation.CanConfirm)
            throw new ConflictException(ClassAssistantGuards.InvalidDraftText(evaluation, language), ClassAssistantGuards.InvalidCode);

        ClassAssistantCreatedResultDto? result = null;
        try
        {
            await context.ExecuteProgramConfigurationAsync(evaluation.Draft.ProgramId!.Value, async token =>
                result = await CreateInsideTransactionAsync(request, conversation, evaluation, token), cancellationToken);
        }
        catch (NotFoundException exception)
        {
            // The core reads the program again inside the transaction; it may have been deleted since the evaluation.
            // A conflict about the draft, not a 404 that would make the UI drop the chat.
            var missing = new DraftIssue(DraftIssueCodes.ProgramNotFound, new Dictionary<string, string>(), true);
            throw new ConflictException(ClassAssistantReplyComposer.IssueText(missing, language), exception, ClassAssistantGuards.InvalidCode);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw ClassAssistantGuards.Changed(exception);
        }
        catch (ConflictException exception) when (exception.InnerException is DbUpdateConcurrencyException)
        {
            throw ClassAssistantGuards.Changed(exception);
        }
        catch (ConflictException exception) when (exception.Code is null)
        {
            // The only code-less conflict of the core: the program was completed or archived since the evaluation.
            var closed = new DraftIssue(DraftIssueCodes.ProgramClosed, new Dictionary<string, string>(), true);
            throw new ConflictException(ClassAssistantReplyComposer.IssueText(closed, language), exception, ClassAssistantGuards.InvalidCode);
        }
        return result!;
    }

    private async Task<ClassAssistantCreatedResultDto> CreateInsideTransactionAsync(
        ConfirmAssistantCourseDraftCommand request, AssistantConversation conversation,
        DraftEvaluation evaluation, CancellationToken token)
    {
        var language = request.Language;
        var draft = evaluation.Draft;

        // Re-read with a no-tracking query: the conversation is already tracked, so a tracking query would hand back the
        // stale in-memory object and never see what another request committed in the meantime.
        var fresh = await context.AssistantConversations.AsNoTracking().Where(c => c.Id == conversation.Id)
            .Select(c => new { c.Status, c.UpdatedAt }).SingleAsync(token);
        ClassAssistantGuards.RequireOpen(fresh.Status, fresh.UpdatedAt, request.ExpectedVersion);

        var created = await CourseCreationCore.CreateAsync(context, new NewCourseInput(
            draft.ProgramId!.Value, draft.NewCourseName!, draft.CourseLevel!.Value, draft.CourseGoal, draft.CourseDescription), token);
        await context.SaveChangesAsync(token); // the id exists from here on
        var course = created.Entity;

        var now = new DateTimeOffset(clock.UtcNow);
        conversation.CreatedCourseId = course.Id;
        conversation.CourseCreatedAt = now;
        conversation.Title = course.Name;
        conversation.LastMessageAt = now;
        // The evaluated draft, not the raw one: it is the one that carries the program the evaluator resolved from text.
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantSteps.AfterCourseCreated(draft, course.Id));

        var systemMessage = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.System,
            Kind = AssistantMessageKind.CourseCreated,
            Content = ClassAssistantReplyComposer.CourseCreated(course.Name, language),
            PayloadJson = JsonSerializer.Serialize(
                new CreatedItemPayloadDto(DraftTarget.Course, course.Id, course.Name, ClassAssistantReplyComposer.ContinueChoices(language)),
                ClassAssistantJson.Options),
            CreatedAt = now
        };
        context.AssistantMessages.Add(systemMessage);

        // The audit row is saved by the last SaveChanges below, so it is completed before it, inside the transaction.
        auditScope?.Enrich(course.Id.ToString(), request.AuditDetails);
        await context.SaveChangesAsync(token);

        return new ClassAssistantCreatedResultDto(conversation.Id, conversation.UpdatedAt, course.Id, course.Name,
            ClassAssistantConversations.ToDto(systemMessage));
    }
}
