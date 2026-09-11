using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.Files.Commands.UploadFile;

public class UploadFileCommandHandler : IRequestHandler<UploadFileCommand, UploadFileResult>
{
    private readonly IFileStorageService _storage;

    public UploadFileCommandHandler(IFileStorageService storage)
    {
        _storage = storage;
    }

    public async Task<UploadFileResult> Handle(UploadFileCommand request, CancellationToken cancellationToken)
    {
        var storageKey = await _storage.UploadFileAsync(
            request.FileStream,
            request.FileName,
            request.ContentType,
            cancellationToken);

        return new UploadFileResult(storageKey, request.FileName, request.ContentType, request.FileSize);
    }
}
