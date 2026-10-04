namespace Helix.Domain.Enums;

/// <summary>
/// Controls where a question may be reused.
/// PlacementOnly: never leaks to practice. ClassOnly: only its class.
/// Public: shareable, subject to quarantine. Private: owner-only practice.
/// </summary>
public enum QuestionVisibility
{
    PlacementOnly = 0,
    ClassOnly = 1,
    Public = 2,
    Private = 3
}
