namespace Helix.Application.Features.Dashboard.Reports;

public record MonitoringReportLimits(int MaxRows, int MaxEvidence, long MaxFileSizeBytes, int RetentionHours);
public static class MonitoringReportPolicy
{
    public const int MaxRows = 2000;
    public const int MaxEvidence = 20000;
    public const int RetentionHours = 24;
    public const long MaxDatasetBytes = 20_000_000;
    public const long DefaultStorageBytes = 10_485_760;
}
