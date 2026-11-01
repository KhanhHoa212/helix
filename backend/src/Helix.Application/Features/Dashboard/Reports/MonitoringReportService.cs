using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Dashboard.Reports;

public class MonitoringReportService(IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock, IFileStorageService storage, IFileStorageLimits? storageLimits = null)
{
    static readonly SemaphoreSlim Slots = new(2, 2);
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    long MaxBytes => Math.Min(MonitoringReportPolicy.MaxDatasetBytes, storageLimits?.MaxFileSizeBytes ?? MonitoringReportPolicy.DefaultStorageBytes);
    public async Task<MonitoringReportLimits> Limits(bool hope, CancellationToken ct)
    {
        await Actor(hope, ct);
        return new(MonitoringReportPolicy.MaxRows, MonitoringReportPolicy.MaxEvidence, MaxBytes, MonitoringReportPolicy.RetentionHours);
    }
    async Task<AuthenticatedActor> Actor(bool hope, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, user, ct);
        if (actor.Role != (hope ? UserRole.HopeSchoolRepresentative : UserRole.Coordinator)) throw new ForbiddenAccessException("This report is not available to this account.", "MONITORING_FORBIDDEN");
        return actor;
    }
    public async Task<ReportPreview> Create(MonitoringScope scope, string view, string language, bool evidence, bool hope, CancellationToken ct)
    {
        var actor = await Actor(hope, ct);
        scope = MonitoringReportCapture.NormalizeScope(scope, view);
        if (!await Slots.WaitAsync(0, ct)) throw new ConflictException("Report generation is busy. Try again shortly.", "MONITORING_REPORT_BUSY");
        try
        {
            var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc)); var expires = now.AddHours(MonitoringReportPolicy.RetentionHours); var id = Guid.NewGuid();
            MonitoringReportData? data = null;
            string scopeLabel = "";
            await db.ExecuteMonitoringReadAsync(async token =>
            {
                var labels = new List<string>();
                if (scope.ProgramId.HasValue) labels.Add((await db.Programs.AsNoTracking().Where(x=>x.Id==scope.ProgramId).Select(x=>x.Name).SingleOrDefaultAsync(token) ?? "") + " #" + scope.ProgramId);
                if (scope.CourseId.HasValue) labels.Add((await db.Courses.AsNoTracking().Where(x=>x.Id==scope.CourseId).Select(x=>x.Name).SingleOrDefaultAsync(token) ?? "") + " #" + scope.CourseId);
                if (scope.ClassId.HasValue) labels.Add((await db.Classes.AsNoTracking().Where(x=>x.Id==scope.ClassId).Select(x=>x.Name).SingleOrDefaultAsync(token) ?? "") + " #" + scope.ClassId);
                scopeLabel = labels.Count == 0 ? language == "vi" ? "Toàn bộ phạm vi được phép xem" : "All authorized scope" : string.Join(" → ",labels);
                data = await new MonitoringReportCapture(db, user, clock).Capture(id, scope with { HopeAudience = hope }, view, language, evidence, expires, token);
            }, ct);
            var metadata = new ReportTable("context", "Scope and method", "Phạm vi và cách tính", [new("key", "Setting", "Thiết lập"), new("value", "Value", "Giá trị")], [
                ["Report ID", id.ToString()], ["Audience", hope ? "HopeSchool" : "Coordinator"], ["View", view], ["Scope", scopeLabel], ["Result filter", scope.Problem ?? "All"], ["Search", scope.Search ?? "—"], ["Sort", scope.Sort!],
                ["Evaluated at (UTC)", data!.Context.EvaluatedAtUtc.ToString("O")], ["Time zone", "Asia/Ho_Chi_Minh"], ["Rules", data.Context.RulesVersion],
                ["Attendance", "(Present + Late) / recorded (including Excused). Unrecorded is not absent."], ["Attribution", "Only confirmed manual attendance decisions count as results. Unverified legacy records remain pending and never count as absence. Pending attendance is not a student fault."], ["Submission", "Latest valid submission / eligible due opportunities. Null denominator is no data."],
                ["History", "Retained enrollment intervals; current publication/deadline states. This is a new export capture, not a historical ledger."],
                ["Queue", "Current, all time, independent of learning period."], ["Empty tables", "No eligible rows; not a measured zero rate."], ["Expires at", expires.ToString("O")]]);
            data.Tables.Insert(0, metadata);
            MonitoringReportLocalization.Apply(data);
            // Validate every artifact before persisting metadata or uploading any object.
            var json = JsonSerializer.SerializeToUtf8Bytes(data, Json);
            var workbook = MonitoringReportFiles.Workbook(data);
            var csv = MonitoringReportFiles.CsvArchive(data);
            if (MaxBytes <= 0 || new[] { json.LongLength, workbook.LongLength, csv.LongLength }.Any(size => size > MaxBytes))
                throw new ValidationException("Report", "The report exceeds the file size limit. Narrow the filters or period.", "MONITORING_REPORT_LIMIT");
            var row = new MonitoringReport
            {
                Id = id,
                ActorId = actor.Id,
                Audience = hope ? "HopeSchool" : "Coordinator",
                View = view,
                ScopeJson = JsonSerializer.Serialize(scope, Json),
                Language = language,
                CreatedAt = now,
                ExpiresAt = expires,
                DatasetKey = storage.GenerateStorageKey(id + ".json"),
                WorkbookKey = storage.GenerateStorageKey(id + ".xlsx"),
                CsvKey = storage.GenerateStorageKey(id + ".zip")
            };
            db.MonitoringReports.Add(row); await db.SaveChangesAsync(ct);
            try
            {
                using var dataset = new MemoryStream(json); using var xlsx = new MemoryStream(workbook); using var zipped = new MemoryStream(csv);
                await storage.UploadFileAtKeyAsync(dataset, id + ".json", "application/json", row.DatasetKey, ct);
                await storage.UploadFileAtKeyAsync(xlsx, id + ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", row.WorkbookKey, ct);
                await storage.UploadFileAtKeyAsync(zipped, id + ".zip", "application/zip", row.CsvKey, ct);
                row.Status = "Ready"; await db.SaveChangesAsync(ct);
            }
            catch
            {
                row.Status = "Failed"; await db.SaveChangesAsync(CancellationToken.None); throw;
            }
            return Preview(data, null, 1, 20);
        }
        finally { Slots.Release(); }
    }
    async Task<MonitoringReport> Owned(Guid id, bool hope, CancellationToken ct)
    {
        var actor = await Actor(hope, ct);
        var r = await db.MonitoringReports.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id && r.ActorId == actor.Id && r.Audience == (hope ? "HopeSchool" : "Coordinator"), ct)
            ?? throw new NotFoundException("Report", id, "MONITORING_REPORT_NOT_FOUND");
        if (r.ExpiresAt <= new DateTimeOffset(clock.UtcNow) || r.Status == "Expired") throw new ConflictException("The report has expired. Create a new report.", "MONITORING_REPORT_EXPIRED");
        if (r.Status != "Ready") throw new ConflictException("The report is not ready. Create a new report.", "MONITORING_REPORT_NOT_READY");
        return r;
    }
    public async Task<ReportPreview> Get(Guid id, bool hope, string? table, int page, int size, CancellationToken ct)
    {
        var r = await Owned(id, hope, ct);
        // Recheck school membership as well as ownership; removed audience members invalidate the old capture.
        using var stream = await storage.DownloadFileAsync(r.DatasetKey, ct) ?? throw new NotFoundException("Report file", id, "MONITORING_REPORT_NOT_FOUND");
        var data = await JsonSerializer.DeserializeAsync<MonitoringReportData>(stream, Json, ct) ?? throw new InvalidOperationException("Invalid report dataset.");
        if (hope) await CheckPopulation(data, ct);
        return Preview(data, table, page, size);
    }
    async Task CheckPopulation(MonitoringReportData data, CancellationToken ct)
    {
        var ids = data.AudienceStudentIds;
        var allowed = await db.ImportBatchRows.AsNoTracking().Where(r => r.CreatedUserId.HasValue && r.ImportBatch.Status == ImportBatchStatus.Approved && ids.Contains(r.CreatedUserId.Value)).Select(r => r.CreatedUserId!.Value).Distinct().CountAsync(ct);
        if (allowed != ids.Length) throw new ForbiddenAccessException("The report population is no longer available. Create a new report.", "MONITORING_REPORT_AUDIENCE_CHANGED");
    }
    public async Task<ReportDownload> Download(Guid id, bool hope, string format, CancellationToken ct)
    {
        var r = await Owned(id, hope, ct);
        if (hope) await Get(id, true, null, 1, 1, ct);
        var stamp = r.CreatedAt.ToOffset(TimeSpan.FromHours(7)).ToString("yyyyMMdd-HHmm");
        var url = await storage.GetPresignedDownloadUrlAsync(format == "xlsx" ? r.WorkbookKey : r.CsvKey, $"HELIX-{r.View}-{stamp}.{(format == "xlsx" ? "xlsx" : "zip")}", TimeSpan.FromSeconds(Math.Max(1, Math.Min(300, (r.ExpiresAt - new DateTimeOffset(clock.UtcNow)).TotalSeconds))), ct);
        return new(url);
    }
    static ReportPreview Preview(MonitoringReportData d, string? table, int page, int size) => new(d.Id, d.Context, d.View, d.Language, d.ExpiresAt,
        d.Tables.Select(t => t with { Rows = table == t.Key || table == null ? t.Rows.Skip((page - 1) * size).Take(size).ToList() : [], TotalCount = t.Rows.Count }).ToList());
    public async Task Cleanup(CancellationToken ct)
    {
        var now = new DateTimeOffset(clock.UtcNow);
        var rows = await db.MonitoringReports.Where(r => r.Status != "Expired" && (r.ExpiresAt <= now || r.Status == "Failed")).OrderBy(r => r.ExpiresAt).Take(20).ToListAsync(ct);
        foreach (var r in rows)
        {
            var removed = true;
            foreach (var key in new[] { r.DatasetKey, r.WorkbookKey, r.CsvKey }) removed &= await storage.DeleteFileAsync(key, ct);
            if (removed) r.Status = "Expired";
        }
        await db.SaveChangesAsync(ct);
    }
}
