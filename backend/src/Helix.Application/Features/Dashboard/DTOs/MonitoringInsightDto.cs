using Helix.Application.Common.Responses;
namespace Helix.Application.Features.Dashboard.DTOs;
public record MonitoringSkillGradeDto(string Skill, decimal MeanPercent, int Samples);
public record MonitoringMentorDeliveryDto(long MentorId, string Name, int Sessions, int Completed, int ScheduledMinutes);
public record MonitoringSessionReviewDto(long SessionId, long ClassId, string ClassName, string MentorName, DateOnly Date, TimeOnly StartTime, TimeOnly EndTime);
public record MonitoringInsightDto(MonitoringContextDto Context, MonitoringEvidenceDto? Evidence,
    List<MonitoringSkillGradeDto> Skills, PagedResponse<MonitoringMentorDeliveryDto>? Mentors,
    PagedResponse<MonitoringSessionReviewDto>? Sessions, int EndedSessions, int CompletedSessions, int ScheduledMinutes)
{ public PagedResponse<MonitoringAttentionDto>? Attention { get; init; } public int AttentionStudents { get; init; } }
