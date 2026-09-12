namespace Helix.Application.Contracts.Services;

/// <summary>
/// Shared email abstraction (Member 5 infrastructure).
/// Transport-only: build subject/body with EmailTemplates, then send here.
///
/// FAIL-SAFE RULE: throws on delivery failure or missing SMTP config.
/// Business handlers (enrollment, grading, …) MUST wrap calls in try/catch
/// and log — a dead mailbox must never fail the primary flow.
/// </summary>
public interface IEmailService
{
    /// <param name="body">Full HTML body (use EmailTemplates to build it).</param>
    Task SendEmailAsync(string to, string subject, string body, CancellationToken cancellationToken = default);
}
