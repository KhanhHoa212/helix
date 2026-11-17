using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance;
using Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Application.Features.Materials;
using Helix.Application.Features.Sessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Classes;

// ── Shared projection ───────────────────────────────────────────────

/// <summary>EF projection target for class cards (mapped to <see cref="HopeClassCardDto"/>).</summary>
internal sealed class HopeClassCardRow
{
    public long Id { get; init; }
    public string Name { get; init; } = "";
    public ClassStatus Status { get; init; }
    public long CourseId { get; init; }
    public string CourseName { get; init; } = "";
    public long ProgramId { get; init; }
    public string ProgramName { get; init; } = "";
    public DateOnly? StartDate { get; init; }
    public DateOnly? EndDate { get; init; }
    public string? MentorName { get; init; }
    public int HopeStudents { get; init; }
    public int ActiveEnrollments { get; init; }
    public int Capacity { get; init; }
    public int TotalSessions { get; init; }
    public int HeldSessions { get; init; }
    public List<ClassScheduleSlot>? ScheduleSlots { get; init; }
    public HopeNextSessionDto? NextSession { get; init; }
}

internal static class HopeClassCards
{
    /// <summary>Vietnam-local "today" and wall-clock time; session fields are Vietnam-local.</summary>
    public static (DateOnly Today, TimeOnly Time) LocalNow(DateTime utcNow)
    {
        var local = SessionJoinWindow.LocalNow(utcNow);
        return (DateOnly.FromDateTime(local), TimeOnly.FromDateTime(local));
    }

    public static IQueryable<HopeClassCardRow> Project(IQueryable<Class> classes, IApplicationDbContext context, DateTime utcNow)
    {
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);
        var (today, time) = LocalNow(utcNow);
        return classes.Select(c => new HopeClassCardRow
        {
            Id = c.Id,
            Name = c.Name,
            Status = c.Status,
            CourseId = c.CourseId,
            CourseName = c.Course.Name,
            ProgramId = c.Course.ProgramId,
            ProgramName = c.Course.Program.Name,
            StartDate = c.StartDate,
            EndDate = c.EndDate,
            MentorName = c.Mentor != null ? c.Mentor.FullName : null,
            HopeStudents = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active && hopeIds.Contains(e.StudentId)),
            ActiveEnrollments = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
            Capacity = c.Capacity,
            TotalSessions = c.Sessions.Count(s => s.Status != SessionStatus.Cancelled),
            HeldSessions = c.Sessions.Count(s => s.Status != SessionStatus.Cancelled
                && (s.SessionDate < today || (s.SessionDate == today && s.StartTime <= time))),
            ScheduleSlots = c.ScheduleSlots,
            NextSession = c.Sessions
                .Where(s => s.Status != SessionStatus.Cancelled
                    && (s.SessionDate > today || (s.SessionDate == today && s.StartTime > time)))
                .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
                .Select(s => new HopeNextSessionDto(s.Id, s.SessionDate, s.StartTime, s.EndTime))
                .FirstOrDefault(),
        });
    }

    public static HopeClassCardDto ToDto(HopeClassCardRow r) => new(
        r.Id, r.Name, r.Status.ToString(), r.CourseId, r.CourseName, r.ProgramId, r.ProgramName,
        r.StartDate, r.EndDate, r.MentorName, r.HopeStudents, r.ActiveEnrollments, r.Capacity,
        r.HeldSessions, r.TotalSessions, ReportSchedule.From(r.ScheduleSlots), r.NextSession);
}

/// <summary>Slot status shown to Hope School: Scheduled, InProgress, Completed or Cancelled.</summary>
internal static class HopeSessionStatus
{
    public static string Of(SessionStatus status, DateOnly date, TimeOnly start, TimeOnly end, DateTime utcNow)
    {
        if (status == SessionStatus.Cancelled) return "Cancelled";
        if (status == SessionStatus.Done || SessionJoinWindow.HasEnded(date, end, utcNow)) return "Completed";
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        return AttendanceWindow.StartsAt(date, start) <= now ? "InProgress" : "Scheduled";
    }
}

