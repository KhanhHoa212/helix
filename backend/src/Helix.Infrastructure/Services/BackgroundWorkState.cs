using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Configuration;

namespace Helix.Infrastructure.Services;

/// <summary>Mirrors the conditions <see cref="DependencyInjection"/> uses to register the hosted workers.</summary>
public sealed class BackgroundWorkState(IConfiguration configuration, GoogleCalendarOptions calendarOptions) : IBackgroundWorkState
{
    public bool JobsEnabled { get; } = configuration.GetValue("BackgroundJobs:Enabled", true);

    public bool CalendarConfigured { get; } = calendarOptions.Available;

    public bool PronunciationEnabled { get; } = configuration.GetValue(
        $"{PronunciationServiceOptions.SectionName}:{nameof(PronunciationServiceOptions.Enabled)}", true);
}
