using Helix.Infrastructure.Services;
using MailKit.Net.Smtp;
using MimeKit;
using Xunit;

namespace Helix.UnitTests.Features.StudentImports;

public class OutboxEmailRetryPolicyTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(1, 1)]
    [InlineData(2, 5)]
    [InlineData(3, 15)]
    [InlineData(4, 30)]
    [InlineData(5, 60)]
    [InlineData(40, 60)]
    public void BackoffAfter_GrowsThenCapsAtAnHour(int retryCount, int expectedMinutes) =>
        Assert.Equal(expectedMinutes, OutboxEmailRetryPolicy.BackoffAfter(retryCount));

    [Fact]
    public void AnActivationLink_IsRetriedForItsWhole72Hours()
    {
        // The waits before the hard ceiling must cover the 72-hour activation lifetime, so the link's
        // expiry (not the attempt count) is what ends the retries.
        var minutes = Enumerable.Range(1, OutboxEmailRetryPolicy.MaxAttempts - 1)
            .Sum(OutboxEmailRetryPolicy.BackoffAfter);
        Assert.True(minutes >= 72 * 60, $"Retries cover only {minutes} minutes.");
    }

    private static readonly Exception Transient = new InvalidOperationException("timeout");

    [Fact]
    public void WithALink_TransientFailures_AreNotGivenUpBeforeTheCeiling()
    {
        Assert.False(OutboxEmailRetryPolicy.ShouldGiveUp(3, hasExpiry: true, Transient));
        Assert.False(OutboxEmailRetryPolicy.ShouldGiveUp(
            OutboxEmailRetryPolicy.MaxAttemptsWithoutExpiry, hasExpiry: true, Transient));
        Assert.True(OutboxEmailRetryPolicy.ShouldGiveUp(
            OutboxEmailRetryPolicy.MaxAttempts, hasExpiry: true, Transient));
    }

    [Fact]
    public void WithoutALink_StopsAfterItsBoundedAttempts()
    {
        Assert.False(OutboxEmailRetryPolicy.ShouldGiveUp(
            OutboxEmailRetryPolicy.MaxAttemptsWithoutExpiry - 1, hasExpiry: false, Transient));
        Assert.True(OutboxEmailRetryPolicy.ShouldGiveUp(
            OutboxEmailRetryPolicy.MaxAttemptsWithoutExpiry, hasExpiry: false, Transient));
    }

    [Fact]
    public void UnknownRecipient_IsPermanent() =>
        Assert.True(OutboxEmailRetryPolicy.IsPermanent(new SmtpCommandException(
            SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable,
            "5.1.1 The email account that you tried to reach does not exist.")));

    [Fact]
    public void GmailDailyQuota_AtRcptTo_IsNotPermanent() =>
        // MailKit reports it as RecipientNotAccepted, but it clears the next day.
        Assert.False(OutboxEmailRetryPolicy.IsPermanent(new SmtpCommandException(
            SmtpErrorCode.RecipientNotAccepted, SmtpStatusCode.MailboxUnavailable,
            "5.4.5 Daily user sending limit exceeded.")));

    [Fact]
    public void AuthenticationOrConfigurationFailures_AreNotPermanent()
    {
        Assert.False(OutboxEmailRetryPolicy.IsPermanent(new MailKit.Security.AuthenticationException("bad credentials")));
        Assert.False(OutboxEmailRetryPolicy.IsPermanent(new InvalidOperationException("SMTP email is not configured.")));
        Assert.False(OutboxEmailRetryPolicy.IsPermanent(new SmtpProtocolException("connection dropped")));
    }

    [Fact]
    public void UnparseableAddress_IsPermanent() =>
        Assert.True(OutboxEmailRetryPolicy.IsPermanent(new ParseException("Invalid address", 0, 0)));
}
