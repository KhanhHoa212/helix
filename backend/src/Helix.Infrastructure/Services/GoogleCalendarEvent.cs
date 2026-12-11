using System.Security.Cryptography;
using System.Text;
using System.Globalization;
using Helix.Domain.Enums;

namespace Helix.Infrastructure.Services;

public sealed record CalendarLesson(long Id, long ClassId, string ClassName, string? Title, string Mentor,
    DateOnly Date, TimeOnly Start, TimeOnly End, long MentorId = 0, string? MeetingLink = null);
public sealed record ManagedCalendarEvent(string Hash, string ETag);

public static class GoogleCalendarEvent
{
    public static bool NeedsMeet(CalendarLesson lesson, UserRole role, long userId, DateTimeOffset now) =>
        role == UserRole.Mentor && lesson.MentorId == userId && string.IsNullOrWhiteSpace(lesson.MeetingLink)
        && new DateTimeOffset(lesson.Date.ToDateTime(lesson.End), TimeSpan.FromHours(7)) > now;
    // Google event IDs accept base32hex only. A stable SHA-256 hex ID also makes crash retries idempotent.
    public static string Id(string connectionKey, long sessionId) => Hash($"helix:{connectionKey}:{sessionId}");
    public static string Hash(string value) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    public static string RolePath(UserRole role) => role switch
    {
        UserRole.Admin => "admin", UserRole.Coordinator => "coordinator", UserRole.Mentor => "mentor", UserRole.Student => "student",
        _ => throw new ArgumentOutOfRangeException(nameof(role))
    };
    public static object Body(CalendarLesson lesson, string connectionKey, string frontend, UserRole role)
    {
        var date = lesson.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var start = lesson.Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
        var end = lesson.End.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
        var link = role is UserRole.Student or UserRole.Mentor
            ? $"{frontend}/{RolePath(role)}/classes/{lesson.ClassId}/sessions/{lesson.Id}"
            : $"{frontend}/{RolePath(role)}/timetable?week={date}";
        // Never copy mentor notes, recording URLs or join links that the Student API hides before class.
        return new
        {
            id = Id(connectionKey, lesson.Id),
            status = "confirmed",
            summary = string.IsNullOrWhiteSpace(lesson.Title) ? lesson.ClassName : $"{lesson.ClassName} · {lesson.Title}",
            description = $"HELIX\n{lesson.ClassName}\n{lesson.Mentor}\n\n{link}",
            start = new { dateTime = $"{date}T{start}+07:00", timeZone = "Asia/Ho_Chi_Minh" },
            end = new { dateTime = $"{date}T{end}+07:00", timeZone = "Asia/Ho_Chi_Minh" },
            source = new { title = "HELIX", url = link },
            reminders = new { useDefault = false, overrides = new[] { new { method = "popup", minutes = 15 } } },
            extendedProperties = new { @private = new { helixOwner = connectionKey, helixSession = lesson.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) } }
        };
    }

    public static object BodyWithMeet(CalendarLesson lesson, string connectionKey, string frontend, UserRole role)
    {
        var eventId = Id(connectionKey, lesson.Id);
        var date = lesson.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var start = lesson.Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
        var end = lesson.End.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
        var link = role is UserRole.Student or UserRole.Mentor
            ? $"{frontend}/{RolePath(role)}/classes/{lesson.ClassId}/sessions/{lesson.Id}"
            : $"{frontend}/{RolePath(role)}/timetable?week={date}";
        return new
        {
            id = eventId,
            status = "confirmed",
            summary = string.IsNullOrWhiteSpace(lesson.Title) ? lesson.ClassName : $"{lesson.ClassName} · {lesson.Title}",
            description = $"HELIX\n{lesson.ClassName}\n{lesson.Mentor}\n\n{link}",
            start = new { dateTime = $"{date}T{start}+07:00", timeZone = "Asia/Ho_Chi_Minh" },
            end = new { dateTime = $"{date}T{end}+07:00", timeZone = "Asia/Ho_Chi_Minh" },
            source = new { title = "HELIX", url = link },
            reminders = new { useDefault = false, overrides = new[] { new { method = "popup", minutes = 15 } } },
            extendedProperties = new { @private = new { helixOwner = connectionKey, helixSession = lesson.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) } },
            conferenceData = new
            {
                createRequest = new
                {
                    requestId = "helix-meet-" + eventId,
                    conferenceSolutionKey = new { type = "hangoutsMeet" }
                }
            }
        };
    }
}
