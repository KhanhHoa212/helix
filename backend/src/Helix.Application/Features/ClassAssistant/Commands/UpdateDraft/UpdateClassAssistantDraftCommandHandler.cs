using System.Globalization;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;

/// <summary>
/// Applies a direct edit (the edit and choice buttons, and the yes/no answers) to the stored draft. Deterministic: it
/// never calls the model and it does not count toward the 20-message limit.
/// </summary>
public sealed class UpdateClassAssistantDraftCommandHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<UpdateClassAssistantDraftCommand, ClassAssistantDraftUpdatedDto>
{
    private const string ChangedMessage = "The conversation changed elsewhere. Reload and try again.";

    public async Task<ClassAssistantDraftUpdatedDto> Handle(UpdateClassAssistantDraftCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.ConversationId, actor.Id, cancellationToken);
        if (conversation.Status == AssistantConversationStatus.Completed)
            throw new ConflictException("This conversation has ended.", "ASSISTANT_CONVERSATION_COMPLETED");
        if (request.ExpectedVersion != conversation.UpdatedAt)
            throw new ConflictException(ChangedMessage, "ASSISTANT_CONVERSATION_CHANGED");

        var language = request.Language;
        var edit = request.Edit;
        var before = ClassAssistantConversations.ReadDraft(conversation);
        RequireRightStep(before, edit, language);

        if (edit.Finish) return await FinishAsync(conversation, before, language, cancellationToken);

        var after = await ApplyAsync(before, edit, cancellationToken);
        after = ClassAssistantDraftMerger.ResetMentorAskIfScheduleChanged(before, after);

        // Compared before evaluating, so a button that changes nothing writes nothing.
        if (SameDraft(before, after))
            return new ClassAssistantDraftUpdatedDto(conversation.Id, conversation.UpdatedAt, null);

