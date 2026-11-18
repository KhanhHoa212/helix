namespace Helix.Application.Common.Exceptions;

/// <summary>
/// A dependency outside HELIX (for example Google sign-in) failed for a reason that is not the
/// caller's fault and may succeed on retry. Mapped to HTTP 503 with a machine-readable code.
/// </summary>
public class ServiceUnavailableException : Exception
{
    public string Code { get; }

    public ServiceUnavailableException(string message, string code, Exception? innerException = null)
        : base(message, innerException) => Code = code;
}
