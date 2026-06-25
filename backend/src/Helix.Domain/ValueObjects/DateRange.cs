namespace Helix.Domain.ValueObjects;

public class DateRange : IEquatable<DateRange>
{
    public DateTime Start { get; }

    public DateTime End { get; }

    public DateRange(DateTime start, DateTime end)
    {
        if (start > end)
            throw new ArgumentException("Start date must be before or equal to end date.");

        Start = start;
        End = end;
    }

    public bool Contains(DateTime date) => date >= Start && date <= End;

    public bool Overlaps(DateRange other) => Start <= other.End && End >= other.Start;

    public bool Equals(DateRange? other) =>
        other is not null && Start == other.Start && End == other.End;

    public override bool Equals(object? obj) => obj is DateRange range && Equals(range);

    public override int GetHashCode() => HashCode.Combine(Start, End);

    public override string ToString() => $"{Start:yyyy-MM-dd} - {End:yyyy-MM-dd}";
}
