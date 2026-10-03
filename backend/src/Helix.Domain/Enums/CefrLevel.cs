namespace Helix.Domain.Enums;

/// <summary>
/// CEFR band derived from assessment percent using the assessment's own
/// elementary/intermediate thresholds, so it always agrees with CourseLevel:
/// A1-A2 → Beginner bucket, B1-B2 → Elementary bucket, C1-C2 → Intermediate bucket.
/// </summary>
public enum CefrLevel
{
    A1 = 0,
    A2 = 1,
    B1 = 2,
    B2 = 3,
    C1 = 4,
    C2 = 5
}
