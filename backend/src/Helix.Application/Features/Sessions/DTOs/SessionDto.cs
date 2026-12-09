using Helix.Domain.Enums;

namespace Helix.Application.Features.Sessions.DTOs;

public record SessionDto(
    long Id,
    long ClassId,
    string ClassName,
    long MentorId,
    string MentorName,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    SessionStatus Status,
    string? MeetingLink,
    string? RecordingLink,
    string? Notes,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? Title = null,
    int MaterialsCount = 0,
    int AssignmentsCount = 0,
    int? ClassSessionNumber = null,
    bool HasMeetingLink = false);
