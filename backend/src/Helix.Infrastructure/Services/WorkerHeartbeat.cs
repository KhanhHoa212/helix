using System.Collections.Concurrent;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Each worker reports every round it finishes (<see cref="Completed"/>) or fails (<see cref="Failed"/>); the
/// monitoring page reads the times back and also checks whether the worker's task is still running, which needs
/// nothing from the worker. A worker stuck inside a round stops reporting, which the page shows as silence.
/// </summary>
public sealed class WorkerHeartbeat(IServiceProvider services, IDateTimeService clock) : IWorkerHealth
{
    public const string Email = "email";
    public const string AiFeedback = "aiFeedback";
    public const string ScheduledAssignments = "scheduledAssignments";
    public const string AttendanceExport = "attendanceExport";
    public const string AttendanceFinalization = "attendanceFinalization";
    public const string FileCleanup = "fileCleanup";
    public const string SessionCleanup = "sessionCleanup";
    public const string GoogleCalendar = "googleCalendar";
    public const string Pronunciation = "pronunciation";
    public const string AssistantRetention = "assistantRetention";
    public const string SelfStudyAi = "selfStudyAi";
    public const string SelfStudyBankWarmer = "selfStudyBankWarmer";
    public const string AiUsage = "aiUsage";
    public const string AuditArchive = "auditArchive";
    public const string ExerciseTopics = "exerciseTopics";

    /// <summary>Every worker with the wait between its rounds, read from its loop. Pronunciation and AI usage only wake for work.</summary>
    public static readonly IReadOnlyList<(string Key, Type Type, TimeSpan? Interval)> Workers =
    [
        (Email, typeof(OutboxEmailProcessor), TimeSpan.FromSeconds(10)),
        (AiFeedback, typeof(SubmissionAiFeedbackWorker), TimeSpan.FromSeconds(10)),
        (ScheduledAssignments, typeof(ScheduledAssignmentWorker), TimeSpan.FromSeconds(15)),
        (AttendanceExport, typeof(AttendanceExportWorker), TimeSpan.FromSeconds(3)),
        (AttendanceFinalization, typeof(AttendanceFinalizationWorker), TimeSpan.FromSeconds(30)),
        (FileCleanup, typeof(AssignmentFileDeletionWorker), TimeSpan.FromSeconds(5)),
        (SessionCleanup, typeof(RefreshTokenCleanupWorker), TimeSpan.FromHours(1)),
        (GoogleCalendar, typeof(GoogleCalendarWorker), TimeSpan.FromSeconds(2)),
        (AssistantRetention, typeof(AssistantConversationRetentionWorker), TimeSpan.FromHours(1)),
        (AuditArchive, typeof(AuditLogArchiveWorker), TimeSpan.FromHours(24)),
        (AiUsage, typeof(AiUsageWriter), null),
        (Pronunciation, typeof(PronunciationScoringWorker), null),
        (SelfStudyAi, typeof(SelfStudyAiWorker), null),
        (SelfStudyBankWarmer, typeof(SelfStudyBankWarmer), Services.SelfStudyBankWarmer.Interval),
        (ExerciseTopics, typeof(ExerciseTopicTaggingWorker), ExerciseTopicTaggingWorker.Interval),
    ];

    private readonly ConcurrentDictionary<string, Beat> _beats = new(StringComparer.Ordinal);
    private IReadOnlyDictionary<Type, BackgroundService>? _hosted;

    public void Completed(string key)
    {
        var beat = _beats.GetOrAdd(key, _ => new Beat());
        lock (beat)
        {
            beat.LastLoopAt = Now();
            beat.ConsecutiveFailures = 0;
        }
    }

    public void Failed(string key, Exception exception)
    {
        var beat = _beats.GetOrAdd(key, _ => new Beat());
        var now = Now();
        lock (beat)
        {
            beat.LastLoopAt = now;
            beat.LastFailureAt = now;
            beat.LastFailureType = exception.GetType().Name;
            beat.ConsecutiveFailures++;
        }
    }

    public IReadOnlyList<WorkerHealthState> Read()
    {
        // Resolved on first read, not in the constructor: the workers themselves depend on this class.
        _hosted ??= services.GetServices<IHostedService>()
            .OfType<BackgroundService>()
            .GroupBy(service => service.GetType())
            .ToDictionary(group => group.Key, group => group.First());

        return Workers.Select(worker =>
        {
            _hosted.TryGetValue(worker.Type, out var service);
            var task = service?.ExecuteTask;
            var running = service is not null && task is not { IsCompleted: true };
            var stoppedWith = task is { IsFaulted: true }
                ? task.Exception?.InnerException?.GetType().Name ?? nameof(Exception)
                : null;

            DateTimeOffset? lastLoop = null, lastFailure = null;
            string? failureType = null;
            var failures = 0;
            if (_beats.TryGetValue(worker.Key, out var beat))
                lock (beat)
                    (lastLoop, lastFailure, failureType, failures) =
                        (beat.LastLoopAt, beat.LastFailureAt, beat.LastFailureType, beat.ConsecutiveFailures);

            return new WorkerHealthState(worker.Key, service is not null, running, stoppedWith, lastLoop,
                worker.Interval, lastFailure, failureType, failures);
        }).ToList();
    }

    private DateTimeOffset Now() => new(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

    private sealed class Beat
    {
        public DateTimeOffset? LastLoopAt;
        public DateTimeOffset? LastFailureAt;
        public string? LastFailureType;
        public int ConsecutiveFailures;
    }
}
