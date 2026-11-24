using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Classes;

// Class-wide lists of the read-only workspace. Both are bounded child collections of one class
// (AGENTS.md section 8), so they are not paginated.

public sealed record GetHopeClassMaterialsQuery(long ClassId) : IRequest<IReadOnlyList<HopeClassMaterialDto>>;

/// <summary>
/// Every visible material of the class: lesson-attached (one row per lesson link) and class-wide.
/// Bounded child collection of one class, exempt from pagination. Ordered by lesson number
/// (class-wide last), newest upload first, then id.
/// </summary>
public class GetHopeClassMaterialsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetHopeClassMaterialsQuery, IReadOnlyList<HopeClassMaterialDto>>
{
    private const int MaxRows = 500;

    public async Task<IReadOnlyList<HopeClassMaterialDto>> Handle(
        GetHopeClassMaterialsQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, _) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);

        var numbers = await HopeClassSessionNumbers.LoadAsync(context, classId, cancellationToken);

        var sessionRows = await context.SessionMaterials.AsNoTracking()
            .Where(link => link.Session.ClassId == classId && link.Material.ArchivedAt == null)
            .Select(link => new
            {
                link.MaterialId, link.SessionId, link.IsPostSession,
                link.Material.Title, link.Material.FileType, link.Material.FileSize, link.Material.CreatedAt,
            })
            .Take(MaxRows)
            .ToListAsync(cancellationToken);
        var linkedIds = sessionRows.Select(r => r.MaterialId).Distinct().ToArray();

        var classRows = await context.Materials.AsNoTracking()
            .Where(m => m.ArchivedAt == null && !linkedIds.Contains(m.Id)
                && (m.ClassId == classId || m.ClassMaterials.Any(link => link.ClassId == classId)))
            .Select(m => new { m.Id, m.Title, m.FileType, m.FileSize, m.CreatedAt })
            .Take(MaxRows)
            .ToListAsync(cancellationToken);

        var result = new List<HopeClassMaterialDto>();
        foreach (var r in sessionRows)
        {
            numbers.TryGetValue(r.SessionId, out var slot);
            result.Add(new HopeClassMaterialDto(
                r.MaterialId, r.Title, r.FileType.ToString(), r.FileSize, r.CreatedAt, "Session", r.IsPostSession,
                r.SessionId, slot?.Number, slot?.Date));
        }
        foreach (var m in classRows)
            result.Add(new HopeClassMaterialDto(
                m.Id, m.Title, m.FileType.ToString(), m.FileSize, m.CreatedAt, "Class", false, null, null, null));

        return result
            .OrderBy(m => m.SessionNumber is null).ThenBy(m => m.SessionNumber)
            .ThenByDescending(m => m.UploadedAt).ThenBy(m => m.MaterialId)
            .ToList();
    }
}

public sealed record GetHopeClassAssignmentsQuery(long ClassId) : IRequest<IReadOnlyList<HopeClassAssignmentDto>>;

/// <summary>
/// Every published assignment of the class with each student's result, using the same student
/// scoping and score/feedback release rules as the lesson view. Bounded child collection of one
/// class, exempt from pagination. Ordered by deadline, then id.
/// </summary>
public class GetHopeClassAssignmentsQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeClassAssignmentsQuery, IReadOnlyList<HopeClassAssignmentDto>>
{
    private const int MaxRows = 300;

    public async Task<IReadOnlyList<HopeClassAssignmentDto>> Handle(
        GetHopeClassAssignmentsQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, _) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == classId)
            .ToListAsync(cancellationToken);
        var activeIds = enrollments.Where(e => e.Status == EnrollmentStatus.Active).Select(e => e.StudentId).ToHashSet();
        var idArray = activeIds.ToArray();
        var names = await context.Users.AsNoTracking()
            .Where(u => idArray.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName })
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);

        var rows = await HopeAssignmentLoader.LoadAsync(
            context, classId, null, activeIds, enrollments, names, now, MaxRows, cancellationToken);
        var numbers = await HopeClassSessionNumbers.LoadAsync(context, classId, cancellationToken);

        return rows
            .Select(r =>
            {
                HopeClassSessionNumbers.Slot? slot = null;
                if (r.SessionId is { } id) numbers.TryGetValue(id, out slot);
                return new HopeClassAssignmentDto(
                    r.AssignmentId, r.Title, r.Kind, r.Deadline, r.MaxScore, r.SessionId, slot?.Number,
                    r.SubmittedCount, activeIds.Count, r.Results);
            })
            .OrderBy(a => a.Deadline).ThenBy(a => a.AssignmentId)
            .ToList();
    }
}

/// <summary>Lesson numbers of a class: same order as the slot list (date, start time, id).</summary>
internal static class HopeClassSessionNumbers
{
    internal sealed record Slot(int Number, DateOnly Date);

    public static async Task<Dictionary<long, Slot>> LoadAsync(
        IApplicationDbContext context, long classId, CancellationToken cancellationToken)
    {
        var sessions = await context.Sessions.AsNoTracking()
            .Where(s => s.ClassId == classId)
            .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
            .Select(s => new { s.Id, s.SessionDate })
            .ToListAsync(cancellationToken);
        return sessions
            .Select((s, i) => (s.Id, Slot: new Slot(i + 1, s.SessionDate)))
            .ToDictionary(x => x.Id, x => x.Slot);
    }
}
