using System.Globalization;
using System.Text;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Queries.GetAttendanceHistory;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Attendance.Exports;

public record AttendanceExportDto(long Id, string Status, DateOnly FromDate, DateOnly ToDate, int? RowCount,
    string? FailureCode, DateTimeOffset CreatedAt, DateTimeOffset? ExpiresAt, bool IsExpired)
{
    public long ClassId { get; init; }
    public long? StudentId { get; init; }
    public string? Search { get; init; }
}
public record RequestAttendanceExportCommand(long ClassId, DateOnly FromDate, DateOnly ToDate, string RequestKey,
    long? StudentId = null, string? Search = null, string Language = "en") : IRequest<AttendanceExportDto>;
public record GetAttendanceExportQuery(long ExportId) : IRequest<AttendanceExportDto>;
public record DownloadAttendanceExportQuery(long ExportId) : IRequest<string>;
public record ProcessAttendanceExportCommand(long ExportId, DateTimeOffset ExpectedUpdatedAt) : IRequest;

public class RequestAttendanceExportCommandValidator : AbstractValidator<RequestAttendanceExportCommand>
{
    public RequestAttendanceExportCommandValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.StudentId).GreaterThan(0).When(x => x.StudentId.HasValue);
        RuleFor(x => x.Search).MaximumLength(100);
        RuleFor(x => x.Language).Must(x => x is "en" or "vi");
        RuleFor(x => x.RequestKey).NotEmpty().MaximumLength(64).Must(x => Guid.TryParse(x, out _));
        RuleFor(x => x.FromDate).NotEqual(default(DateOnly));
        RuleFor(x => x).Must(x => x.ToDate >= x.FromDate && x.ToDate.DayNumber - x.FromDate.DayNumber <= 366)
            .WithMessage("Choose an export period of up to one year.");
    }
}

internal static class AttendanceExportAccess
{
    public static DateTimeOffset Now(IDateTimeService clock) => new(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
    public static AttendanceExportDto Dto(AttendanceExport e, DateTimeOffset now) =>
        new(e.Id, e.Status, e.FromDate, e.ToDate, e.RowCount, e.FailureCode, e.CreatedAt, e.ExpiresAt, e.ExpiresAt <= now)
            { ClassId = e.ClassId, StudentId = e.StudentId, Search = e.Search };
    public static async Task<AttendanceExport> RequireAsync(IApplicationDbContext context, ICurrentUserService user, long id, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var job = await context.AttendanceExports.AsNoTracking().SingleOrDefaultAsync(e => e.Id == id && e.RequestedBy == actor.Id, token)
            ?? throw new NotFoundException(nameof(AttendanceExport), id);
        await AttendanceHistoryAccess.RequireAsync(context, actor, job.ClassId, token);
        return job;
    }
}

public class RequestAttendanceExportCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<RequestAttendanceExportCommand, AttendanceExportDto>
{
    public async Task<AttendanceExportDto> Handle(RequestAttendanceExportCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        await AttendanceHistoryAccess.RequireAsync(context, actor, request.ClassId, token);
        if (request.StudentId.HasValue && !await context.Users.AnyAsync(u => u.Id == request.StudentId && u.Role == UserRole.Student
            && (context.Enrollments.Any(e => e.ClassId == request.ClassId && e.StudentId == u.Id)
                || context.AttendanceRecords.Any(r => r.Session.ClassId == request.ClassId && r.StudentId == u.Id)), token))
            throw new NotFoundException("Student in this class", request.StudentId.Value);
        AttendanceExport job = null!;
        await context.ExecuteAttendanceExportAsync(actor.Id, async locked =>
        {
            var search = request.Search?.Trim();
            var existing = await context.AttendanceExports.SingleOrDefaultAsync(e => e.RequestedBy == actor.Id && e.RequestKey == request.RequestKey, locked);
            if (existing is not null)
            {
                job = existing;
                if (job.ClassId != request.ClassId || job.FromDate != request.FromDate || job.ToDate != request.ToDate
                    || job.StudentId != request.StudentId || job.Search != search || job.Language != request.Language)
                    throw new ConflictException("This export request key was already used with different filters.");
                return;
            }
            if (await context.AttendanceExports.CountAsync(e => e.RequestedBy == actor.Id && (e.Status == "Queued" || e.Status == "Processing"), locked) >= 5)
                throw new ConflictException("Wait for pending exports before requesting another file.");
            var now = AttendanceExportAccess.Now(clock);
            job = new() { ClassId = request.ClassId, RequestedBy = actor.Id, StudentId = request.StudentId, Search = search,
                FromDate = request.FromDate, ToDate = request.ToDate, RequestKey = request.RequestKey,
                Language = request.Language, CreatedAt = now, UpdatedAt = now };
            context.AttendanceExports.Add(job);
            await context.SaveChangesAsync(locked);
        }, token);
        return AttendanceExportAccess.Dto(job, AttendanceExportAccess.Now(clock));
    }
}

public class GetAttendanceExportQueryHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<GetAttendanceExportQuery, AttendanceExportDto>
{
    public async Task<AttendanceExportDto> Handle(GetAttendanceExportQuery request, CancellationToken token) =>
        AttendanceExportAccess.Dto(await AttendanceExportAccess.RequireAsync(context, user, request.ExportId, token), AttendanceExportAccess.Now(clock));
}

public class DownloadAttendanceExportQueryHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock, IFileStorageService storage)
    : IRequestHandler<DownloadAttendanceExportQuery, string>
{
    public async Task<string> Handle(DownloadAttendanceExportQuery request, CancellationToken token)
    {
        var job = await AttendanceExportAccess.RequireAsync(context, user, request.ExportId, token);
        var now = AttendanceExportAccess.Now(clock);
        if (job.Status != "Ready" || string.IsNullOrWhiteSpace(job.StorageKey) || job.ExpiresAt is null || job.ExpiresAt <= now)
            throw new ConflictException("The export is not ready or has expired. Request a new file.");
        var ttl = job.ExpiresAt.Value - now;
        return await storage.GetPresignedDownloadUrlAsync(job.StorageKey, $"attendance-{job.ClassId}-{job.FromDate:yyyyMMdd}-{job.ToDate:yyyyMMdd}.csv",
            ttl < TimeSpan.FromMinutes(15) ? ttl : TimeSpan.FromMinutes(15), token);
    }
}

