using FluentValidation.Results;

namespace Helix.Application.Common.Exceptions;

/// <summary>Stable validation metadata alongside the legacy field messages.</summary>
public record ValidationIssue(string Field, string Code, string Message, IReadOnlyDictionary<string, object> Parameters)
{
    public static ValidationIssue FromFailure(ValidationFailure failure)
    {
        // Never serialize PropertyValue, comparison strings, or arbitrary CustomState:
        // they may contain passwords or other request data. Only numeric rule bounds.
        string[] allowed = ["MinLength", "MaxLength", "From", "To", "ComparisonValue", "Column"];
        var parameters = (failure.FormattedMessagePlaceholderValues ?? new Dictionary<string, object>())
            .Where(pair => allowed.Contains(pair.Key) && pair.Value is byte or short or int or long or float or double or decimal)
            .ToDictionary(pair => pair.Key, pair => pair.Value);
        return new(failure.PropertyName, failure.ErrorCode ?? "", failure.ErrorMessage, parameters);
    }
}
