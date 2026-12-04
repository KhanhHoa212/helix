using Helix.Application.Features.Classes.Common;

namespace Helix.Application.Features.AiReports;

/// <summary>
/// The report window: the last <c>days</c> Vietnam-local days including today, and the same number of days before it.
/// </summary>
public readonly record struct AiReportPeriod(DateOnly From, DateOnly To, DateOnly PreviousFrom)
{
    public DateOnly PreviousTo => From.AddDays(-1);

    public static AiReportPeriod For(DateTime utcNow, int days)
    {
        var today = AcademicDeliveryPolicy.LocalTime(utcNow).Date;
        var from = today.AddDays(-(days - 1));
        return new AiReportPeriod(from, today, from.AddDays(-days));
    }
}
