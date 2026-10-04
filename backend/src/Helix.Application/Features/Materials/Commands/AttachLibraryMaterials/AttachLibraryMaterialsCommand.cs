using MediatR;

namespace Helix.Application.Features.Materials.Commands.AttachLibraryMaterials;

public record AttachLibraryMaterialsCommand(long ClassId, long? SessionId, bool Shared,
    long[] MaterialIds, long[] FolderIds) : IRequest<int>;
