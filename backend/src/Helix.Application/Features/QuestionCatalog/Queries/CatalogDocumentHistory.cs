using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

public sealed record CatalogDocumentJobSummary(long Id,string Status,string Mode,DateTimeOffset UpdatedAt);
public sealed record GetCatalogDocumentJobsQuery(BankType BankType,int PageNumber=1,int PageSize=10) : IRequest<PagedResponse<CatalogDocumentJobSummary>>;
public sealed class GetCatalogDocumentJobsValidator : AbstractValidator<GetCatalogDocumentJobsQuery>
{
    public GetCatalogDocumentJobsValidator()
    { RuleFor(x=>x.PageNumber).GreaterThan(0);RuleFor(x=>x.PageSize).InclusiveBetween(1,100); }
}
public sealed class GetCatalogDocumentJobsHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetCatalogDocumentJobsQuery,PagedResponse<CatalogDocumentJobSummary>>
{
    public async Task<PagedResponse<CatalogDocumentJobSummary>> Handle(GetCatalogDocumentJobsQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);var bank=await CatalogAuthoringAccess.BankAsync(db,r.BankType,ct);
        var query=db.ContentJobs.AsNoTracking().Where(j=>j.BankId==bank.BankId && j.Kind=="CatalogDocument");
        var total=await query.CountAsync(ct);
        var page=await query.OrderByDescending(j=>j.UpdatedAt).ThenByDescending(j=>j.Id).Skip((r.PageNumber-1)*r.PageSize).Take(r.PageSize).ToArrayAsync(ct);
        return new(){Items=page.Select(j=>new CatalogDocumentJobSummary(j.Id,j.Status,CatalogDocumentJobs.Read<CatalogDocumentSettings>(j.ParametersJson).Mode,j.UpdatedAt)).ToArray(),
            TotalCount=total,PageNumber=r.PageNumber,PageSize=r.PageSize};
    }
}