// ── GET /api/hope-school/classes ────────────────────────────────────

public sealed record GetHopeClassesQuery(
    string? SearchTerm,
    long? ProgramId,
    long? CourseId,
    string? Status,
    int PageNumber = 1,
    int PageSize = 10) : IRequest<PagedResponse<HopeClassCardDto>>;

public class GetHopeClassesQueryValidator : AbstractValidator<GetHopeClassesQuery>
{
    public static readonly string[] Statuses = ["InProgress", "Upcoming", "Completed"];

    public GetHopeClassesQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.SearchTerm).MaximumLength(100);
        RuleFor(x => x.Status)
            .Must(s => string.IsNullOrWhiteSpace(s) || Statuses.Contains(s, StringComparer.OrdinalIgnoreCase))
            .WithMessage("Status must be InProgress, Upcoming or Completed.");
    }
}

/// <summary>Classes holding Hope School students, newest running classes first.</summary>
public class GetHopeClassesQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeClassesQuery, PagedResponse<HopeClassCardDto>>
{
    public async Task<PagedResponse<HopeClassCardDto>> Handle(GetHopeClassesQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);

        var query = HopeSchoolClassAccess.VisibleClasses(context);
        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var term = request.SearchTerm.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(term)
                || (c.Mentor != null && c.Mentor.FullName.ToLower().Contains(term)));
        }
        if (request.ProgramId is { } programId)
            query = query.Where(c => c.Course.ProgramId == programId);
        if (request.CourseId is { } courseId)
            query = query.Where(c => c.CourseId == courseId);
        if (!string.IsNullOrWhiteSpace(request.Status)
            && Enum.TryParse<ClassStatus>(request.Status, ignoreCase: true, out var status))
            query = query.Where(c => c.Status == status);

        var total = await query.CountAsync(cancellationToken);
        var rows = await HopeClassCards.Project(
                query
                    .OrderBy(c => c.Status == ClassStatus.InProgress ? 0 : c.Status == ClassStatus.Upcoming ? 1 : 2)
                    .ThenByDescending(c => c.StartDate)
                    .ThenBy(c => c.Name)
                    .ThenBy(c => c.Id)
                    .Skip((request.PageNumber - 1) * request.PageSize)
                    .Take(request.PageSize),
                context, clock.UtcNow)
            .ToListAsync(cancellationToken);

        return new PagedResponse<HopeClassCardDto>
        {
            Items = rows.Select(HopeClassCards.ToDto).ToList(),
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = total,
        };
    }
}

// ── GET /api/hope-school/classes/{classId} ──────────────────────────

public sealed record GetHopeClassQuery(long ClassId) : IRequest<HopeClassDetailDto>;

/// <summary>Class header, every lesson slot and the class figures (whole class, 20% rule).</summary>
public class GetHopeClassQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeClassQuery, HopeClassDetailDto>
{
    private const int MaxSessions = 300; // bounded child list of one class

