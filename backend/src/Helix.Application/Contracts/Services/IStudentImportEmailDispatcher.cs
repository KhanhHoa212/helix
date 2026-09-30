namespace Helix.Application.Contracts.Services;

public record StudentImportActivationEmail(long UserId, string FullName, string Email, string ActivationToken);

/// <summary>Best-effort, in-memory delivery after commit. Admin can resend activation if delivery fails.</summary>
public interface IStudentImportEmailDispatcher
{
    void Queue(IReadOnlyList<StudentImportActivationEmail> emails);
}
