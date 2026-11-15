using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;

namespace Helix.Application.Features.Exercises;

public static class ExerciseAudio
{
    public const long MaxBytes = 10 * 1024 * 1024;
    public static string? ContentType(string? name) => Path.GetExtension(name ?? "").ToLowerInvariant() switch
    {
        ".mp3" => "audio/mpeg", ".wav" => "audio/wav", ".m4a" => "audio/mp4", ".ogg" => "audio/ogg", _ => null
    };

    public static bool IsBounded(ExerciseAudioDto? audio) => audio is null ||
        (!string.IsNullOrWhiteSpace(audio.StorageKey) && audio.StorageKey.Length <= 500 &&
         !string.IsNullOrWhiteSpace(audio.FileName) && audio.FileName.Length <= 255 && ContentType(audio.FileName) is not null);

    public static async Task ValidateContentAsync(Stream stream, string name, long length, CancellationToken token)
    {
        if (!stream.CanSeek || length <= 0 || length > MaxBytes || stream.Length != length || ContentType(name) is null)
            throw new ValidationException("File", "Choose an MP3, WAV, M4A or OGG audio file up to 10 MB.");
        stream.Position = 0;
        var header = new byte[Math.Min(12, length)];
        await stream.ReadExactlyAsync(header, token);
        stream.Position = 0;
        var valid = Path.GetExtension(name).ToLowerInvariant() switch
        {
            ".mp3" => header.AsSpan().StartsWith("ID3"u8) || header.Length >= 2 && header[0] == 0xff && (header[1] & 0xe0) == 0xe0,
            ".wav" => header.Length >= 12 && header.AsSpan(0, 4).SequenceEqual("RIFF"u8) && header.AsSpan(8, 4).SequenceEqual("WAVE"u8),
            ".m4a" => header.Length >= 12 && header.AsSpan(4, 4).SequenceEqual("ftyp"u8),
            ".ogg" => header.AsSpan().StartsWith("OggS"u8),
            _ => false
        };
        if (!valid) throw new ValidationException("File", "The audio file content does not match its extension.");
    }

    public static async Task ValidateReferencesAsync(IApplicationDbContext context, long assignmentId,
        ExerciseDraftDto draft, CancellationToken token)
    {
        var audio = draft.Questions.Where(q => q.Audio is not null).Select(q => q.Audio!).ToList();
        if (audio.Count == 0) return;
        var keys = audio.Select(a => a.StorageKey).Distinct().ToArray();
        var owned = await context.AssignmentAttachments.AsNoTracking()
            .Where(a => a.AssignmentId == assignmentId && keys.Contains(a.FileUrl))
            .Select(a => new { a.FileUrl, a.FileName }).ToListAsync(token);
        if (audio.Any(a => !IsBounded(a) || !owned.Any(o => o.FileUrl == a.StorageKey && o.FileName == a.FileName)))
            throw new ValidationException("Draft", "Question audio must be an audio file uploaded to this assignment.");
    }

    public static IEnumerable<string> Keys(string? draftJson)
    {
        if (draftJson is null) return [];
        // Read only audio metadata; older image/layout JSON need not deserialize into today's DTO.
        using var document = JsonDocument.Parse(draftJson);
        if (!document.RootElement.TryGetProperty("questions", out var questions) || questions.ValueKind != JsonValueKind.Array) return [];
        return questions.EnumerateArray().Where(q => q.ValueKind == JsonValueKind.Object &&
                q.TryGetProperty("audio", out var audio) && audio.ValueKind == JsonValueKind.Object &&
                audio.TryGetProperty("storageKey", out var key) && key.ValueKind == JsonValueKind.String)
            .Select(q => q.GetProperty("audio").GetProperty("storageKey").GetString()!)
            .Where(key => !string.IsNullOrWhiteSpace(key)).Distinct(StringComparer.Ordinal).ToArray();
    }

    public static async Task<ExerciseDraftDto> CopyAsync(ExerciseDraftDto draft, IFileStorageService storage,
        IAssetReconciliationService reconciliation, List<long> logs, string entityType, CancellationToken token)
    {
        var copies = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var audio in draft.Questions.Where(q => q.Audio is not null).Select(q => q.Audio!))
        {
            if (copies.ContainsKey(audio.StorageKey)) continue;
            if (!IsBounded(audio)) throw new ConflictException("The stored question audio reference is invalid.");
            var target = storage.GenerateStorageKey(audio.FileName);
            logs.Add(await reconciliation.RecordOperationAsync("copy", target, audio.StorageKey, null, entityType, token));
            await storage.CopyFileAsync(audio.StorageKey, target, token);
            copies.Add(audio.StorageKey, target);
        }
        return draft with { Questions = draft.Questions.Select(q => q.Audio is null ? q :
            q with { Audio = q.Audio with { StorageKey = copies[q.Audio.StorageKey] } }).ToList() };
    }
}
