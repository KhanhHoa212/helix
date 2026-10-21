using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetMaterialLibrary;

public record GetMaterialLibraryQuery(bool Shared = false, long? FolderId = null,
    int FolderPage = 1, int FilePage = 1, int PageSize = 20) : IRequest<MaterialLibraryDto>;
