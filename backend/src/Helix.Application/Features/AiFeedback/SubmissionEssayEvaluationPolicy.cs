namespace Helix.Application.Features.AiFeedback;

public static class SubmissionEssayEvaluationPolicy
{
    public const int MaxAttempts = 3;

    public static TimeSpan GetRetryDelay(int attemptCount) => attemptCount switch
    {
        1 => TimeSpan.FromMinutes(1),
        2 => TimeSpan.FromMinutes(5),
        _ => TimeSpan.Zero
    };
}
