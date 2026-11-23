using MailKit.Net.Smtp;
using MimeKit;

namespace Helix.Infrastructure.Services;

/// <summary>
/// When a failed outbox email is tried again, and when it is given up. The claim SQL and the processor
/// both read these values, so the schedule exists in one place.
/// <para>
/// An email is useful until its link expires (activation 72 h, password reset 15 min), so a temporary
/// SMTP problem — an outage, a daily quota, a credential being rotated — must not lose it after a few
/// minutes. Failed attempts back off (1, 5, 15, 30, then every 60 minutes). An email with a link is
/// retried until the link expires (the claim drops it then); one without a link stops after
/// <see cref="MaxAttemptsWithoutExpiry"/> attempts. A permanent failure (the server rejects the
/// recipient, or the address cannot be parsed) stops at once: repeating it can never succeed.
/// </para>
/// </summary>
internal static class OutboxEmailRetryPolicy
{
    /// <summary>Backoff after the 1st, 2nd, 3rd and 4th failure; every later one waits <see cref="MaxBackoffMinutes"/>.</summary>
    internal static readonly int[] BackoffMinutes = [1, 5, 15, 30];

    internal const int MaxBackoffMinutes = 60;

    /// <summary>About 12 hours of retries for emails without a time-limited link (welcome emails).</summary>
    internal const int MaxAttemptsWithoutExpiry = 15;

    /// <summary>Hard ceiling even for emails with a link (72 h of hourly retries is under this).</summary>
    internal const int MaxAttempts = 80;

    internal static int BackoffAfter(int retryCount) =>
        retryCount <= 0 ? 0
        : retryCount <= BackoffMinutes.Length ? BackoffMinutes[retryCount - 1]
        : MaxBackoffMinutes;

    /// <summary>Whether the job is finished as Failed after its <paramref name="retryCount"/>-th failed attempt.</summary>
    internal static bool ShouldGiveUp(int retryCount, bool hasExpiry, Exception error) =>
        IsPermanent(error)
        || retryCount >= MaxAttempts
        || (!hasExpiry && retryCount >= MaxAttemptsWithoutExpiry);

    /// <summary>
    /// Failures that cannot succeed on a later attempt. SMTP 5xx replies are not all permanent: Gmail
    /// answers "550 5.4.5 Daily user sending limit exceeded" (possibly at RCPT TO, which MailKit reports as
    /// RecipientNotAccepted) and that clears the next day. So a rejected recipient is permanent only when
    /// the server says the address itself is wrong (enhanced status 5.1.x: bad mailbox, unknown user,
    /// bad syntax); an unparseable or empty address is permanent too.
    /// </summary>
    internal static bool IsPermanent(Exception error) => error switch
    {
        SmtpCommandException { ErrorCode: SmtpErrorCode.RecipientNotAccepted } smtp =>
            smtp.Message.Contains("5.1.", StringComparison.Ordinal),
        ParseException => true,
        ArgumentException => true,
        _ => false
    };
}
