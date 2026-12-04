namespace Helix.Application.Features.ClassAssistant.Drafts;

public static class ClassAssistantDraftMerger
{
    public static ClassAssistantDraft Merge(ClassAssistantDraft current, AssistantInterpretation interpretation)
    {
        if (interpretation.Intent == AssistantIntent.Cancel)
            return ClassAssistantDraft.Empty with { ProgramCreated = current.ProgramCreated, CourseCreated = current.CourseCreated };

        var draft = current;

        if (interpretation.CourseId.HasValue)
            draft = draft with
            {
                CourseId = interpretation.CourseId,
                CourseText = null,
                BrowsePrograms = false,
                BundleToClass = false,
                CreatingProgram = false,
                CreatingCourse = false,
                NewCourseName = null,
                CourseLevel = null,
                CourseLevelText = null,
                CourseGoal = null,
                CourseDescription = null,
                Target = DraftTarget.Class
            };
        else if (!string.IsNullOrWhiteSpace(interpretation.CourseText))
        {
            // While creating a new course whose name is still missing, rescue courseText misclassifications into NewCourseName.
            if ((draft.Target == DraftTarget.Course || draft.CreatingCourse)
                && string.IsNullOrWhiteSpace(interpretation.NewCourseName)
                && string.IsNullOrWhiteSpace(draft.NewCourseName)
                && interpretation.Target != DraftTarget.Class)
            {
                draft = draft with { NewCourseName = interpretation.CourseText.Trim(), CourseText = null, BrowsePrograms = false };
            }
            else if (draft.Target == DraftTarget.Program && draft.CreatingProgram
                && string.IsNullOrWhiteSpace(interpretation.ProgramText)
                && string.IsNullOrWhiteSpace(draft.NewProgramName)
                && interpretation.Target != DraftTarget.Class)
            {
                draft = draft with { NewProgramName = interpretation.CourseText.Trim(), ProgramText = null, BrowsePrograms = false };
            }
            else
            {
                draft = draft with { CourseId = null, CourseText = interpretation.CourseText.Trim(), BrowsePrograms = false };
            }
        }

        if (!string.IsNullOrWhiteSpace(interpretation.ClassName))
            draft = draft with { Name = interpretation.ClassName.Trim(), NameIsTemplate = false, NameDeferred = false };
        if (interpretation.NameDeferred)
            draft = draft with { Name = null, NameDeferred = true };

        // While actively asking Program dates on the Program step, bare dates without class schedule/name hints belong to the Program.
        var routeDatesToProgram = draft.Target == DraftTarget.Program
            && !draft.ProgramCreated
            && interpretation.Target != DraftTarget.Class
            && !interpretation.ProgramStartDate.HasValue
            && !interpretation.ProgramEndDate.HasValue
            && (interpretation.StartDate.HasValue || interpretation.EndDate.HasValue)
            && (!draft.ProgramStartDate.HasValue || !draft.ProgramEndDate.HasValue)
            && string.IsNullOrWhiteSpace(interpretation.ClassName)
            && interpretation.Slots is null
            && !interpretation.Capacity.HasValue;

        if (routeDatesToProgram)
        {
            if (interpretation.StartDate.HasValue) draft = draft with { ProgramStartDate = interpretation.StartDate };
            if (interpretation.EndDate.HasValue) draft = draft with { ProgramEndDate = interpretation.EndDate };
        }
        else
        {
            if (interpretation.StartDate.HasValue) draft = draft with { StartDate = interpretation.StartDate };
            if (interpretation.EndDate.HasValue) draft = draft with { EndDate = interpretation.EndDate };
        }
        if (interpretation.Slots is not null) draft = draft with { Slots = interpretation.Slots };

        if (!string.IsNullOrWhiteSpace(interpretation.MentorText))
            draft = draft with { MentorId = null, MentorDeferred = false, MentorText = interpretation.MentorText.Trim() };
        if (interpretation.MentorDeferred)
            draft = draft with { MentorId = null, MentorText = null, MentorDeferred = true };

        if (interpretation.Capacity.HasValue) draft = draft with { Capacity = interpretation.Capacity };

        draft = MergeProgramAndCourse(draft, interpretation);

        return ResetMentorAskIfScheduleChanged(current, draft);
    }

