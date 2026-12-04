using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public enum DraftField
{
    Course,
    Schedule,
    Dates,
    ProgramName,
    ProgramDates,
    CourseProgram,
    CourseName,
    CourseLevel
}

/// <summary>A problem found in the draft. Args hold language-neutral values the reply composer turns into text.</summary>
public sealed record DraftIssue(string Code, IReadOnlyDictionary<string, string> Args, bool Blocking);

/// <summary>
/// A button the coordinator can press. Field is course | mentor | mentorLater | slot | program | newProgram | newCourse |
/// level | useExisting | continue | finish.
/// </summary>
public sealed record DraftChoice(string Field, string Value, string Label);

public sealed record AssistantTimetable(IReadOnlyList<TimetableSlot> Slots, bool IsConfigured);

public sealed record ResolvedDraftLabels(
    string? CourseName,
    string? ProgramName,
    DateOnly? ProgramStart,
    DateOnly? ProgramEnd,
    string? MentorName,
    AssistantTimetable Timetable,
    string? SelectedProgramName = null,
    int? CoursesInSelectedProgramCount = null,
    int? TotalOpenCoursesCount = null,
    int? TotalOpenProgramsCount = null,
    string? PendingMentorText = null,
    bool HasRelatedCourseMatches = false)
{
    /// <summary>For program and course drafts: no timetable is loaded and there is no class to label.</summary>
    public static ResolvedDraftLabels None { get; } = new(null, null, null, null, null, new AssistantTimetable([], false));
}

public sealed record DraftEvaluation(
    ClassAssistantDraft Draft,
    IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues,
    IReadOnlyList<DraftChoice> Choices,
    bool AskMentor,
    bool CanConfirm,
    int? SessionsPreviewCount,
    ResolvedDraftLabels Labels,
    DraftTarget Target = DraftTarget.Class,
    ProgramDraftDto? Program = null,
    CourseDraftDto? Course = null);

/// <summary>
/// Values of Args["reason"] on a schedule_invalid issue. They are codes, never sentences: the composer writes the
/// sentence in the request language. Any source sentence goes in Args["detail"], for logs only.
/// </summary>
public static class ScheduleInvalidReasons
{
    public const string EndNotAfterStart = "end_not_after_start";
    public const string TooManySlots = "too_many_slots";
    public const string SummaryTooLong = "summary_too_long";
    public const string OverlappingSlots = "overlapping_slots";
    public const string Invalid = "invalid";
}

public static class DraftIssueCodes
{
    public const string CourseNotFound = "course_not_found";
    public const string CourseAmbiguous = "course_ambiguous";
    public const string NoCoursesInProgram = "no_courses_in_program";
    public const string NoOpenCourses = "no_open_courses";
    public const string ProgramDatesMissing = "program_dates_missing";
    public const string DatesOutsideProgram = "dates_outside_program";
    public const string EndBeforeStart = "end_before_start";
    public const string SessionsInPast = "sessions_in_past";
    public const string NoSessionsInPeriod = "no_sessions_in_period";
    public const string SlotNotInTimetable = "slot_not_in_timetable";
    public const string ScheduleInvalid = "schedule_invalid";
    public const string MentorNotFound = "mentor_not_found";
    public const string MentorAmbiguous = "mentor_ambiguous";
    public const string MentorConflict = "mentor_conflict";
    /// <summary>A warning only; it never blocks confirmation.</summary>
    public const string DuplicateClassName = "duplicate_class_name";
    public const string CapacityOutOfRange = "capacity_out_of_range";
    public const string NameInvalid = "name_invalid";

    public const string ProgramNameTooLong = "program_name_too_long";
    public const string ProgramEndBeforeStart = "program_end_before_start";
    public const string ProgramDescriptionTooLong = "program_description_too_long";
    public const string HopeSchoolLinkTooLong = "hope_school_link_too_long";
    /// <summary>A warning only; it never blocks confirmation.</summary>
    public const string DuplicateProgramName = "duplicate_program_name";
    public const string ProgramNotFound = "program_not_found";
    public const string ProgramAmbiguous = "program_ambiguous";
    public const string ProgramClosed = "program_closed";
    public const string CourseNameTooLong = "course_name_too_long";
    public const string CourseGoalTooLong = "course_goal_too_long";
    public const string CourseDescriptionTooLong = "course_description_too_long";
    /// <summary>A warning only; it never blocks confirmation.</summary>
    public const string DuplicateCourseName = "duplicate_course_name";
    /// <summary>Not blocking by itself: the level is already reported as missing.</summary>
    public const string CourseLevelUnclear = "course_level_unclear";
}
