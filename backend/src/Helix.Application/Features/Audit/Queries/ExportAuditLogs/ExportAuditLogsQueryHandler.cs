using System.Diagnostics;
using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit.Queries.ExportAuditLogs;

public class ExportAuditLogsQueryHandler : IRequestHandler<ExportAuditLogsQuery, ExportAuditLogsResult>
{
    /// <summary>
    /// Admission control: at most two exports generate at once per process so
    /// concurrent XLSX builds can never balloon worker memory (the 3rd caller
    /// gets a fast 400 instead of queueing behind a memory spike).
    /// </summary>
    private static readonly SemaphoreSlim ExportGate = new(2, 2);

    private const int CsvChunkRows = 2000;

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ExportAuditLogsQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ExportAuditLogsResult> Handle(ExportAuditLogsQuery request, CancellationToken cancellationToken)
    {
        if (!await ExportGate.WaitAsync(TimeSpan.FromSeconds(5), cancellationToken))
        {
            throw new ValidationException(
                "Export",
                "Another data export is already running. Please wait a few seconds and try again.");
        }

        try
        {
            return await ExportAsync(request, cancellationToken);
        }
        finally
        {
            ExportGate.Release();
        }
    }

    private async Task<ExportAuditLogsResult> ExportAsync(ExportAuditLogsQuery request, CancellationToken cancellationToken)
    {
        var stopwatch = Stopwatch.StartNew();
        var maxRows = request.Format == ExportFormat.Xlsx
            ? AuditLogQueryFilters.XlsxMaxRows
            : AuditLogQueryFilters.CsvMaxRows;

        var query = AuditLogQueryFilters.ApplyScalarFilters(
            _context.AuditLogs.AsNoTracking().AsQueryable(),
            request.ActorUserId,
            request.Action,
            request.EntityType,
            request.From,
            request.To);

        if (request.ExcludeSignIns)
        {
            query = AuditLogQueryFilters.ExcludeSignIns(query);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var matchedIds = await AuditLogQueryFilters.FindMatchingUserIdsAsync(
                _context, request.SearchTerm, cancellationToken);
            query = AuditLogQueryFilters.ApplySearchFilter(query, matchedIds);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        if (totalCount > maxRows)
        {
            throw new ValidationException(
                "Export",
                $"Export exceeds the {maxRows:N0}-row limit ({totalCount:N0} rows match). Narrow the date range or filters and try again.");
        }

        var exportedAt = DateTimeOffset.UtcNow;
        ExportAuditLogsResult result;
        if (request.Format == ExportFormat.Xlsx)
        {
            // ClosedXML needs the full cell DOM: acceptable because XlsxMaxRows
            // is capped low and ExportGate bounds concurrent builds.
            var items = await AuditLogQueryFilters.ToOrderedDtosAsync(
                query, _context, 0, maxRows, cancellationToken);
            var xlsxContent = AuditLogXlsxBuilder.Build(items, request, totalCount, exportedAt);
            var xlsxFileName = $"helix_audit_report_{exportedAt:yyyyMMdd_HHmmss}.xlsx";
            result = new ExportAuditLogsResult(xlsxContent, xlsxFileName, AuditLogXlsxBuilder.ContentType);
        }
        else
        {
            // CSV streams out in small ordered chunks so peak memory stays flat
            // (one chunk of DTOs) no matter how many rows match, up to the cap.
            var builder = new StringBuilder();
            AuditLogCsvBuilder.AppendHeader(builder, request, totalCount, exportedAt);
            for (var skip = 0; skip < totalCount; skip += CsvChunkRows)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var chunk = await AuditLogQueryFilters.ToOrderedDtosAsync(
                    query, _context, skip, Math.Min(CsvChunkRows, maxRows - skip), cancellationToken);
                if (chunk.Count == 0)
                {
                    break;
                }

                AuditLogCsvBuilder.AppendRows(builder, chunk);
            }

            var csvContent = AuditLogCsvBuilder.Encode(builder);
            var csvFileName = $"helix_audit_report_{exportedAt:yyyyMMdd_HHmmss}.csv";
            result = new ExportAuditLogsResult(csvContent, csvFileName, "text/csv; charset=utf-8");
        }

        await RecordExportTelemetryAsync(request, result.FileName, totalCount, stopwatch.ElapsedMilliseconds, cancellationToken);

        return result;
    }

    /// <summary>
    /// Export telemetry: one trail row per completed export (who, which filters,
    /// how many rows, how long) so real usage can be tuned from production data
    /// instead of guesses. Explicit write — the read-only export flow never
    /// calls <c>SaveChangesAsync</c> otherwise, so the pipeline behavior alone
    /// could not persist it.
    /// </summary>
    private async Task RecordExportTelemetryAsync(
        ExportAuditLogsQuery request,
        string fileName,
        int totalCount,
        long durationMs,
        CancellationToken cancellationToken)
    {
        var filters = AuditLogQueryFilters.DescribeFilters(
            request.Action, request.EntityType, request.SearchTerm, request.From, request.To,
            request.ExcludeSignIns);
        // One segment per line: audit UIs split Details into stacked rows.
        var details =
            $"Exported: {totalCount:N0} audit records\n" +
            $"Format: {request.Format}\n" +
            $"File: {fileName}\n" +
            $"Filters: {filters}\n" +
            $"DurationMs: {durationMs}";
        if (details.Length > 1000)
        {
            details = details[..1000];
        }

        _context.AuditLogs.Add(new AuditLog
        {
            ActorUserId = long.TryParse(_currentUser.UserId, out var actorId) ? actorId : null,
            Action = "Audit.Exported",
            EntityType = "AuditExport",
            EntityId = fileName,
            Details = details,
            IpAddress = _currentUser.IpAddress,
            UserAgent = _currentUser.UserAgent,
        });
        await _context.SaveChangesAsync(cancellationToken);
    }
}
