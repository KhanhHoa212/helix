namespace Helix.Infrastructure.Persistence;

public static class PersistenceTimestamp
{
    // PostgreSQL timestamptz stores microseconds, while .NET tracks 100ns ticks.
    // Return the same version in API responses that a subsequent SELECT reads.
    public static DateTimeOffset ToDatabasePrecision(DateTimeOffset value) =>
        new(value.UtcTicks - value.UtcTicks % 10, TimeSpan.Zero);
}
