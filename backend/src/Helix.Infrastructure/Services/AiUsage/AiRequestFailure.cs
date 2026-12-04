namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>How one provider request ended when it did not return a normal response.</summary>
public enum AiRequestFailure
{
    None = 0,
    /// <summary>The provider answered with a non-success HTTP status.</summary>
    HttpStatus,
    /// <summary>No response: connection or protocol failure.</summary>
    Network,
    /// <summary>The request was cancelled (timeout or caller) before a response.</summary>
    Canceled
}
