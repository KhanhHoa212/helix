using Helix.Application.Common.Responses;

namespace Helix.Application.Features.Materials.DTOs;

public record MaterialFolderDto(long Id, string Name, long? ParentId);
public record MaterialLibraryDto(IReadOnlyList<MaterialFolderDto> Breadcrumbs,
    PagedResponse<MaterialFolderDto> Folders, PagedResponse<MaterialDto> Files);
