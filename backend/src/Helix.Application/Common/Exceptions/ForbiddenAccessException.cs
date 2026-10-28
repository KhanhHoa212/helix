namespace Helix.Application.Common.Exceptions;

public class ForbiddenAccessException : Exception
{
    public string? Code { get; }

    public ForbiddenAccessException() : base("Access is denied.") { }

    public ForbiddenAccessException(string message, string? code = null) : base(message) { Code = code; }
}
