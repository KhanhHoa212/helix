namespace Helix.Application.Contracts.Services;

/// <summary>
/// Which background workers this host runs. Read from the same settings that decide whether the
/// workers are registered, so the monitoring page can tell "the worker is off on this server"
/// apart from "the worker is stuck".
/// </summary>
public interface IBackgroundWorkState
{
    /// <summary><c>BackgroundJobs:Enabled</c>: e-mail, AI feedback, exports, scheduled publishing and cleanup.</summary>
    bool JobsEnabled { get; }

    /// <summary>Google Calendar is configured, so its sync worker runs.</summary>
    bool CalendarConfigured { get; }

    /// <summary>Pronunciation scoring runs (its queue lives in memory, so it has no database counts).</summary>
    bool PronunciationEnabled { get; }
}
