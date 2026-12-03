using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>Which thing the draft is assembling. Class = 0, so a draft stored before targets existed reads as a class.</summary>
public enum DraftTarget
{
    Class = 0,
    Course = 1,
    Program = 2
}

public enum PartOfDay
{
    Morning,
    Afternoon,
    Evening
}

/// <summary>One weekly slot of the draft. Times may be empty while the coordinator has only named a day or part of day.</summary>
public sealed record DraftSlot(DayOfWeek Day, TimeOnly? Start, TimeOnly? End, PartOfDay? PartOfDay);

/// <summary>
/// What is being assembled in a conversation: a program, a course or a class. Stored as JSON; the mentor is kept by id
/// only. Every part is kept at once; only the part named by <see cref="Target"/> is checked and shown. The class fields
/// keep their original names, so a draft stored before targets existed still reads as a class draft.
/// </summary>
public sealed record ClassAssistantDraft
{
    public DraftTarget Target { get; init; }

    /// <summary>Set after a program or course was created: the step the user is being asked about (yes or no).</summary>
    public DraftTarget? Awaiting { get; init; }

    /// <summary>
    /// This conversation already created its program / course. A conversation makes at most one of each, so these stop a
    /// second card for the same kind. Absent in drafts stored before they existed: false.
    /// </summary>
    public bool ProgramCreated { get; init; }
    public bool CourseCreated { get; init; }

    /// <summary>True when creating a class that atomically bundles a new program and/or new course on final confirm.</summary>
    public bool BundleToClass { get; init; }
    public bool CreatingProgram { get; init; }
    public bool CreatingCourse { get; init; }

    public long? ProgramId { get; init; }
    public string? ProgramText { get; init; }
    public string? NewProgramName { get; init; }
    public DateOnly? ProgramStartDate { get; init; }
    public DateOnly? ProgramEndDate { get; init; }
    public string? ProgramDescription { get; init; }
    public string? HopeSchoolLink { get; init; }

    public string? NewCourseName { get; init; }
    public CourseLevel? CourseLevel { get; init; }
    public string? CourseLevelText { get; init; }
    public string? CourseGoal { get; init; }
    public string? CourseDescription { get; init; }

    public long? CourseId { get; init; }
    public string? CourseText { get; init; }
    public bool BrowsePrograms { get; init; }
    public string? Name { get; init; }
    public bool NameIsTemplate { get; init; }
    public bool NameDeferred { get; init; }
    public DateOnly? StartDate { get; init; }
    public DateOnly? EndDate { get; init; }
    public IReadOnlyList<DraftSlot>? Slots { get; init; }
    public long? MentorId { get; init; }
    public string? MentorText { get; init; }
    public bool MentorDeferred { get; init; }
    public bool MentorAsked { get; init; }
    public int? Capacity { get; init; }

    public static ClassAssistantDraft Empty { get; } = new();
}