    public async Task<HopeClassDetailDto> Handle(GetHopeClassQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, program) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);
        var utcNow = clock.UtcNow;

        var card = HopeClassCards.ToDto(await HopeClassCards.Project(
                HopeSchoolClassAccess.VisibleClasses(context).Where(c => c.Id == classId), context, utcNow)
            .SingleAsync(cancellationToken));

        var report = await HopeSchoolProgramReportBuilder.BuildAsync(
            context, program, utcNow, cancellationToken, classId, HopeSchoolClassAccess.WholeClassVisible);
        // A class whose students all left still opens, with an empty roster.
        var classReport = report.Classes.SingleOrDefault(c => c.ClassId == classId)
            ?? EmptyReport(card);

        var sessions = await context.Sessions.AsNoTracking()
            .Where(s => s.ClassId == classId)
            .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
            .Take(MaxSessions)
            .Select(s => new { s.Id, s.SessionDate, s.StartTime, s.EndTime, s.Title, s.Status })
            .ToListAsync(cancellationToken);
        var slots = sessions
            .Select((s, index) => new HopeSessionSlotDto(
                s.Id, index + 1, s.SessionDate, s.StartTime, s.EndTime, s.Title,
                HopeSessionStatus.Of(s.Status, s.SessionDate, s.StartTime, s.EndTime, utcNow)))
            .ToList();

        return new HopeClassDetailDto(card, classReport, slots, report.GeneratedAt);
    }

    private static ClassReportDto EmptyReport(HopeClassCardDto card) => new(
        card.ClassId, card.ClassName, card.CourseName, card.Status, card.StartDate, card.EndDate, 0,
        new AttendanceFigures(0, 0, 0, 0, 0, null),
        new AssignmentFigures(0, 0, null),
        [],
        new ClassReportInfo(card.MentorName, card.Capacity, card.ActiveEnrollments,
            card.TotalSessions, card.HeldSessions, card.Schedule),
        0);
}

// ── GET /api/hope-school/classes/{classId}/students/{studentId} ─────

public sealed record GetHopeClassStudentQuery(long ClassId, long StudentId) : IRequest<ReportStudentDetailDto>;

/// <summary>One student of a visible class: every lesson and assignment of that class only.</summary>
public class GetHopeClassStudentQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeClassStudentQuery, ReportStudentDetailDto>
{
    public async Task<ReportStudentDetailDto> Handle(GetHopeClassStudentQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, program) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);
        return await ReportStudentDetailBuilder.BuildAsync(
            context, program, classId, request.StudentId, clock.UtcNow,
            HopeSchoolClassAccess.WholeClassVisible, cancellationToken);
    }
}

// ── GET /api/hope-school/classes/{classId}/export ───────────────────

public sealed record ExportHopeClassQuery(long ClassId, string? Language = null)
    : IRequest<HopeSchoolExportFile>;

/// <summary>Excel copy of one class: class total row, then one row per student.</summary>
public class ExportHopeClassQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<ExportHopeClassQuery, HopeSchoolExportFile>
{
    public async Task<HopeSchoolExportFile> Handle(
        ExportHopeClassQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, program) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);
        var report = await HopeSchoolProgramReportBuilder.BuildAsync(
            context, program, clock.UtcNow, cancellationToken, classId, HopeSchoolClassAccess.WholeClassVisible);
        return ProgramReportExcel.Build(report, request.Language,
            $"hope_school_class_{classId}_{clock.UtcNow:yyyyMMdd}.xlsx");
    }
}

// ── GET /api/hope-school/classes/{classId}/materials/{materialId}/access-url ──

public sealed record GetHopeClassMaterialUrlQuery(long ClassId, long MaterialId, bool Download) : IRequest<string>;

/// <summary>Preview or download URL of a material attached to a visible class or one of its lessons.</summary>
public class GetHopeClassMaterialUrlQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IFileStorageService storage)
    : IRequestHandler<GetHopeClassMaterialUrlQuery, string>
{
    public async Task<string> Handle(GetHopeClassMaterialUrlQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, _) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);

        var material = await context.Materials.AsNoTracking()
            .Where(m => m.Id == request.MaterialId && m.ArchivedAt == null
                && (m.ClassId == classId
                    || m.ClassMaterials.Any(link => link.ClassId == classId)
                    || m.SessionMaterials.Any(link => link.Session.ClassId == classId)))
            .Select(m => new { m.FileType, m.Title, m.FileUrl })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Material), request.MaterialId, "HOPE_MATERIAL_NOT_FOUND");

        return await MaterialFileAccess.GetUrlAsync(
            storage, material.FileType, material.Title, material.FileUrl, request.Download, cancellationToken);
    }
}
