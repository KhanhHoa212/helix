namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// What the partner remembers about the student between calls: a few short facts (name, family, interests, plans, what they
/// were happy or worried about), written by the call report's model after each call and kept in the student's learning memory.
/// Only the latest <see cref="MaxNotes"/> are kept, so the list stays small enough to send with every turn.
/// </summary>
public static class MemoryNotes
{
    public const int MaxNotes = 12;
    public const int MaxLength = 140;

    /// <summary>The old notes plus the new ones: trimmed, without duplicates, newest last, at most <see cref="MaxNotes"/>.</summary>
    public static List<string> Merge(IEnumerable<string>? existing, IEnumerable<string>? added)
    {
        var merged = new List<string>();
        foreach (var raw in (existing ?? []).Concat(added ?? []))
        {
            var note = raw?.Trim();
            if (string.IsNullOrEmpty(note))
                continue;
            if (note.Length > MaxLength)
                note = note[..MaxLength].TrimEnd();

            // A repeated fact moves to the end (it was just confirmed) instead of being listed twice.
            merged.RemoveAll(n => string.Equals(n, note, StringComparison.OrdinalIgnoreCase));
            merged.Add(note);
        }

        return merged.Count > MaxNotes ? merged.GetRange(merged.Count - MaxNotes, MaxNotes) : merged;
    }
}
