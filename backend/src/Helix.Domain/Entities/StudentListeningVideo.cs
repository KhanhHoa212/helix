namespace Helix.Domain.Entities;

/// <summary>
/// A video a student opened for a listening quiz, kept as soon as its quiz is ready. This lets a pasted
/// video be listed under "recent" before the student has finished it. One row per student and video.
/// </summary>
public class StudentListeningVideo
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    /// <summary>YouTube 11-character video id.</summary>
    public string VideoId { get; set; } = string.Empty;

    public DateTimeOffset LastOpenedAt { get; set; }
}
