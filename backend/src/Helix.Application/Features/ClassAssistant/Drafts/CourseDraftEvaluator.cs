using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.ClassAssistant.Drafts.AssistantDraftParts;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public sealed record CourseCheckResult(
    CourseDraftDto Dto,
    IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues,
    IReadOnlyList<DraftChoice> Choices);

/// <summary>
/// Checks a course draft against every rule of CreateCourseCommandValidator and CreateCourseCommandHandler (the program
/// must exist and be open). The level is never guessed: it only comes from <see cref="CourseLevelText"/>.
/// </summary>
public sealed class CourseDraftEvaluator(IApplicationDbContext context)
{
    public async Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct,
        AssistantCatalog? catalog = null)
    {
        var issues = new List<DraftIssue>();
        var choices = new List<DraftChoice>();
        var programs = catalog?.OpenPrograms ?? await ClassAssistantContextLoader.LoadOpenProgramsAsync(context, ct);

        // 1. Program
        var program = await ResolveProgramAsync(context, draft, programs, language, ClassAssistantLimits.MaxProgramChoices,
            addDefaultChoices: true, issues, choices, ct);
        draft = draft with { ProgramId = program?.Id, ProgramText = program is null ? draft.ProgramText : null };

        var check = await CheckAsync(draft, program, language, issues, choices, ct);

        var mentorName = draft.MentorId is { } chosenMentorId
            ? await LoadActiveMentorNameAsync(context, chosenMentorId, ct)
            : null;
        var labels = ResolvedDraftLabels.None with
        {
            MentorName = mentorName,
            PendingMentorText = mentorName is null && !draft.MentorDeferred ? draft.MentorText : null,
            TotalOpenProgramsCount = programs.Count
        };

        var canConfirm = check.Missing.Count == 0 && !check.Issues.Any(i => i.Blocking);
        return new DraftEvaluation(draft, check.Missing, check.Issues, check.Choices, false, canConfirm, null, labels,
            DraftTarget.Course, null, check.Dto);
    }

    internal async Task<CourseCheckResult> CheckAsync(
        ClassAssistantDraft draft,
        AssistantProgramOption? program,
        string language,
        List<DraftIssue> issues,
        List<DraftChoice> choices,
        CancellationToken ct)
    {
        var missing = new List<DraftField>();
        if (program is null) missing.Add(DraftField.CourseProgram);

        // 2. Name
        var name = draft.NewCourseName?.Trim();
        if (string.IsNullOrEmpty(name)) missing.Add(DraftField.CourseName);
        else if (name.Length > ClassAssistantLimits.MaxNameLength)
            issues.Add(Issue(DraftIssueCodes.CourseNameTooLong, true,
                ("max", ClassAssistantLimits.MaxNameLength.ToString(CultureInfo.InvariantCulture))));

        // 3. Level: only the three names count; anything else is asked with buttons (only after program is chosen).
        if (draft.CourseLevel is null)
        {
            missing.Add(DraftField.CourseLevel);
            if (program is not null) choices.AddRange(LevelChoices(language));
            if (!string.IsNullOrWhiteSpace(draft.CourseLevelText))
                issues.Add(Issue(DraftIssueCodes.CourseLevelUnclear, false, ("text", draft.CourseLevelText.Trim())));
        }

        if (draft.CourseGoal?.Trim().Length > ClassAssistantLimits.MaxCourseGoalLength)
            issues.Add(Issue(DraftIssueCodes.CourseGoalTooLong, true,
                ("max", ClassAssistantLimits.MaxCourseGoalLength.ToString(CultureInfo.InvariantCulture))));
        if (draft.CourseDescription?.Trim().Length > ClassAssistantLimits.MaxCourseDescriptionLength)
            issues.Add(Issue(DraftIssueCodes.CourseDescriptionTooLong, true,
                ("max", ClassAssistantLimits.MaxCourseDescriptionLength.ToString(CultureInfo.InvariantCulture))));

        // 4. A course with the same name in the same existing program that is not archived: a warning, with a button to use it.
        if (program is not null && program.Id > 0 && !string.IsNullOrEmpty(name) && context.Courses is not null)
        {
            var wanted = AssistantText.Fold(name);
            var existing = await context.Courses.AsNoTracking()
                .Where(c => c.ProgramId == program.Id && c.Status != CourseStatus.Archived)
                .OrderBy(c => c.Id)
                .Select(c => new { c.Id, c.Name })
                .ToListAsync(ct);
            var same = existing.FirstOrDefault(c => AssistantText.Fold(c.Name) == wanted);
            if (same is not null)
            {
                issues.Add(Issue(DraftIssueCodes.DuplicateCourseName, false, ("name", same.Name)));
                choices.Add(UseExistingCourseChoice(same.Id, language));
            }
        }

        if (!draft.CourseCreated && !draft.ProgramCreated
            && context.Courses is not null
            && await context.Courses.AsNoTracking().AnyAsync(c => c.Status != CourseStatus.Archived
                && c.Program.Status != ProgramStatus.Completed && c.Program.Status != ProgramStatus.Archived, ct))
            choices.Add(BackToExistingChoice(DraftTarget.Class, language));

        var dto = new CourseDraftDto(program?.Id is > 0 ? program.Id : null, program?.Name, name, draft.CourseLevel,
            draft.CourseGoal, draft.CourseDescription);
        return new CourseCheckResult(dto, missing, issues, choices);
    }
}
