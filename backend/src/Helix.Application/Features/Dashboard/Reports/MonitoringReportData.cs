using System.Text.Json;
using Helix.Application.Features.Dashboard.DTOs;
namespace Helix.Application.Features.Dashboard.Reports;

public record ReportColumn(string Key, string En, string Vi, string Type = "text");
public record ReportTable(string Key, string En, string Vi, List<ReportColumn> Columns, List<object?[]> Rows) { public int TotalCount { get; init; } = Rows.Count; }
public record MonitoringReportData(Guid Id, MonitoringContextDto Context, string View, string Language,
    DateTimeOffset ExpiresAt, List<ReportTable> Tables)
{ public long[] AudienceStudentIds { get; init; } = []; }
public record ReportPreview(Guid Id, MonitoringContextDto Context, string View, string Language,
    DateTimeOffset ExpiresAt, List<ReportTable> Tables, string? NextTable = null);
public record ReportDownload(string Url);
