namespace Helix.UnitTests.TestSupport;

/// <summary>
/// Test classes that end AI practice calls. The handler keeps a static set of the (student, call) pairs whose report is being written and
/// answers a second request for the same pair with "in progress", so classes that use the same ids must not run at the same time.
/// </summary>
[CollectionDefinition(Name)]
public sealed class AiCallCompletionCollection
{
    public const string Name = "AI call completion";
}
