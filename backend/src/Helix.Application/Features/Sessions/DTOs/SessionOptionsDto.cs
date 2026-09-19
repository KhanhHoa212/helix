namespace Helix.Application.Features.Sessions.DTOs;

public record SessionOptionsDto(
    IReadOnlyCollection<SessionClassOptionDto> Classes,
    IReadOnlyCollection<SessionMentorOptionDto> Mentors);

public record SessionClassOptionDto(
    long Id,
    string Name,
    long CourseId,
    string CourseName,
    long ProgramId,
    string ProgramName,
    bool CanSchedule);

public record SessionMentorOptionDto(long Id, string Name);
