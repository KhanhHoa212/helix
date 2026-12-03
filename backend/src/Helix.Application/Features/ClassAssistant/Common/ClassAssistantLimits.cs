namespace Helix.Application.Features.ClassAssistant.Common;

public static class ClassAssistantLimits
{
    public const int MaxUserMessages = 20;
    public const int MaxMessageLength = 1000;
    public const int RecentMessagesForAi = 6;
    public const int MaxMentorSuggestions = 5;
    /// <summary>Mentors returned by the search of the review card's mentor picker.</summary>
    public const int MaxMentorOptions = 20;
    public const int MaxCourseChoices = 8;
    public const int DefaultCapacity = 30;
    public const int TitleLength = 80;
    public const int MaxWeeklySlots = 28;
    public const int MaxCapacity = 200;
    public const int MaxNameLength = 200;
    public const int MaxScheduleSummaryLength = 255;
    public const int MaxProgramChoices = 5;
    public const int MaxProgramDescriptionLength = 2000;
    public const int MaxHopeSchoolLinkLength = 255;
    public const int MaxCourseGoalLength = 500;
    public const int MaxCourseDescriptionLength = 2000;
    /// <summary>Planned sessions listed in the review card; the payload is stored as jsonb on every message.</summary>
    public const int MaxSessionsPreview = 60;
}
