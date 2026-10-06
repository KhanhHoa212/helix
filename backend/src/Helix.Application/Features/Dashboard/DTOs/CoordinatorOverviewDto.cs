using Helix.Domain.Enums;

namespace Helix.Application.Features.Dashboard.DTOs;

public record CoordinatorOverviewDto(
    DateTime AsOfUtc,
    DateOnly WeekStart,
    DateOnly WeekEnd,
    int ActiveProgramsCount,
    int DraftProgramsCount,
    int OperationalClassesCount,
    int AssignedClassesCount,
    int ClassesNeedingSetupCount,
    int SessionsThisWeek,
    int SessionsToday,
    int ActiveEnrollmentSeats,
    List<DailySessionCountDto> WeeklyActivity,
    List<ProgramEnrollmentDto> EnrollmentByProgram,
    List<ProgramPulseDto> Programs,
    List<ClassSetupIssueDto> Attention,
    int PreparationClassesCount,
    List<ClassSetupIssueDto> Preparation);

public record DailySessionCountDto(DateOnly Date, int Sessions);
public record ProgramEnrollmentDto(string Name, int Seats);
public record ProgramPulseDto(long Id, string Name, int Classes, int Enrolled, int Capacity);
public record ClassSetupIssueDto(long ClassId, string ClassName, string CourseName,
    bool MissingMentor, bool MissingSchedule, bool MissingPeriod,
    string ProgramName, ProgramStatus ProgramStatus);
