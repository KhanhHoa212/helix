using Helix.Application.Common.Responses;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Dashboard.DTOs;

public record CoordinatorOperationsDto(
    DateTime AsOfUtc, int OperationalClasses, int InProgressClasses, int PreparationClasses,
    int EnrollmentSeats, int UniqueStudents, int Capacity, int MentorAssigned, int ScheduleConfigured,
    int MissingPeriod, int WithoutSessions, int UpcomingSessions, int CompletedSessions, int CancelledSessions,
    PagedResponse<ClassOperationDto> Classes, List<MentorTeachingLoadDto> MentorLoad,
    int InProgressMissingSetup = 0, int UpcomingClasses = 0, int UpcomingMissingSetup = 0,
    int InProgressSeats = 0, int UpcomingSeats = 0, int TeachingSetupCompleteCount = 0)
{
    // Counts before the problem filter; grain is classes or student-class enrollments.
    public Dictionary<string, int> AttentionCounts { get; init; } = [];
    public int PastEndClasses { get; init; }
    public int StatusReviewClasses { get; init; }
    public MonitoringContextDto? Context { get; init; }
}

public record ClassOperationDto(long ClassId, string Name, long CourseId, string CourseName,
    long ProgramId, string ProgramName, ClassStatus Status, int EnrollmentSeats, int Capacity,
    string? MentorName, bool MissingMentor, bool MissingSchedule, bool MissingPeriod, int Sessions,
    int UpcomingSessions, int NonCancelledSessions = 0, DateOnly? StartDate = null, DateOnly? EndDate = null,
    bool IsTeachingSetupComplete = false, bool MissingSessions = false, string DeliveryState = "NotStarted", bool StatusNeedsReview = false, string? PeriodIssue = null);

public record MentorTeachingLoadDto(long MentorId, string Name, int Classes, int EnrollmentSeats);
