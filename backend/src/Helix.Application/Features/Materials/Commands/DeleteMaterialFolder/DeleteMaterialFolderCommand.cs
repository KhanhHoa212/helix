using MediatR;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterialFolder;

public record DeleteMaterialFolderCommand(long FolderId, bool Shared = false) : IRequest;
