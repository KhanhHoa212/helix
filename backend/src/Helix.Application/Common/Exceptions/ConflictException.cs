namespace Helix.Application.Common.Exceptions;

public class ConflictException : Exception
{
    public string? Code { get; }

    public ConflictException(string message, string code) : base(message) => Code = code;

    public ConflictException() : base() { }

    public ConflictException(string message) : base(message) { }

    public ConflictException(string message, Exception innerException, string? code = null)
        : base(message, innerException) { Code = code; }
}