        var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, after, language, cancellationToken);
        // The mentor question is asked once; remember that it was.
        if (evaluation.AskMentor && evaluation.Target == DraftTarget.Class)
            evaluation = evaluation with { Draft = evaluation.Draft with { MentorAsked = true } };

        // Only internal flags moved (for example a blank name on a name that was never typed): nothing worth a message.
        var summary = Summary(before, after, evaluation, edit, language);
        if (summary is null)
            return new ClassAssistantDraftUpdatedDto(conversation.Id, conversation.UpdatedAt, null);

        var now = new DateTimeOffset(clock.UtcNow);
        var message = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.User,
            Kind = AssistantMessageKind.DraftEdit,
            Content = summary,
            PayloadJson = JsonSerializer.Serialize(ClassAssistantReplyComposer.ToPayload(evaluation, language), ClassAssistantJson.Options),
            CreatedAt = now
        };
        context.AssistantMessages.Add(message);

        // Moving to another step, browsing programs, or progressing a guided Class-step choice answers with the next
        // conversational prompt (what is resolved, what is asked next). Not a model turn, so neither counter moves.
        AssistantMessage? reply = null;
        var stepSwitched = before.Target != evaluation.Draft.Target
            || (!before.BrowsePrograms && evaluation.Draft.BrowsePrograms)
            || (evaluation.Draft.BundleToClass && before.Target != DraftTarget.Class && (edit.ProgramId.HasValue || edit.CourseLevel.HasValue))
            || edit.ReaskProgram
            || (evaluation.Draft.Target == DraftTarget.Class && (
                (before.CourseId != evaluation.Draft.CourseId && evaluation.Draft.CourseId.HasValue)
                || (edit.ProgramId.HasValue && evaluation.Draft.CourseId is null)
                || edit.ApplySlot is not null
                || edit.ReaskCourse
                || edit.ReaskMentor
                || edit.MentorId.HasValue
                || edit.MentorDeferred == true
                || ((edit.StartDate.HasValue || edit.EndDate.HasValue) && (evaluation.AskMentor || evaluation.CanConfirm
                    || evaluation.Issues.Any(i => i.Code is DraftIssueCodes.MentorConflict or DraftIssueCodes.MentorNotFound or DraftIssueCodes.MentorAmbiguous)))));
        if (stepSwitched)
        {
            var composed = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, language, before);
            reply = new AssistantMessage
            {
                Conversation = conversation,
                Role = AssistantMessageRole.Assistant,
                Kind = AssistantMessageKind.Text,
                Content = composed.Text,
                PayloadJson = JsonSerializer.Serialize(composed.Payload, ClassAssistantJson.Options),
                CreatedAt = now
            };
            context.AssistantMessages.Add(reply);
        }

        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(evaluation.Draft);
        conversation.LastMessageAt = now;
        await SaveAsync(cancellationToken);
        return new ClassAssistantDraftUpdatedDto(conversation.Id, conversation.UpdatedAt, ClassAssistantConversations.ToDto(message),
            reply is null ? null : ClassAssistantConversations.ToDto(reply));
    }

    /// <summary>
    /// While a yes/no question is open only the two answers are accepted; and an answer without a question is stale.
    /// Either way the tab that sent it is looking at an older draft.
    /// </summary>
    private static void RequireRightStep(ClassAssistantDraft draft, ClassAssistantDraftEdit edit, string language)
    {
        // At most one program and one course per conversation.
        if (edit.CreateProgram is not null && draft.ProgramCreated)
            throw new ConflictException(ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, language), ClassAssistantGuards.InvalidCode);
        if (edit.CreateCourse is not null && draft.CourseCreated)
            throw new ConflictException(ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Course, language), ClassAssistantGuards.InvalidCode);

        var answer = edit.ContinueNext || edit.Finish;
        var others = UpdateClassAssistantDraftCommandValidator.HasAnyChange(edit with { ContinueNext = false, Finish = false });
        if (draft.Awaiting is not null ? others : answer)
            throw new ConflictException(ClassAssistantReplyComposer.WrongStep(language), "ASSISTANT_DRAFT_INVALID");
    }

    private async Task<ClassAssistantDraftUpdatedDto> FinishAsync(AssistantConversation conversation, ClassAssistantDraft before,
        string language, CancellationToken ct)
    {
        var now = new DateTimeOffset(clock.UtcNow);
        var message = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.User,
            Kind = AssistantMessageKind.DraftEdit,
            Content = string.Equals(language, "en", StringComparison.OrdinalIgnoreCase) ? "Nothing more" : "Không tạo thêm",
            CreatedAt = now
        };
        context.AssistantMessages.Add(message);
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(before with { Awaiting = null });
        conversation.Status = AssistantConversationStatus.Completed;
        conversation.LastMessageAt = now;
        await SaveAsync(ct);
        return new ClassAssistantDraftUpdatedDto(conversation.Id, conversation.UpdatedAt, ClassAssistantConversations.ToDto(message));
    }

    private async Task SaveAsync(CancellationToken ct)
    {
        try
        {
            await context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException(ChangedMessage, exception, "ASSISTANT_CONVERSATION_CHANGED");
        }
    }

    private async Task<ClassAssistantDraft> ApplyAsync(ClassAssistantDraft before, ClassAssistantDraftEdit edit, CancellationToken ct)
    {
        var draft = before;

        // Step changes first, so the fields of the same edit land on the new step.
        if (edit.ContinueNext) draft = ClassAssistantSteps.Continue(draft);
        if (edit.CreateCourse is not null) draft = ClassAssistantSteps.StartNewCourse(draft, edit.CreateCourse);
        if (edit.CreateProgram is not null) draft = ClassAssistantSteps.StartNewProgram(draft, edit.CreateProgram);
        if (edit.BackToStep == "class" && !draft.CourseCreated)
        {
            draft = draft.Target == DraftTarget.Program && !draft.ProgramCreated
                ? ClassAssistantSteps.ClearProgramDraft(ClassAssistantSteps.ReturnToExistingCourses(draft))
                : ClassAssistantSteps.ReturnToExistingCourses(draft);
        }
        else if (edit.BackToStep == "course" && !draft.ProgramCreated)
        {
            draft = ClassAssistantSteps.ReturnToCourseSelection(draft);
        }
        if (ParseExisting(edit.UseExisting) is { } existing)
            draft = existing.Kind == "program"
                ? ClassAssistantSteps.UseExistingProgram(draft, existing.Id)
                : ClassAssistantSteps.UseExistingCourse(draft, existing.Id);

        if (edit.CourseId.HasValue) draft = draft with { CourseId = edit.CourseId, CourseText = null, BrowsePrograms = false };
        if (edit.ReaskCourse) draft = draft with { CourseId = null, CourseText = null, ProgramId = null, ProgramText = null, BrowsePrograms = false };

        if (edit.BrowsePrograms) draft = draft with { BrowsePrograms = true, CourseId = null, CourseText = null, ProgramId = null, ProgramText = null };
        if (edit.ProgramId.HasValue) draft = draft with { ProgramId = edit.ProgramId, ProgramText = null, BrowsePrograms = false };
        if (edit.ReaskProgram) draft = draft with { ProgramId = null, ProgramText = null, BrowsePrograms = false };
        if (edit.ProgramName is not null)
            draft = draft with { NewProgramName = string.IsNullOrWhiteSpace(edit.ProgramName) ? null : edit.ProgramName.Trim() };
        if (edit.ProgramStartDate.HasValue) draft = draft with { ProgramStartDate = edit.ProgramStartDate };
        if (edit.ProgramEndDate.HasValue) draft = draft with { ProgramEndDate = edit.ProgramEndDate };
        if (edit.NewCourseName is not null)
            draft = draft with { NewCourseName = string.IsNullOrWhiteSpace(edit.NewCourseName) ? null : edit.NewCourseName.Trim() };
        // A level picked with a button replaces whatever text could not be understood.
        if (edit.CourseLevel.HasValue) draft = draft with { CourseLevel = edit.CourseLevel, CourseLevelText = null };

        if (edit.Name is not null)
            draft = string.IsNullOrWhiteSpace(edit.Name)
                ? draft with { Name = null, NameIsTemplate = true, NameDeferred = false }
                : draft with { Name = edit.Name.Trim(), NameIsTemplate = false, NameDeferred = false };

        if (edit.StartDate.HasValue) draft = draft with { StartDate = edit.StartDate };
        if (edit.EndDate.HasValue) draft = draft with { EndDate = edit.EndDate };
        if (edit.Slots is not null)
            draft = draft with { Slots = edit.Slots.Select(s => new DraftSlot(s.Day, s.Start, s.End, null)).ToList() };

        if (edit.MentorId.HasValue)
            draft = draft with { MentorId = edit.MentorId, MentorDeferred = false, MentorText = null };
        if (edit.MentorDeferred == true)
            draft = draft with { MentorId = null, MentorText = null, MentorDeferred = true };
        if (edit.ReaskMentor)
            draft = draft with { MentorId = null, MentorText = null, MentorDeferred = false, MentorAsked = false };

        if (edit.Capacity.HasValue) draft = draft with { Capacity = edit.Capacity };

        if (edit.ApplySlot is not null && draft.Slots is { Count: > 0 }
            && UpdateClassAssistantDraftCommandValidator.ParseSlot(edit.ApplySlot) is { } applied)
        {
            var timetable = await ClassAssistantContextLoader.LoadTimetableAsync(context, ct);
            // The server decides which days need the time, so the UI never has to know.
            draft = draft with
            {
                Slots = draft.Slots.Select(slot =>
                    slot.Start is null || slot.End is null
                    || timetable.IsConfigured && !timetable.Slots.Any(t => t.StartTime == slot.Start && t.EndTime == slot.End)
                        ? slot with { Start = applied.Start, End = applied.End }
                        : slot).ToList()
            };
        }
        return draft;
    }

    /// <summary>"program:12" or "course:7" from a "use the existing one" button. The validator already checked the shape.</summary>
    private static (string Kind, long Id)? ParseExisting(string? value)
    {
        if (value is null) return null;
        var parts = value.Split(':');
        return parts.Length == 2 && long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            ? (parts[0], id) : null;
    }

    private static bool SameDraft(ClassAssistantDraft a, ClassAssistantDraft b) =>
        Normalize(a) == Normalize(b) && ClassAssistantDraftMerger.SameSlots(a.Slots, b.Slots);

    // Only a name the coordinator typed counts. A template name, "name later" and "no name yet" are all the same thing:
    // the server will compute one.
    private static string? TypedName(ClassAssistantDraft draft) =>
        !draft.NameIsTemplate && !draft.NameDeferred && !string.IsNullOrWhiteSpace(draft.Name) ? draft.Name : null;

    private static ClassAssistantDraft Normalize(ClassAssistantDraft draft) =>
        draft with { Slots = null, Name = TypedName(draft), NameIsTemplate = false, NameDeferred = false };

    private static string? Summary(ClassAssistantDraft before, ClassAssistantDraft after, DraftEvaluation evaluation,
        ClassAssistantDraftEdit edit, string language)
    {
        var en = string.Equals(language, "en", StringComparison.OrdinalIgnoreCase);
        string Pick(string vi, string english) => en ? english : vi;
        string Date(DateOnly? value) => value?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) ?? "?";

        var changes = new List<string>();
        if (edit.CreateCourse is null && edit.BackToStep is null && !edit.BrowsePrograms && (before.CourseId != after.CourseId || before.CourseText != after.CourseText))
            changes.Add($"{Pick("Khóa học", "Course")} → {evaluation.Labels.CourseName ?? Pick("chọn lại", "choose again")}");
        if (edit.BrowsePrograms)
            changes.Add($"{Pick("Chương trình", "Program")} → {Pick("chọn theo chương trình", "browse by program")}");
        if (edit.CreateProgram is null && edit.BackToStep is null && !edit.BrowsePrograms && (before.ProgramId != after.ProgramId || before.ProgramText != after.ProgramText))
            changes.Add($"{Pick("Chương trình", "Program")} → {evaluation.Course?.ProgramName ?? evaluation.Labels.SelectedProgramName ?? Pick("chọn lại", "choose again")}");
        if (before.NewProgramName != after.NewProgramName && (after.NewProgramName is not null || before.Target == after.Target))
            changes.Add($"{Pick("Tên chương trình", "Program name")} → {after.NewProgramName ?? "?"}");
        if (before.ProgramStartDate != after.ProgramStartDate || before.ProgramEndDate != after.ProgramEndDate)
            changes.Add($"{Pick("Thời gian chương trình", "Program period")} → {Date(after.ProgramStartDate)} – {Date(after.ProgramEndDate)}");
        if (before.NewCourseName != after.NewCourseName && (after.NewCourseName is not null || before.Target == after.Target))
            changes.Add($"{Pick("Tên khóa", "Course name")} → {after.NewCourseName ?? "?"}");
        if (before.CourseLevel != after.CourseLevel && after.CourseLevel is { } level)
            changes.Add($"{Pick("Trình độ", "Level")} → {AssistantDraftParts.LevelLabel(level, language)}");
        if (TypedName(before) != TypedName(after))
            changes.Add($"{Pick("Tên lớp", "Class name")} → {evaluation.Draft.Name}");
        if (before.StartDate != after.StartDate || before.EndDate != after.EndDate)
            changes.Add($"{Pick("Ngày học", "Dates")} → {Date(after.StartDate)} – {Date(after.EndDate)}");
        if (!ClassAssistantDraftMerger.SameSlots(before.Slots, after.Slots))
            changes.Add($"{Pick("Lịch tuần", "Weekly schedule")} → {(evaluation.Draft.Slots is { Count: > 0 } slots
                ? ClassAssistantReplyComposer.ScheduleText(slots, language) : Pick("chưa có", "none"))}");
        if (before.MentorId != after.MentorId || before.MentorDeferred != after.MentorDeferred)
            changes.Add($"Mentor → {MentorValue(evaluation, after, Pick)}");
        if (before.Capacity != after.Capacity)
            changes.Add($"{Pick("Sĩ số", "Capacity")} → {after.Capacity}");
        // A re-ask on an empty mentor only moves the "already asked" flag, but the coordinator still wants the buttons.
        if (changes.Count == 0 && edit.ReaskMentor) changes.Add($"Mentor → {Pick("chọn lại", "choose again")}");
        // A re-ask of a program that was already empty moves nothing, but the coordinator still wants the buttons.
        if (changes.Count == 0 && edit.ReaskProgram) changes.Add($"{Pick("Chương trình", "Program")} → {Pick("chọn lại", "choose again")}");

        if (before.Target != evaluation.Draft.Target)
            changes.Add($"{Pick("Chuyển sang", "Next")} → {StepText(evaluation.Draft.Target, en)}");

        return changes.Count == 0 ? null : $"{Pick("Đã sửa", "Updated")}: {string.Join("; ", changes)}";
    }

    private static string StepText(DraftTarget target, bool en) => target switch
    {
        DraftTarget.Program => en ? "create a program" : "tạo chương trình",
        DraftTarget.Course => en ? "create a course" : "tạo khóa học",
        _ => en ? "create a class" : "tạo lớp"
    };

    private static string MentorValue(DraftEvaluation evaluation, ClassAssistantDraft after, Func<string, string, string> pick) =>
        after.MentorDeferred ? pick("để sau", "later")
        : after.MentorId.HasValue ? evaluation.Labels.MentorName ?? $"#{after.MentorId}"
        : pick("chọn lại", "choose again");
}
