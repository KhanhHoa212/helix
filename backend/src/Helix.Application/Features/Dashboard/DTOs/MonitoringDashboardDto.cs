namespace Helix.Application.Features.Dashboard.DTOs;
public record MonitoringAttentionDto(long StudentId, string Name, long ClassId, string ClassName, string CourseName,
    string ProgramName, int MissingAssignments, int LowResults, int Absences, int? AbsenceLimit);
public record MonitoringClassGradeDto(long ClassId, decimal? MeanPercent, int Samples);
public record MonitoringDashboardDto(int ScopeClasses, int UniqueStudents, int StudentsWithEvidence, decimal? MeanPercent,
    int GradeSamples, int GradedStudents, int AttentionStudents, int AttentionRows, List<MonitoringAttentionDto> Attention,
    List<MonitoringClassGradeDto> ClassGrades, int EndedSessions, int ConfirmedSessions);
