using MediatR;

namespace Helix.Application.Features.Materials.Commands.SaveMaterialFolder;

public record SaveMaterialFolderCommand(string Name, bool Shared = false, long? ParentId = null, long? Id = null) : IRequest<long>;
