namespace Helix.Application.Features.Sessions.DTOs;

public record SessionOptionsDto(
    IReadOnlyCollection<SessionClassOptionDto> Classes,
    IReadOnlyCollection<SessionMentorOptionDto> Mentors);

public record SessionClassOptionDto(long Id, string Name);

public record SessionMentorOptionDto(long Id, string Name);
