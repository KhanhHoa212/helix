using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Enums;
using static Helix.Application.Features.ClassAssistant.Drafts.AssistantDraftParts;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Evaluates a bundled class-creation draft that can create a new program and/or new course alongside the class
/// without committing any record until the final review is confirmed. Asks one step at a time (Program -> Course -> Class),
/// then checks the full class schedule, dates against the new or existing program period, and mentor availability.
/// </summary>
public sealed class BundleDraftEvaluator(IApplicationDbContext context, IDateTimeService clock)
{
    public async Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct,
        AssistantCatalog? catalog = null)
    {
        catalog ??= await AssistantCatalog.LoadAsync(context, ct);
        var courses = catalog.OpenCourses;
        var programs = catalog.OpenPrograms;
        var timetable = catalog.Timetable;
        var classEval = new ClassAssistantDraftEvaluator(context, clock);

        // Normalize slots and silently resolve unambiguous mentors upfront without surfacing premature Class errors.
        var normalized = draft;
        var scheduleIssues = new List<DraftIssue>();
        var scheduleChoices = new List<DraftChoice>();
        var scheduleMissing = new List<DraftField>();
        var scheduleOk = ClassAssistantDraftEvaluator.ResolveSchedule(
            ref normalized, timetable, scheduleIssues, scheduleChoices, scheduleMissing);
        draft = draft with { Slots = normalized.Slots };

        string? earlyMentorName = null;
        string? earlyPendingMentor = null;
        if (draft.MentorId is { } chosenId)
            earlyMentorName = await LoadActiveMentorNameAsync(context, chosenId, ct);
        else if (!draft.MentorDeferred && !string.IsNullOrWhiteSpace(draft.MentorText))
            (draft, earlyMentorName, earlyPendingMentor) = await classEval.EvaluateMentorEarlyAsync(draft, ct, catalog);

        // 1. Program stage (new program or existing program lookup for a new course)
        ProgramCheckResult? programCheck = null;
        AssistantProgramOption? effectiveProgram = null;
        var courseIssues = new List<DraftIssue>();
        var courseChoices = new List<DraftChoice>();

        if (draft.CreatingProgram)
        {
            programCheck = new ProgramDraftEvaluator(context).Check(draft, programs, language);
            var programReady = programCheck.Missing.Count == 0 && !programCheck.Issues.Any(i => i.Blocking);
            if (programReady)
            {
                effectiveProgram = new AssistantProgramOption(
                    0,
                    programCheck.Dto.Name!,
                    DateTimeOffset.UtcNow,
                    draft.ProgramStartDate,
                    draft.ProgramEndDate,
                    ProgramStatus.Active);
            }
        }
        else if (draft.CreatingCourse)
        {
            effectiveProgram = await ResolveProgramAsync(
                context, draft, programs, language, ClassAssistantLimits.MaxProgramChoices,
                addDefaultChoices: true, courseIssues, courseChoices, ct);
            draft = draft with { ProgramId = effectiveProgram?.Id, ProgramText = effectiveProgram is null ? draft.ProgramText : null };
        }

        // 2. Course stage
        var courseCheck = draft.CreatingCourse
            ? await new CourseDraftEvaluator(context).CheckAsync(
                draft,
                draft.CreatingProgram && effectiveProgram is null ? null : effectiveProgram,
                language,
                draft.CreatingProgram && effectiveProgram is null ? [] : courseIssues,
                draft.CreatingProgram && effectiveProgram is null ? [] : courseChoices,
                ct)
            : null;

        if (draft.CreatingProgram && (programCheck!.Missing.Count > 0 || programCheck.Issues.Any(i => i.Blocking)))
        {
            var stageDraft = draft with { Target = DraftTarget.Program };
            var stageLabels = new ResolvedDraftLabels(
                courseCheck?.Dto.Name,
                programCheck.Dto.Name,
                draft.ProgramStartDate,
                draft.ProgramEndDate,
                earlyMentorName,
                timetable,
                TotalOpenCoursesCount: courses.Count,
                TotalOpenProgramsCount: programs.Count,
                PendingMentorText: earlyPendingMentor);
            return new DraftEvaluation(
                stageDraft,
                programCheck.Missing,
                programCheck.Issues,
                programCheck.Choices,
                AskMentor: false,
                CanConfirm: false,
                SessionsPreviewCount: null,
                stageLabels,
                DraftTarget.Program,
                programCheck.Dto,
                courseCheck?.Dto);
        }

        if (draft.CreatingCourse && (effectiveProgram is null || courseCheck!.Missing.Count > 0 || courseCheck.Issues.Any(i => i.Blocking)))
        {
            var stageDraft = draft with { Target = DraftTarget.Course };
            var stageLabels = new ResolvedDraftLabels(
                courseCheck!.Dto.Name,
                effectiveProgram?.Name ?? programCheck?.Dto.Name,
                effectiveProgram?.StartDate ?? draft.ProgramStartDate,
                effectiveProgram?.EndDate ?? draft.ProgramEndDate,
                earlyMentorName,
                timetable,
                TotalOpenCoursesCount: courses.Count,
                TotalOpenProgramsCount: programs.Count,
                PendingMentorText: earlyPendingMentor);
            return new DraftEvaluation(
                stageDraft,
                courseCheck.Missing,
                courseCheck.Issues,
                courseCheck.Choices,
                AskMentor: false,
                CanConfirm: false,
                SessionsPreviewCount: null,
                stageLabels,
                DraftTarget.Course,
                programCheck?.Dto,
                courseCheck.Dto);
        }

        // 3. Class stage (Program and Course are valid)
        AssistantCourseOption? effectiveCourse;
        if (draft.CreatingCourse)
        {
            effectiveCourse = new AssistantCourseOption(
                0,
                courseCheck!.Dto.Name!,
                effectiveProgram!.Name,
                effectiveProgram.StartDate,
                effectiveProgram.EndDate,
                effectiveProgram.Status,
                effectiveProgram.Id);
        }
        else
        {
            effectiveCourse = courses.FirstOrDefault(c => c.Id == draft.CourseId);
        }

        if (effectiveCourse is null)
            return await new ClassAssistantDraftEvaluator(context, clock)
                .EvaluateAsync(draft with { BundleToClass = false, CreatingProgram = false, CreatingCourse = false, Target = DraftTarget.Class },
                    language, ct, catalog);

        var classIssues = new List<DraftIssue>(scheduleIssues);
        var classChoices = new List<DraftChoice>(scheduleChoices);
        var classMissing = new List<DraftField>(scheduleMissing);

        var datesValid = classEval.CheckDates(draft, effectiveCourse, scheduleOk, language, classIssues, classChoices, classMissing);
        var ready = scheduleOk && datesValid;

        draft = await classEval.ResolveNameAsync(draft, effectiveCourse, language, classIssues, ct);
        if (draft.Capacity is { } capacity && (capacity < 1 || capacity > ClassAssistantLimits.MaxCapacity))
            classIssues.Add(Issue(DraftIssueCodes.CapacityOutOfRange, true, ("capacity", capacity.ToString(CultureInfo.InvariantCulture))));

        string? mentorName = earlyMentorName;
        string? pendingMentorText = earlyPendingMentor;
        var askMentor = false;
        if (ready)
        {
            (draft, mentorName, askMentor) = await classEval.EvaluateMentorAsync(draft, effectiveCourse, language, classIssues, classChoices, ct, catalog);
            pendingMentorText = mentorName is null && !draft.MentorDeferred && !string.IsNullOrWhiteSpace(draft.MentorText)
                ? draft.MentorText
                : null;
        }

        var upstreamWarnings = (programCheck?.Issues.Where(i => !i.Blocking) ?? [])
            .Concat(courseCheck?.Issues.Where(i => !i.Blocking) ?? []);
        var allIssues = upstreamWarnings.Concat(classIssues).ToList();
        var upstreamChoices = (programCheck?.Choices.Where(c => c.Field == "useExisting") ?? [])
            .Concat(courseCheck?.Choices.Where(c => c.Field == "useExisting") ?? []);
        var allChoices = classChoices.Concat(upstreamChoices).ToList();

        var canConfirm = classMissing.Count == 0 && !classIssues.Any(i => i.Blocking);
        int? preview = canConfirm
            ? ClassAssistantSchedule.CountSessions(draft.StartDate!.Value, draft.EndDate!.Value,
                draft.Slots!.Select(s => (s.Day, s.Start!.Value)))
            : null;

        draft = draft with { Target = DraftTarget.Class };
        var labels = new ResolvedDraftLabels(
            effectiveCourse.CourseName,
            effectiveCourse.ProgramName,
            effectiveCourse.ProgramStart,
            effectiveCourse.ProgramEnd,
            mentorName,
            timetable,
            TotalOpenCoursesCount: courses.Count,
            TotalOpenProgramsCount: programs.Count,
            PendingMentorText: pendingMentorText);

        return new DraftEvaluation(
            draft,
            classMissing,
            allIssues,
            allChoices,
            askMentor,
            canConfirm,
            preview,
            labels,
            DraftTarget.Class,
            programCheck?.Dto,
            courseCheck?.Dto);
    }
}
