using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using static Helix.Application.Features.ClassAssistant.Drafts.AssistantDraftParts;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public sealed record ProgramCheckResult(
    ProgramDraftDto Dto,
    IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues,
    IReadOnlyList<DraftChoice> Choices);

/// <summary>
/// Checks a program draft against every rule of CreateProgramCommandValidator. The confirm command bypasses that
/// validator, so the rules live here too. There is no "dates must be in the future" rule: the manual form has none.
/// </summary>
public sealed class ProgramDraftEvaluator(IApplicationDbContext context)
{
    public async Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct,
        AssistantCatalog? catalog = null)
    {
        var open = catalog?.OpenPrograms ?? await ClassAssistantContextLoader.LoadOpenProgramsAsync(context, ct);
        var check = Check(draft, open, language);

        var mentorName = draft.MentorId is { } chosenMentorId
            ? await LoadActiveMentorNameAsync(context, chosenMentorId, ct)
            : null;
        var labels = ResolvedDraftLabels.None with
        {
            MentorName = mentorName,
            PendingMentorText = mentorName is null && !draft.MentorDeferred ? draft.MentorText : null,
            TotalOpenProgramsCount = open.Count
        };

        var canConfirm = check.Missing.Count == 0 && !check.Issues.Any(i => i.Blocking);
        return new DraftEvaluation(draft, check.Missing, check.Issues, check.Choices, false, canConfirm, null, labels,
            DraftTarget.Program, check.Dto);
    }

    internal ProgramCheckResult Check(ClassAssistantDraft draft, IReadOnlyList<AssistantProgramOption> open, string language)
    {
        var issues = new List<DraftIssue>();
        var choices = new List<DraftChoice>();
        var missing = new List<DraftField>();

        var name = draft.NewProgramName?.Trim();
        if (string.IsNullOrEmpty(name)) missing.Add(DraftField.ProgramName);
        else if (name.Length > ClassAssistantLimits.MaxNameLength)
            issues.Add(Issue(DraftIssueCodes.ProgramNameTooLong, true,
                ("max", ClassAssistantLimits.MaxNameLength.ToString(CultureInfo.InvariantCulture))));

        if (!draft.ProgramStartDate.HasValue || !draft.ProgramEndDate.HasValue) missing.Add(DraftField.ProgramDates);
        else if (draft.ProgramEndDate < draft.ProgramStartDate)
            issues.Add(Issue(DraftIssueCodes.ProgramEndBeforeStart, true));

        if (draft.ProgramDescription?.Trim().Length > ClassAssistantLimits.MaxProgramDescriptionLength)
            issues.Add(Issue(DraftIssueCodes.ProgramDescriptionTooLong, true,
                ("max", ClassAssistantLimits.MaxProgramDescriptionLength.ToString(CultureInfo.InvariantCulture))));
        if (draft.HopeSchoolLink?.Trim().Length > ClassAssistantLimits.MaxHopeSchoolLinkLength)
            issues.Add(Issue(DraftIssueCodes.HopeSchoolLinkTooLong, true,
                ("max", ClassAssistantLimits.MaxHopeSchoolLinkLength.ToString(CultureInfo.InvariantCulture))));

        // A program with the same name that is still open: a warning, with a button to use it instead.
        if (!string.IsNullOrEmpty(name))
        {
            var wanted = AssistantText.Fold(name);
            var same = open.FirstOrDefault(p => AssistantText.Fold(p.Name) == wanted);
            if (same is not null)
            {
                issues.Add(Issue(DraftIssueCodes.DuplicateProgramName, false, ("name", same.Name)));
                choices.Add(UseExistingProgramChoice(same.Id, language));
            }
        }

        if (!draft.ProgramCreated && open.Count > 0 && HasHeldCourseOrClassInfo(draft))
            choices.Add(BackToExistingChoice(DraftTarget.Course, language));

        var dto = new ProgramDraftDto(name, draft.ProgramStartDate, draft.ProgramEndDate,
            draft.ProgramDescription, draft.HopeSchoolLink);
        return new ProgramCheckResult(dto, missing, issues, choices);
    }

    private static bool HasHeldCourseOrClassInfo(ClassAssistantDraft draft) =>
        !string.IsNullOrWhiteSpace(draft.NewCourseName) || draft.CourseLevel.HasValue
        || !string.IsNullOrWhiteSpace(draft.CourseText) || draft.CourseId.HasValue
        || !string.IsNullOrWhiteSpace(draft.Name) || draft.Slots is { Count: > 0 }
        || draft.StartDate.HasValue || draft.EndDate.HasValue
        || draft.MentorId.HasValue || !string.IsNullOrWhiteSpace(draft.MentorText);
}
