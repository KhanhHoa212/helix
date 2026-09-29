namespace Helix.Application.Common.Exceptions;

// A persistence conflict translated by Infrastructure without leaking provider types.
public sealed class StudentImportConflictException : ConflictException
{
    public StudentImportConflictException(string message, Exception innerException)
        : base(message, innerException) { }
}