    private static ClassAssistantDraft MergeProgramAndCourse(ClassAssistantDraft draft, AssistantInterpretation interpretation)
    {
        var requestedTarget = interpretation.Target;
        if (requestedTarget is null)
        {
            if (draft.Target == DraftTarget.Class && !draft.CourseCreated && !string.IsNullOrWhiteSpace(interpretation.NewCourseName))
                requestedTarget = DraftTarget.Course;
            else if (draft.Target != DraftTarget.Program && !draft.ProgramCreated
                && !string.IsNullOrWhiteSpace(interpretation.ProgramText)
                && (interpretation.ProgramStartDate.HasValue || interpretation.ProgramEndDate.HasValue))
                requestedTarget = DraftTarget.Program;
        }

        // Null means the user did not say which step: stay where we are.
        // A conversation makes at most one program and one course: asking for another changes nothing here.
        if (requestedTarget is { } target
            && !(target == DraftTarget.Program && draft.ProgramCreated)
            && !(target == DraftTarget.Course && draft.CourseCreated))
        {
            if (target == DraftTarget.Class && draft.Target == DraftTarget.Course && !draft.CourseCreated && !draft.BundleToClass)
                draft = ClassAssistantSteps.ReturnToExistingCourses(draft);
            else if (target == DraftTarget.Class && draft.Target == DraftTarget.Program && !draft.ProgramCreated && !draft.BundleToClass)
                draft = ClassAssistantSteps.ClearProgramDraft(draft) with { Target = DraftTarget.Class, BrowsePrograms = false };
            else if (target == DraftTarget.Course && draft.Target == DraftTarget.Program && !draft.ProgramCreated && !draft.CreatingProgram)
                draft = ClassAssistantSteps.ReturnToCourseSelection(draft);
            else if (target == DraftTarget.Course && !draft.ProgramCreated && !draft.CourseCreated
                && (draft.BundleToClass || ClassAssistantSteps.HasHeldClassInfo(draft)))
                draft = ClassAssistantSteps.StartNewCourse(draft, interpretation.NewCourseName ?? draft.NewCourseName);
            else if (target == DraftTarget.Program && !draft.ProgramCreated && !draft.CourseCreated
                && (draft.BundleToClass || ClassAssistantSteps.HasHeldClassInfo(draft)))
                draft = ClassAssistantSteps.StartNewProgram(draft, draft.NewProgramName);
            else
                draft = draft with { Target = target, BrowsePrograms = false };
        }

        // Choosing a program while drafting a class narrows the course step unless a course was also chosen here.
        if (interpretation.ProgramId.HasValue && draft.Target != DraftTarget.Program)
        {
            var changed = draft.ProgramId != interpretation.ProgramId;
            draft = draft with
            {
                ProgramId = interpretation.ProgramId,
                ProgramText = null,
                CreatingProgram = false,
                NewProgramName = null,
                ProgramStartDate = null,
                ProgramEndDate = null,
                ProgramDescription = null,
                HopeSchoolLink = null,
                BrowsePrograms = false,
                CourseId = changed && !interpretation.CourseId.HasValue ? null : draft.CourseId,
                CourseText = changed && string.IsNullOrWhiteSpace(interpretation.CourseText) ? null : draft.CourseText
            };
        }
        else if (!string.IsNullOrWhiteSpace(interpretation.ProgramText))
        {
            // The program the user named is the new program's name while a program is being made, else a search text.
            draft = draft.Target == DraftTarget.Program || draft.CreatingProgram
                ? draft with { NewProgramName = interpretation.ProgramText.Trim(), ProgramText = null }
                : draft with
                {
                    ProgramId = null,
                    ProgramText = interpretation.ProgramText.Trim(),
                    BrowsePrograms = false,
                    CourseId = !interpretation.CourseId.HasValue && draft.Target == DraftTarget.Class ? null : draft.CourseId
                };
        }

        if (interpretation.ProgramStartDate.HasValue) draft = draft with { ProgramStartDate = interpretation.ProgramStartDate };
        if (interpretation.ProgramEndDate.HasValue) draft = draft with { ProgramEndDate = interpretation.ProgramEndDate };
        if (!string.IsNullOrWhiteSpace(interpretation.ProgramDescription))
            draft = draft with { ProgramDescription = interpretation.ProgramDescription.Trim() };
        if (!string.IsNullOrWhiteSpace(interpretation.HopeSchoolLink))
            draft = draft with { HopeSchoolLink = interpretation.HopeSchoolLink.Trim() };

        if (!string.IsNullOrWhiteSpace(interpretation.NewCourseName))
            draft = draft with { NewCourseName = interpretation.NewCourseName.Trim() };
        if (!string.IsNullOrWhiteSpace(interpretation.CourseLevelText))
            draft = draft with
            {
                CourseLevelText = interpretation.CourseLevelText.Trim(),
                CourseLevel = CourseLevelText.Parse(interpretation.CourseLevelText)
            };
        if (!string.IsNullOrWhiteSpace(interpretation.CourseGoal))
            draft = draft with { CourseGoal = interpretation.CourseGoal.Trim() };
        if (!string.IsNullOrWhiteSpace(interpretation.CourseDescription))
            draft = draft with { CourseDescription = interpretation.CourseDescription.Trim() };

        return draft;
    }

    /// <summary>
    /// A new schedule or period is a new question for "who is free", so ask again unless a mentor
    /// was chosen or deferred. Slots are compared by content, because the model returns a fresh list each time.
    /// </summary>
    public static ClassAssistantDraft ResetMentorAskIfScheduleChanged(ClassAssistantDraft before, ClassAssistantDraft after)
    {
        var changed = before.StartDate != after.StartDate
            || before.EndDate != after.EndDate
            || !SameSlots(before.Slots, after.Slots);
        if (changed && after.MentorId is null && !after.MentorDeferred && after.MentorAsked)
            return after with { MentorAsked = false };
        return after;
    }

    public static bool SameSlots(IReadOnlyList<DraftSlot>? left, IReadOnlyList<DraftSlot>? right)
    {
        var a = Ordered(left);
        var b = Ordered(right);
        if (a.Count != b.Count) return false;
        for (var i = 0; i < a.Count; i++)
            if (a[i] != b[i]) return false;
        return true;
    }

    private static List<DraftSlot> Ordered(IReadOnlyList<DraftSlot>? slots) => slots is null
        ? []
        : slots.OrderBy(s => s.Day).ThenBy(s => s.Start).ThenBy(s => s.End).ToList();
}