public class ProcessAttendanceExportCommandHandler(IApplicationDbContext context, IDateTimeService clock,
    IFileStorageService storage, IAppNotificationPublisher publisher) : IRequestHandler<ProcessAttendanceExportCommand>
{
    public async Task Handle(ProcessAttendanceExportCommand request, CancellationToken token)
    {
        var job = await context.AttendanceExports.SingleOrDefaultAsync(e => e.Id == request.ExportId, token);
        if (job is null || job.Status != "Processing" || job.UpdatedAt != request.ExpectedUpdatedAt || string.IsNullOrWhiteSpace(job.StorageKey)) return;
        var actor = await context.Users.AsNoTracking().Where(u => u.Id == job.RequestedBy)
            .Select(u => new AuthenticatedActor(u.Id, u.Role, u.Status)).SingleOrDefaultAsync(token)
            ?? throw new ForbiddenAccessException("The requester no longer exists.");
        await AttendanceHistoryAccess.RequireAsync(context, actor, job.ClassId, token);
        using var stream = new MemoryStream();
        var rowCount = 0;
        await using (var writer = new StreamWriter(stream, new UTF8Encoding(true), 65536, leaveOpen: true))
        {
            AttendanceCsv.Header(writer, job.Language);
            await foreach (var row in AttendanceHistoryAccess.Rows(context, job.ClassId, job.FromDate, job.ToDate, job.StudentId, job.Search)
                .AsAsyncEnumerable().WithCancellation(token))
            {
                if (++rowCount > 100000) throw new ConflictException("The export is too large. Choose a smaller date range.");
                AttendanceCsv.Row(writer, row, job.Language);
                if (rowCount % 128 == 0)
                {
                    await writer.FlushAsync(token);
                    if (stream.Length > 10 * 1024 * 1024) throw new ConflictException("The export is too large. Choose a smaller date range.");
                }
            }
        }
        if (stream.Length > 10 * 1024 * 1024) throw new ConflictException("The export is too large. Choose a smaller date range.");
        stream.Position = 0;
        await storage.UploadFileAtKeyAsync(stream, $"attendance-{job.Id}.csv", "text/csv; charset=utf-8", job.StorageKey, token);
        var now = AttendanceExportAccess.Now(clock);
        job.Status = "Ready";
        job.RowCount = rowCount;
        job.ExpiresAt = now.AddDays(1);
        // The file lives for one day; crash/failure cleanup is also durably queued by the worker.
        context.AssignmentFileDeletions.Add(new() { StorageKey = job.StorageKey, RetryAt = job.ExpiresAt.Value });
        publisher.Enqueue(job.RequestedBy, NotificationType.System, "File điểm danh đã sẵn sàng", "File có thể tải trong 24 giờ.", $"/mentor/classes/{job.ClassId}/attendance-history?exportId={job.Id}");
        await context.SaveChangesAsync(token);
        await publisher.DispatchQueuedRealtimeAsync(token);
    }
}

internal static class AttendanceCsv
{
    public static void Header(TextWriter writer, string language) => Append(writer, language == "vi"
        ? ["Ngày", "Bắt đầu", "Kết thúc", "Mã học sinh", "Học sinh", "Buổi học", "Trạng thái", "Ghi chú", "Người ghi", "Thời điểm ghi (UTC)"]
        : ["Date", "Start", "End", "Student ID", "Student", "Session", "Status", "Note", "Recorded by", "Recorded at (UTC)"]);
    public static void Row(TextWriter writer, AttendanceHistoryRowDto r, string language) =>
        Append(writer, [r.SessionDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), r.StartTime.ToString("HH:mm"), r.EndTime.ToString("HH:mm"),
            r.StudentId.ToString(CultureInfo.InvariantCulture), r.StudentName, r.SessionTitle ?? "",
            language == "vi" ? r.Status switch { AttendanceStatus.Present => "Có mặt", AttendanceStatus.Absent => "Vắng", _ => $"Dữ liệu cũ: {r.Status}" } : r.Status.ToString(),
            r.Note ?? "", r.RecordedBy ?? "", r.RecordedAt?.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture) ?? ""]);
    private static void Append(TextWriter writer, string[] cells) => writer.Write(string.Join(',', cells.Select(Cell)) + "\r\n");
    private static string Cell(string value)
    {
        // Prevent spreadsheet formula injection, including formulas preceded by whitespace.
        var first = value.TrimStart().FirstOrDefault();
        if (first is '=' or '+' or '-' or '@' || value.StartsWith('\t') || value.StartsWith('\r')) value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }
}
