using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;

public class GetCoordinatorOperationsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetCoordinatorOperationsQuery, CoordinatorOperationsDto>
{
    sealed class Facts
    {
        public Class Item { get; init; } = null!;
        public bool Started { get; init; }
        public bool PastEnd { get; init; }
        public bool MentorGap { get; init; }
        public bool PeriodGap { get; init; }
        public bool SessionGap { get; init; }
    }
    public async Task<CoordinatorOperationsDto> Handle(GetCoordinatorOperationsQuery request, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, ct);
        if (actor.Role != UserRole.Coordinator) throw new ForbiddenAccessException("Only coordinators can view monitoring.");
        await MonitoringQueries.ValidateHierarchyAsync(context, request, ct);
        var evaluatedAt = clock.UtcNow;
        var (today, time) = AcademicDeliveryPolicy.LocalTime(evaluatedAt);
        var scoped = MonitoringQueries.Classes(context, request);
        var mentorGaps = ClassSetupIssues.Filter(scoped, ClassSetupIssueFilter.Mentor).Select(c => c.Id);
        var periodGaps = ClassSetupIssues.Filter(scoped, ClassSetupIssueFilter.Period).Select(c => c.Id);
        var facts = MonitoringQueries.Operational(scoped).Select(c => new Facts
        {
            Item = c,
            Started = c.Status == ClassStatus.InProgress || c.Sessions.Any(s => s.Status == SessionStatus.Done || s.Status != SessionStatus.Cancelled && (s.SessionDate < today || s.SessionDate == today && s.StartTime <= time)) || c.Sessions.Any(s => s.AttendanceRecords.Any()),
            PastEnd = c.EndDate != null && c.EndDate < today,
            MentorGap = mentorGaps.Contains(c.Id), PeriodGap = periodGaps.Contains(c.Id),
            SessionGap = !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled)
        });
        var facets = await facts.GroupBy(c => 1).Select(g => new
        {
            All = g.Count(), MissingMentor = g.Count(c => c.MentorGap), MissingPeriod = g.Count(c => c.PeriodGap), NoSessions = g.Count(c => c.SessionGap),
            Full = g.Count(c => c.Item.Enrollments.Count(e => e.Status == EnrollmentStatus.Active) >= c.Item.Capacity),
            MissingSetup = g.Count(c => c.MentorGap || c.PeriodGap || c.SessionGap),
            InProgress = g.Count(c => c.Started && !c.PastEnd), Upcoming = g.Count(c => !c.Started && !c.PastEnd), PastEnd = g.Count(c => c.PastEnd),
            StatusReview = g.Count(c => c.PastEnd || c.Item.Status == ClassStatus.Upcoming && c.Started),
            InProgressMissingSetup = g.Count(c => c.Started && (c.MentorGap || c.PeriodGap || c.SessionGap)),
            UpcomingMissingSetup = g.Count(c => !c.Started && (c.MentorGap || c.PeriodGap || c.SessionGap))
        }).SingleOrDefaultAsync(ct);
        var attention = new Dictionary<string,int> { ["All"]=facets?.All??0,["MissingMentor"]=facets?.MissingMentor??0,["MissingPeriod"]=facets?.MissingPeriod??0,["NoSessions"]=facets?.NoSessions??0,["Full"]=facets?.Full??0,["MissingSetup"]=facets?.MissingSetup??0,["InProgress"]=facets?.InProgress??0,["Upcoming"]=facets?.Upcoming??0,["PastEnd"]=facets?.PastEnd??0,["StatusReview"]=facets?.StatusReview??0,["InProgressMissingSetup"]=facets?.InProgressMissingSetup??0,["UpcomingMissingSetup"]=facets?.UpcomingMissingSetup??0 };
        facts = request.Problem switch
        {
            "InProgressMissingSetup" => facts.Where(c => c.Started && (c.MentorGap || c.PeriodGap || c.SessionGap)),
            "UpcomingMissingSetup" => facts.Where(c => !c.Started && (c.MentorGap || c.PeriodGap || c.SessionGap)),
            "MissingSetup" => facts.Where(c => c.MentorGap || c.PeriodGap || c.SessionGap),
            "InProgress" => facts.Where(c => c.Started && !c.PastEnd), "Upcoming" => facts.Where(c => !c.Started && !c.PastEnd),
            "PastEnd" => facts.Where(c => c.PastEnd), "StatusReview" => facts.Where(c => c.PastEnd || c.Item.Status == ClassStatus.Upcoming && c.Started),
            "MissingMentor" => facts.Where(c => c.MentorGap), "MissingPeriod" => facts.Where(c => c.PeriodGap), "NoSessions" => facts.Where(c => c.SessionGap),
            "Full" => facts.Where(c => c.Item.Enrollments.Count(e => e.Status == EnrollmentStatus.Active) >= c.Item.Capacity), _ => facts
        };
        var total = await facts.CountAsync(ct);
        var ordered = request.Sort == "name" ? facts.OrderBy(c=>c.Item.Name).ThenBy(c=>c.Item.Id)
            : facts.OrderBy(c=>c.Started && (c.MentorGap || c.PeriodGap || c.SessionGap) ? 0 : c.PastEnd || c.Item.Status == ClassStatus.Upcoming && c.Started ? 1 : c.MentorGap || c.PeriodGap || c.SessionGap ? 2 : 3)
                .ThenBy(c=>c.Item.StartDate == null ? 1 : 0).ThenBy(c=>c.Item.StartDate).ThenBy(c=>c.Item.Name).ThenBy(c=>c.Item.Id);
        var rows = await ordered.Skip((request.PageNumber-1)*request.PageSize).Take(request.PageSize).Select(c=>new ClassOperationDto(
            c.Item.Id,c.Item.Name,c.Item.CourseId,c.Item.Course.Name,c.Item.Course.ProgramId,c.Item.Course.Program.Name,c.Item.Status,
            c.Item.Enrollments.Count(e=>e.Status==EnrollmentStatus.Active),c.Item.Capacity,c.Item.Mentor==null?null:c.Item.Mentor.FullName,c.MentorGap,
            c.Item.ScheduleSlots==null && string.IsNullOrWhiteSpace(c.Item.SchedulePattern),c.PeriodGap,c.Item.Sessions.Count,c.Item.Sessions.Count(s=>s.Status==SessionStatus.Upcoming),c.Item.Sessions.Count(s=>s.Status!=SessionStatus.Cancelled),c.Item.StartDate,c.Item.EndDate,
            !c.MentorGap && !c.PeriodGap && !c.SessionGap,c.SessionGap,c.PastEnd?"PastEnd":c.Started?"Started":"NotStarted",c.PastEnd || c.Item.Status==ClassStatus.Upcoming && c.Started,
            c.PeriodGap ? c.Item.Course.Program.StartDate==null || c.Item.Course.Program.EndDate==null ? "ProgramMissing" : c.Item.StartDate==null || c.Item.EndDate==null ? "ClassMissing" : "OutsideProgram" : null)).ToListAsync(ct);
        var ids = facts.Select(c=>c.Item.Id);
        var seats=context.Enrollments.AsNoTracking().Where(e=>ids.Contains(e.ClassId)&&e.Status==EnrollmentStatus.Active);
        var sessions=context.Sessions.AsNoTracking().Where(s=>ids.Contains(s.ClassId));
        // Explicitly bounded ranking, not an unbounded mentor directory or availability estimate.
        var mentorClasses = facts.Select(c=>c.Item).Where(c => c.MentorId != null)
            .GroupBy(c => new { c.MentorId, c.Mentor!.FullName })
            .Select(g => new { MentorId = g.Key.MentorId!.Value, Name = g.Key.FullName, Classes = g.Count() });
        // Materialize the bounded mentor ranking before merging seat totals. A grouped
        // LEFT JOIN can have no enrollment row; EF's non-nullable aggregate projection
        // otherwise tries to materialize a null count before its null guard runs.
        var mentors = await mentorClasses.OrderByDescending(m => m.Classes).ThenBy(m => m.MentorId)
            .Take(5).Select(m => new MentorTeachingLoadDto(m.MentorId, m.Name, m.Classes, 0)).ToListAsync(ct);
        if (mentors.Count > 0)
        {
            var mentorIds = mentors.Select(m => m.MentorId).ToArray();
            var mentorSeats = await seats.Where(e => e.Class.MentorId != null && mentorIds.Contains(e.Class.MentorId.Value))
                .GroupBy(e => e.Class.MentorId!.Value)
                .Select(g => new { MentorId = g.Key, Seats = g.Count() }).ToListAsync(ct);
            var seatCounts = mentorSeats.ToDictionary(m => m.MentorId, m => m.Seats);
            mentors = mentors.Select(m => m with { EnrollmentSeats = seatCounts.GetValueOrDefault(m.MentorId) }).ToList();
        }
        var startedIds=facts.Where(c=>c.Started&&!c.PastEnd).Select(c=>c.Item.Id);
        var upcomingIds=facts.Where(c=>!c.Started&&!c.PastEnd).Select(c=>c.Item.Id);
        return new(evaluatedAt,total,await facts.CountAsync(c=>c.Started&&!c.PastEnd,ct),
            await scoped.CountAsync(c=>(c.Status==ClassStatus.Upcoming||c.Status==ClassStatus.InProgress)&&c.Course.Status==CourseStatus.Active&&c.Course.Program.Status==ProgramStatus.Draft,ct),
            await seats.CountAsync(ct),await seats.Select(e=>e.StudentId).Distinct().CountAsync(ct),await facts.SumAsync(c=>(int)c.Item.Capacity,ct),
            await facts.CountAsync(c=>!c.MentorGap,ct),await facts.CountAsync(c=>!c.SessionGap,ct),await facts.CountAsync(c=>c.PeriodGap,ct),await facts.CountAsync(c=>c.SessionGap,ct),
            await sessions.CountAsync(s=>s.Status==SessionStatus.Upcoming,ct),await sessions.CountAsync(s=>s.Status==SessionStatus.Done,ct),await sessions.CountAsync(s=>s.Status==SessionStatus.Cancelled,ct),
            new PagedResponse<ClassOperationDto>{Items=rows,PageNumber=request.PageNumber,PageSize=request.PageSize,TotalCount=total},mentors,
            await facts.CountAsync(c=>c.Started&&(c.MentorGap||c.PeriodGap||c.SessionGap),ct),await facts.CountAsync(c=>!c.Started&&!c.PastEnd,ct),
            await facts.CountAsync(c=>!c.Started&&(c.MentorGap||c.PeriodGap||c.SessionGap),ct),await seats.CountAsync(e=>startedIds.Contains(e.ClassId),ct),await seats.CountAsync(e=>upcomingIds.Contains(e.ClassId),ct),await facts.CountAsync(c=>!c.MentorGap&&!c.PeriodGap&&!c.SessionGap,ct))
        {AttentionCounts=attention,PastEndClasses=await facts.CountAsync(c=>c.PastEnd,ct),StatusReviewClasses=await facts.CountAsync(c=>c.PastEnd||c.Item.Status==ClassStatus.Upcoming&&c.Started,ct),Context=new("CurrentOperations",evaluatedAt,null,null,request.ProgramId,request.CourseId,request.ClassId,"Asia/Ho_Chi_Minh","monitoring-v4",false)};
    }
}
