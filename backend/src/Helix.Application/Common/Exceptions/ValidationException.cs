using FluentValidation.Results;

namespace Helix.Application.Common.Exceptions;

public class ValidationException : Exception
{
    public IDictionary<string, string[]> Errors { get; }
    public IReadOnlyList<ValidationIssue> Issues { get; private set; } = [];

    public ValidationException() : base("One or more validation failures have occurred.")
    {
        Errors = new Dictionary<string, string[]>();
    }

    public ValidationException(IEnumerable<ValidationFailure> failures) : this()
    {
        var items = failures.ToList();
        Issues = items.Select(ValidationIssue.FromFailure).ToList();
        Errors = items
            .GroupBy(e => e.PropertyName, e => e.ErrorMessage)
            .ToDictionary(
                failureGroup => failureGroup.Key,
                failureGroup => failureGroup.ToArray());
    }

    public ValidationException(string propertyName, string errorMessage, string? code = null)
        : this(new[] { new ValidationFailure(propertyName, errorMessage) { ErrorCode = code ?? "" } })
    {
    }
}
