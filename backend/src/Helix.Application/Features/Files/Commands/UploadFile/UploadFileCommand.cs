using MediatR;

namespace Helix.Application.Features.Files.Commands.UploadFile;

/// <summary>
/// Uploads a file through the shared storage service.
/// The controller owns <see cref="FileStream"/> lifetime (open → send → dispose).
/// </summary>
public record UploadFileCommand(
    Stream FileStream,
    string FileName,
    string ContentType,
    long FileSize) : IRequest<UploadFileResult>;

/// <summary>
/// <see cref="StorageKey"/> is the ONLY value persisted in the database (BR-40).
/// </summary>
public record UploadFileResult(
    string StorageKey,
    string FileName,
    string ContentType,
    long FileSize);
