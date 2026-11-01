using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight;
public class GetMonitoringInsightQueryHandler(IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock) : IRequestHandler<GetMonitoringInsightQuery, MonitoringInsightDto>
{
    public async Task<MonitoringInsightDto> Handle(GetMonitoringInsightQuery request, CancellationToken ct)
    {
        request = request with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, user, request, ct) };
        await MonitoringQueries.ValidateHierarchyAsync(db, request, ct);
        var period = MonitoringPeriod.Resolve(request, clock.UtcNow);
        if (request.Kind == "attention")
        {
            var dashboard = await MonitoringDashboardQueries.Read(db, request with { Problem = null }, period, [], ct, request.PageSize, request.PageNumber, request.Problem);
            return new(period.Context(request), null, [], null, null, 0, 0, 0) { AttentionStudents = dashboard.AttentionStudents, Attention = new() { Items = dashboard.Attention, TotalCount = dashboard.AttentionRows, PageNumber = request.PageNumber, PageSize = request.PageSize } };
        }
        if (request.Kind != "teaching")
        {
            var evidence = await new GetMonitoringEvidenceQueryHandler(db, user, clock).Handle(new GetMonitoringEvidenceQuery(request) { Kind = request.Kind == "attendance" ? "attendance" : "assignments", Problem = request.Kind == "grades" && request.Problem is null or "All" ? "Returned" : request.Problem }, ct);
            var scores = LearningMonitoringQueries.Assignments(db, request, period.FromUtc, period.UntilUtc).Where(w => w.ReturnedScorePercent != null);
            var skills = await (from w in scores join skill in db.SkillAreas.AsNoTracking() on w.SkillAreaId equals skill.Id
                group w by new { skill.Id, skill.Name } into g orderby g.Key.Name, g.Key.Id
                select new MonitoringSkillGradeDto(g.Key.Name, g.Average(w => w.ReturnedScorePercent)!.Value, g.Count())).ToListAsync(ct);
            return new(period.Context(request), evidence, skills, null, null, 0, 0, 0);
        }
        var ids = MonitoringQueries.Classes(db, request).Select(c => c.Id);
        var sessions = db.Sessions.AsNoTracking().Where(s => ids.Contains(s.ClassId) && s.Status != SessionStatus.Cancelled
            && s.SessionDate >= period.From && (s.SessionDate < period.To || s.SessionDate == period.To && s.EndTime <= period.EndLocalTime));
        if (request.MentorId.HasValue) sessions = sessions.Where(s => s.MentorId == request.MentorId);
        var mentorGroups = sessions.GroupBy(s => new { s.MentorId, s.Mentor.FullName }).Select(g => new {
            g.Key.MentorId, Name = g.Key.FullName, Sessions = g.Count(), Completed = g.Count(s => s.Status == SessionStatus.Done),
            Minutes = g.Sum(s => s.EndTime.Hour * 60 + s.EndTime.Minute - s.StartTime.Hour * 60 - s.StartTime.Minute)
        });
        var mentors = await mentorGroups.OrderByDescending(g => g.Sessions - g.Completed).ThenBy(g => g.Name).ThenBy(g => g.MentorId)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(g => new MonitoringMentorDeliveryDto(g.MentorId, g.Name, g.Sessions, g.Completed, g.Minutes)).ToListAsync(ct);
        var sessionPage = request.SessionPageNumber ?? request.PageNumber;
        var pending = sessions.Where(s => s.Status != SessionStatus.Done);
        var rows = await pending.OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
            .Skip((sessionPage - 1) * request.PageSize).Take(request.PageSize)
            .Select(s => new MonitoringSessionReviewDto(s.Id, s.ClassId, s.Class.Name, s.Mentor.FullName, s.SessionDate, s.StartTime, s.EndTime)).ToListAsync(ct);
        return new(period.Context(request), null, [], new() { Items = mentors, TotalCount = await mentorGroups.CountAsync(ct), PageNumber = request.PageNumber, PageSize = request.PageSize },
            new() { Items = rows, TotalCount = await pending.CountAsync(ct), PageNumber = sessionPage, PageSize = request.PageSize },
            await sessions.CountAsync(ct), await sessions.CountAsync(s => s.Status == SessionStatus.Done, ct),
            await sessions.SumAsync(s => s.EndTime.Hour * 60 + s.EndTime.Minute - s.StartTime.Hour * 60 - s.StartTime.Minute, ct));
    }
}
