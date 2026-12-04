using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Courses.Common;
using Helix.Application.Features.Programs.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmDraft;

/// <summary>
/// Creates the class (plus any bundled new program / course), its weekly schedule, its mentor and its sessions in one
/// locked transaction, reusing the cores of the manual flow. Any failure saves nothing.
/// </summary>
public sealed class ConfirmClassAssistantDraftCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock,
    IAppNotificationPublisher? publisher = null,
    IAuditScope? auditScope = null) : IRequestHandler<ConfirmClassAssistantDraftCommand, ClassAssistantConfirmResultDto>
{
    private const string OverlapCode = "SESSION_SCHEDULE_OVERLAP";

    public async Task<ClassAssistantConfirmResultDto> Handle(ConfirmClassAssistantDraftCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.ConversationId, actor.Id, cancellationToken);
        ClassAssistantGuards.RequireOpen(conversation.Status, conversation.UpdatedAt, request.ExpectedVersion);

        var language = request.Language;
        // The validator of the manual flow does not run here, so the evaluator re-checks every one of its rules.
        var stored = ClassAssistantConversations.ReadDraft(conversation);
        // A tab that still shows the class card while the draft moved to another step (or waits for yes/no) must not create a class.
        ClassAssistantGuards.RequireStep(stored, DraftTarget.Class, language);
        var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, stored, language, cancellationToken);
        if (!evaluation.CanConfirm)
            throw new ConflictException(ClassAssistantGuards.InvalidDraftText(evaluation, language), "ASSISTANT_DRAFT_INVALID");

        var draft = evaluation.Draft;
        long? lockProgramId = null;
        if (!draft.CreatingProgram)
        {
            if (draft.CreatingCourse)
            {
                lockProgramId = draft.ProgramId;
            }
            else
            {
                var courseId = draft.CourseId!.Value;
                lockProgramId = await context.Courses.AsNoTracking().Where(c => c.Id == courseId)
                    .Select(c => (long?)c.ProgramId).SingleOrDefaultAsync(cancellationToken);
            }

            // The target vanished after the evaluation: a conflict about the draft, not a 404 that would make the UI drop the chat.
            if (lockProgramId is null)
                throw new ConflictException(ClassAssistantReplyComposer.DraftTargetMissing(language), "ASSISTANT_DRAFT_INVALID");
        }

        ClassAssistantConfirmResultDto? result = null;
        try
        {
            if (lockProgramId is { } existingProgramId)
            {
                await context.ExecuteClassCreationAsync(existingProgramId, draft.MentorId, async token =>
                    result = await CreateInsideLockAsync(request, actor.Id, conversation, evaluation, token), cancellationToken);
            }
            else
            {
                await context.ExecuteClassBundleCreationAsync(draft.MentorId, async token =>
                    result = await CreateInsideLockAsync(request, actor.Id, conversation, evaluation, token), cancellationToken);
            }
        }
        catch (NotFoundException exception)
        {
            // The core reads the course and mentor again inside the lock; one may have been deleted since the evaluation.
            throw new ConflictException(ClassAssistantReplyComposer.DraftTargetMissing(language), exception, "ASSISTANT_DRAFT_INVALID");
        }
        catch (ConflictException exception) when (exception.InnerException is DbUpdateConcurrencyException)
        {
            // ExecuteLockedAsync wraps a failed version check without a code; give it the one the UI reacts to.
            throw new ConflictException("The conversation changed elsewhere. Reload and try again.", exception, "ASSISTANT_CONVERSATION_CHANGED");
        }
        catch (ConflictException exception) when (exception.Code == OverlapCode)
        {
            // The database trigger is the last guard against two sessions at the same time.
            throw new ConflictException(ClassAssistantReplyComposer.ScheduleOverlap(language), exception, OverlapCode);
        }
        catch (ConflictException exception) when (exception.Code is null)
        {
            throw new ConflictException(ClassAssistantReplyComposer.ClassConfigurationChanged(language), exception, ClassAssistantGuards.InvalidCode);
        }

        // Realtime delivery only after the transaction has committed.
        if (draft.MentorId.HasValue && publisher is not null)
            await publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        return result!;
    }

    private async Task<ClassAssistantConfirmResultDto> CreateInsideLockAsync(
        ConfirmClassAssistantDraftCommand request, long actorId, AssistantConversation conversation,
        DraftEvaluation evaluation, CancellationToken token)
    {
        var language = request.Language;
        var draft = evaluation.Draft;

        // Re-read with a no-tracking query: the conversation is already tracked, so a tracking query would hand back the
        // stale in-memory object and never see what another request committed while this one waited for the lock.
        var fresh = await context.AssistantConversations.AsNoTracking().Where(c => c.Id == conversation.Id)
            .Select(c => new { c.Status, c.UpdatedAt }).SingleAsync(token);
        ClassAssistantGuards.RequireOpen(fresh.Status, fresh.UpdatedAt, request.ExpectedVersion);

        var first = ClassAssistantSchedule.FirstSession(draft.StartDate!.Value, draft.EndDate!.Value,
            draft.Slots!.Select(s => (s.Day, s.Start!.Value)));
        var (today, time) = AcademicDeliveryPolicy.LocalTime(clock.UtcNow);
        if (first is { } session && (session.Date < today || session.Date == today && session.Start <= time))
        {
            var issue = new DraftIssue(DraftIssueCodes.SessionsInPast, new Dictionary<string, string>
            {
                ["date"] = session.Date.ToString("dd/MM/yyyy"), ["time"] = session.Start.ToString("HH:mm")
            }, true);
            throw new ConflictException(ClassAssistantReplyComposer.IssueText(issue, language), ClassAssistantGuards.InvalidCode);
        }

        var now = new DateTimeOffset(clock.UtcNow);
        long? createdProgramId = null;
        string? createdProgramName = null;
        var targetProgramId = draft.ProgramId;

        if (draft.CreatingProgram)
        {
            var createdProgram = await ProgramCreationCore.CreateAsync(context, actorId, new NewProgramInput(
                draft.NewProgramName!, draft.ProgramDescription, draft.ProgramStartDate,
                draft.ProgramEndDate, draft.HopeSchoolLink, ProgramStatus.Active), token);
            await context.SaveChangesAsync(token);
            targetProgramId = createdProgram.Entity.Id;
            createdProgramId = createdProgram.Entity.Id;
            createdProgramName = createdProgram.Entity.Name;
            conversation.CreatedProgramId = createdProgram.Entity.Id;
            conversation.ProgramCreatedAt = now;
        }

        long? createdCourseId = null;
        string? createdCourseName = null;
        long courseId;
        string resolvedCourseName;

        if (draft.CreatingCourse)
        {
            var createdCourse = await CourseCreationCore.CreateAsync(context, new NewCourseInput(
                targetProgramId!.Value, draft.NewCourseName!, draft.CourseLevel!.Value,
                draft.CourseGoal, draft.CourseDescription), token);
            await context.SaveChangesAsync(token);
            courseId = createdCourse.Entity.Id;
            resolvedCourseName = createdCourse.Entity.Name;
            createdCourseId = createdCourse.Entity.Id;
            createdCourseName = createdCourse.Entity.Name;
            conversation.CreatedCourseId = createdCourse.Entity.Id;
            conversation.CourseCreatedAt = now;
        }
        else
        {
            courseId = draft.CourseId!.Value;
            resolvedCourseName = string.Empty;
        }

        var name = draft.Name!;
        if (draft.NameIsTemplate)
        {
            if (draft.CreatingCourse)
            {
                name = ClassAssistantNaming.TemplateName(resolvedCourseName, [], language);
            }
            else
            {
                // Two confirms racing in one course must not both take the same template number.
                var existing = await context.Classes.AsNoTracking().Where(c => c.CourseId == courseId)
                    .Select(c => c.Name).ToListAsync(token);
                var courseName = await context.Courses.AsNoTracking().Where(c => c.Id == courseId)
                    .Select(c => c.Name).SingleOrDefaultAsync(token)
                    ?? throw new NotFoundException(nameof(Course), courseId);
                name = ClassAssistantNaming.TemplateName(courseName, existing, language);
            }
        }

        var slots = draft.Slots!.Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value)).ToList();
        var created = await ClassCreationCore.CreateAsync(context, publisher, new NewClassInput(
            courseId, name, (short)(draft.Capacity ?? ClassAssistantLimits.DefaultCapacity),
            draft.StartDate, draft.EndDate, null, draft.MentorId, slots), token);

        var sessionsCount = 0;
        if (draft.MentorId.HasValue)
            sessionsCount = (await ClassSessionGenerationCore.GenerateAsync(context, clock, created.Entity, created.Course,
                created.Mentor!, null, null, token)).Count;
        var mentorDeferred = !draft.MentorId.HasValue;

        conversation.Status = AssistantConversationStatus.Completed;
        conversation.CreatedClassId = created.Entity.Id;
        conversation.ClassCreatedAt = now;
        conversation.Title = created.Entity.Name;
        conversation.LastMessageAt = now;

        var systemMessage = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.System,
            Kind = AssistantMessageKind.ClassCreated,
            Content = ClassAssistantReplyComposer.ClassCreated(
                created.Entity.Name, sessionsCount, mentorDeferred, language, createdProgramName, createdCourseName),
            PayloadJson = JsonSerializer.Serialize(
                new ClassCreatedPayloadDto(created.Entity.Id, created.Entity.Name, sessionsCount, mentorDeferred,
                    createdProgramId, createdProgramName, createdCourseId, createdCourseName),
                ClassAssistantJson.Options),
            CreatedAt = now
        };
        context.AssistantMessages.Add(systemMessage);

        // The program and course created for the bundle get their own rows, like the standalone confirms write. They are added
        // to the same context, so the last SaveChanges below commits them with the class row and a rollback drops them all.
        var together = $"Created via AI assistant, conversation #{request.ConversationId}, together with class \"{created.Entity.Name}\" (#{created.Entity.Id}).";
        if (createdProgramId is { } programAuditId)
            auditScope?.AddRelated(context, "Program.Created", "Program", programAuditId.ToString(), together);
        if (createdCourseId is { } courseAuditId)
            auditScope?.AddRelated(context, "Course.Created", "Course", courseAuditId.ToString(), together);

        // The audit row is saved by the last SaveChanges below, so it is completed before it, inside the transaction.
        auditScope?.Enrich(created.Entity.Id.ToString(), mentorDeferred
            ? $"{request.AuditDetails} No sessions yet (mentor pending)."
            : $"{request.AuditDetails} Generated {sessionsCount} sessions.");
        await context.SaveChangesAsync(token);

        return new ClassAssistantConfirmResultDto(conversation.Id, conversation.UpdatedAt, created.Entity.Id,
            created.Entity.Name, sessionsCount, mentorDeferred, ClassAssistantConversations.ToDto(systemMessage),
            createdProgramId, createdProgramName, createdCourseId, createdCourseName);
    }
}
