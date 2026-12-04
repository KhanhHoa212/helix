namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// The moves between the program, course and class steps of one conversation. Pure functions on the draft: whatever
/// the coordinator already said about a later step (schedule, dates, mentor, capacity) is kept.
/// </summary>
public static class ClassAssistantSteps
{
    /// <summary>A program was just created: remember it and wait for the answer to "create a course?".</summary>
    public static ClassAssistantDraft AfterProgramCreated(ClassAssistantDraft draft, long programId) => draft with
    {
        ProgramId = programId,
        ProgramText = null,
        NewProgramName = null,
        ProgramStartDate = null,
        ProgramEndDate = null,
        ProgramDescription = null,
        HopeSchoolLink = null,
        ProgramCreated = true,
        CreatingProgram = false,
        Awaiting = DraftTarget.Course
    };

    /// <summary>A course was just created: remember it and wait for the answer to "create a class?".</summary>
    public static ClassAssistantDraft AfterCourseCreated(ClassAssistantDraft draft, long courseId) => draft with
    {
        CourseId = courseId,
        CourseText = null,
        NewCourseName = null,
        CourseLevel = null,
        CourseLevelText = null,
        CourseGoal = null,
        CourseDescription = null,
        CourseCreated = true,
        CreatingCourse = false,
        BundleToClass = false,
        Awaiting = DraftTarget.Class
    };

    /// <summary>True when the draft already holds any class detail typed by the coordinator.</summary>
    internal static bool HasHeldClassInfo(ClassAssistantDraft draft) =>
        (!draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name))
        || draft.NameDeferred
        || draft.StartDate.HasValue
        || draft.EndDate.HasValue
        || draft.Slots is { Count: > 0 }
        || draft.MentorId.HasValue
        || !string.IsNullOrWhiteSpace(draft.MentorText)
        || draft.MentorDeferred
        || draft.Capacity.HasValue;

    /// <summary>The user said yes: move to the step that was being asked about.</summary>
    public static ClassAssistantDraft Continue(ClassAssistantDraft draft) =>
        draft.Awaiting is { } next ? draft with { Target = next, Awaiting = null } : draft;

    public static ClassAssistantDraft StartNewCourse(ClassAssistantDraft draft, string? name)
    {
        var bundle = !draft.ProgramCreated && !draft.CourseCreated
            && (draft.BundleToClass || draft.Target == DraftTarget.Class || HasHeldClassInfo(draft));
        return draft with
        {
            Target = DraftTarget.Course,
            BundleToClass = bundle,
            CreatingCourse = bundle,
            NewCourseName = string.IsNullOrWhiteSpace(name) ? null : name.Trim(),
            CourseId = null,
            CourseText = null,
            BrowsePrograms = false
        };
    }

    public static ClassAssistantDraft StartNewProgram(ClassAssistantDraft draft, string? name)
    {
        var bundle = !draft.ProgramCreated && !draft.CourseCreated
            && (draft.BundleToClass || draft.Target == DraftTarget.Class || HasHeldClassInfo(draft));
        return draft with
        {
            Target = DraftTarget.Program,
            BundleToClass = bundle,
            CreatingProgram = bundle,
            CreatingCourse = bundle && (draft.CreatingCourse || (!draft.CourseId.HasValue && !draft.CourseCreated)),
            NewProgramName = string.IsNullOrWhiteSpace(name) ? null : name.Trim(),
            ProgramId = null,
            ProgramText = null,
            BrowsePrograms = false
        };
    }

    public static ClassAssistantDraft ReturnToExistingCourses(ClassAssistantDraft draft) => draft with
    {
        Target = DraftTarget.Class,
        BundleToClass = false,
        CreatingProgram = false,
        CreatingCourse = false,
        NewCourseName = null,
        CourseLevel = null,
        CourseLevelText = null,
        CourseGoal = null,
        CourseDescription = null,
        CourseId = null,
        CourseText = null,
        BrowsePrograms = false
    };

    public static ClassAssistantDraft ReturnToCourseSelection(ClassAssistantDraft draft) => draft with
    {
        Target = DraftTarget.Course,
        CreatingProgram = false,
        NewProgramName = null,
        ProgramStartDate = null,
        ProgramEndDate = null,
        ProgramDescription = null,
        HopeSchoolLink = null,
        ProgramId = null,
        ProgramText = null,
        BrowsePrograms = false
    };

    public static ClassAssistantDraft ClearProgramDraft(ClassAssistantDraft draft) => draft with
    {
        CreatingProgram = false,
        NewProgramName = null,
        ProgramStartDate = null,
        ProgramEndDate = null,
        ProgramDescription = null,
        HopeSchoolLink = null
    };

    public static ClassAssistantDraft UseExistingProgram(ClassAssistantDraft draft, long programId) => draft with
    {
        ProgramId = programId,
        ProgramText = null,
        CreatingProgram = false,
        NewProgramName = null,
        ProgramStartDate = null,
        ProgramEndDate = null,
        ProgramDescription = null,
        HopeSchoolLink = null,
        BrowsePrograms = false,
        Target = DraftTarget.Course
    };

    public static ClassAssistantDraft UseExistingCourse(ClassAssistantDraft draft, long courseId) => draft with
    {
        CourseId = courseId,
        CourseText = null,
        BundleToClass = false,
        CreatingProgram = false,
        CreatingCourse = false,
        NewCourseName = null,
        CourseLevel = null,
        CourseLevelText = null,
        CourseGoal = null,
        CourseDescription = null,
        BrowsePrograms = false,
        Target = DraftTarget.Class
    };
}
