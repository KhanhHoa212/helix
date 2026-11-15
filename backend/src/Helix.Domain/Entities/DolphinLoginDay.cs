namespace Helix.Domain.Entities;

/// <summary>A server-dated web visit, retained even before a student adopts a dolphin.</summary>
public sealed class DolphinLoginDay
{
    public long StudentId { get; set; }
    public DateOnly Date { get; set; }
    public int Streak { get; set; }
    public int Coins { get; set; }
    public bool Paid { get; set; }
}
