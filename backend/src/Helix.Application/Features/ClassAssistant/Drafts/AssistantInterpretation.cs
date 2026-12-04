namespace Helix.Application.Features.ClassAssistant.Drafts;

public enum AssistantIntent
{
    ProvideInfo,
    Confirm,
    Cancel,
    OffTopic,
    Inquiry
}

public enum AssistantInquiryTopic
{
    None = 0,
    Programs = 1,
    Courses = 2,
    Slots = 3,
    Mentors = 4,
    Requirements = 5
}

/// <summary>
/// What the model read out of the newest message. A null field means "not mentioned".
/// It never carries anything that writes data.
/// </summary>
public sealed record AssistantInterpretation(
    AssistantIntent Intent,
    long? CourseId,
    string? CourseText,
    string? ClassName,
    bool NameDeferred,
    DateOnly? StartDate,
    DateOnly? EndDate,
    IReadOnlyList<DraftSlot>? Slots,
    string? MentorText,
    bool MentorDeferred,
    int? Capacity,
    DraftTarget? Target = null,
    string? ProgramText = null,
    DateOnly? ProgramStartDate = null,
    DateOnly? ProgramEndDate = null,
    string? ProgramDescription = null,
    string? HopeSchoolLink = null,
    string? NewCourseName = null,
    string? CourseLevelText = null,
    string? CourseGoal = null,
    string? CourseDescription = null,
    long? ProgramId = null,
    AssistantInquiryTopic? InquiryTopic = null)
{
    public bool ProvidesDetailsFor(DraftTarget step) => Target == step || step switch
    {
        DraftTarget.Course => ProgramId.HasValue || NewCourseName is not null || CourseLevelText is not null ||
            CourseGoal is not null || CourseDescription is not null,
        DraftTarget.Class => CourseId.HasValue || CourseText is not null || ClassName is not null || NameDeferred ||
            StartDate.HasValue || EndDate.HasValue || Slots is { Count: > 0 } || MentorText is not null ||
            MentorDeferred || Capacity.HasValue,
        _ => false
    };
}
