using Helix.Application.Common.Responses;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Dashboard.DTOs;

public record CoordinatorOperationsDto(
    DateTime AsOfUtc, int OperationalClasses, int InProgressClasses, int PreparationClasses,
    int EnrollmentSeats, int UniqueStudents, int Capacity, int MentorAssigned, int ScheduleConfigured,
    int MissingPeriod, int WithoutSessions, int UpcomingSessions, int CompletedSessions, int CancelledSessions,
    PagedResponse<ClassOperationDto> Classes, List<MentorTeachingLoadDto> MentorLoad);

public record ClassOperationDto(long ClassId, string Name, long CourseId, string CourseName,
    long ProgramId, string ProgramName, ClassStatus Status, int EnrollmentSeats, int Capacity,
    string? MentorName, bool MissingMentor, bool MissingSchedule, bool MissingPeriod, int Sessions,
    int UpcomingSessions);

public record MentorTeachingLoadDto(long MentorId, string Name, int Classes, int EnrollmentSeats);
