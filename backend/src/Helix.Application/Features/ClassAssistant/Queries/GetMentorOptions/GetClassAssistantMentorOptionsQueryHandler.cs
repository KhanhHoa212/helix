using System.Text.RegularExpressions;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetMentorOptions;

/// <summary>
/// The mentor picker of the review card. Read only: it answers with the same availability reasoning the draft
/// evaluator uses (<see cref="MentorAvailability"/>), over the class the stored draft plans.
/// </summary>
public sealed partial class GetClassAssistantMentorOptionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetClassAssistantMentorOptionsQuery, IReadOnlyList<ClassAssistantMentorOptionDto>>
{
    public async Task<IReadOnlyList<ClassAssistantMentorOptionDto>> Handle(
        GetClassAssistantMentorOptionsQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.Id, actor.Id, cancellationToken);
        var english = request.Language == "en";

        var draft = ClassAssistantConversations.ReadDraft(conversation);
        var plansClass = conversation.Status == AssistantConversationStatus.Drafting
            && draft.Target == DraftTarget.Class
            && draft.StartDate is not null && draft.EndDate is not null
            && draft.Slots is { Count: > 0 } slots && slots.All(s => s.Start is not null && s.End is not null);
        if (!plansClass)
        {
            throw new ConflictException(english
                ? "Pick the course, the weekly schedule and the dates first, then choose a mentor."
                : "Hãy chọn khóa học, lịch học hằng tuần và ngày học trước, rồi mới chọn mentor.",
                ClassAssistantGuards.InvalidCode);
        }

        var programStatus = await ResolveProgramStatusAsync(draft, cancellationToken)
            ?? throw new ConflictException(ClassAssistantReplyComposer.DraftTargetMissing(request.Language), ClassAssistantGuards.InvalidCode);

        var scheduleSlots = draft.Slots!.Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value)).ToList();
        var catalog = new AssistantCatalog(context, [], [], new AssistantTimetable([], false));
        var availability = await MentorAvailability.LoadAsync(
            catalog, draft.StartDate!.Value, draft.EndDate!.Value, scheduleSlots, programStatus, cancellationToken);

        var search = request.Search?.Trim();
        var matches = string.IsNullOrEmpty(search)
            ? availability.Mentors
            : ClassAssistantDraftEvaluator.FindMentorsByText(availability.Mentors, search);

        return matches
            .Select(m => (Mentor: m, Conflict: availability.ConflictOf(m.Id)))
            .OrderBy(x => x.Conflict is not null)
            .ThenBy(x => availability.ActiveClassCount(x.Mentor.Id))
            .ThenBy(x => x.Mentor.FullName, MentorAvailability.Names)
            .Take(ClassAssistantLimits.MaxMentorOptions)
            .Select(x => new ClassAssistantMentorOptionDto(x.Mentor.Id, x.Mentor.FullName, x.Conflict is null,
                x.Conflict is null ? null : Localize(x.Conflict, english), availability.ActiveClassCount(x.Mentor.Id)))
            .ToList();
    }

    /// <summary>The status of the program the class would belong to, which decides whether it reserves recurring time.</summary>
    private async Task<ProgramStatus?> ResolveProgramStatusAsync(ClassAssistantDraft draft, CancellationToken ct)
    {
        // A program created together with the class starts Active, like the confirm command makes it.
        if (draft.CreatingProgram) return ProgramStatus.Active;
        if (draft.CreatingCourse)
        {
            var programId = draft.ProgramId;
            return await context.Programs.AsNoTracking().Where(p => p.Id == programId)
                .Select(p => (ProgramStatus?)p.Status).FirstOrDefaultAsync(ct);
        }

        var courseId = draft.CourseId;
        return await context.Courses.AsNoTracking().Where(c => c.Id == courseId)
            .Select(c => (ProgramStatus?)c.Program.Status).FirstOrDefaultAsync(ct);
    }

    /// <summary>The checker words its reasons in English; the picker shows them in the language of the request.</summary>
    private static string Localize(string reason, bool english)
    {
        if (english) return reason;
        var session = SessionConflict().Match(reason);
        if (session.Success) return $"Trùng buổi học ngày {session.Groups[1].Value}.";
        var recurring = ClassConflict().Match(reason);
        if (recurring.Success) return $"Trùng lịch cố định của lớp {recurring.Groups[1].Value}.";
        return reason;
    }

    [GeneratedRegex(@"^Mentor has an overlapping session on (.+)\.$")]
    private static partial Regex SessionConflict();

    [GeneratedRegex(@"^Mentor has an overlapping recurring schedule in class (.+)\.$", RegexOptions.Singleline)]
    private static partial Regex ClassConflict();
}
